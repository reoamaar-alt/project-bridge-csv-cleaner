import { isMissingValue } from "./constants";
import {
  checkDate,
  normalizationKey,
  toTitleCase,
  trimWhitespace,
  tryNormalizeNumeric,
} from "./normalize";
import type {
  AnalysisResult,
  ColumnAnalysis,
  DataIssue,
  IssueDetectionResult,
  IssueExample,
  IssueType,
  ParsedCsv,
  ProposedChange,
} from "./types";

/**
 * Detects data-quality issues in a parsed CSV and proposes deterministic fixes for
 * the ones that have an unambiguous correction. Every function here is pure and
 * side-effect free — same input always produces the same issues/changes.
 *
 * Two kinds of output:
 *  - DataIssue: a human-readable summary of a problem (shown in the Issues table).
 *  - ProposedChange: one concrete before/after edit a user can accept or reject
 *    (shown in the Review Changes panel). Not every issue has changes attached —
 *    e.g. "empty string" and "blank header" are reported for visibility but have
 *    no safe automatic fix, so they never appear in the review panel.
 */

function rowKey(row: string[]): string {
  return JSON.stringify(row);
}

function isEmptyRow(row: string[]): boolean {
  return row.every((cell) => isMissingValue(cell));
}

function isIdLikeColumn(name: string, column: ColumnAnalysis, totalRows: number): boolean {
  const nameMatches = /(^|[\s_-])id($|[\s_-])|identifier|\bcode\b|\bkey\b|\bsku\b/i.test(name);
  // The high-cardinality fallback is restricted to text columns: a continuous numeric
  // measurement (cost, duration, etc.) is naturally almost-all-unique too, but two rows
  // sharing the same dollar amount by coincidence is not a "duplicate ID".
  const highlyUnique =
    totalRows >= 5 && column.type === "text" && column.uniqueCount / totalRows >= 0.9;
  return nameMatches || highlyUnique;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function detectHeaderIssues(parsed: ParsedCsv, issues: DataIssue[]): void {
  const { headers, rawHeaders } = parsed;

  const blankIndexes = rawHeaders
    .map((raw, i) => (raw.trim() === "" ? i : -1))
    .filter((i) => i !== -1);

  if (blankIndexes.length > 0) {
    issues.push({
      id: "issue-blank-header",
      type: "blank-header",
      category: "safe",
      column: null,
      affectedCount: blankIndexes.length,
      examples: blankIndexes
        .slice(0, 3)
        .map((i) => ({ before: "(blank)", after: headers[i] })),
      description: `${plural(blankIndexes.length, "column header")} were blank.`,
      suggestion:
        'Blank headers were automatically named (e.g. "Column 2") so every column has a usable name. Nothing to review here.',
    });
  }

  const nameCounts = new Map<string, number>();
  rawHeaders.forEach((raw) => {
    const key = raw.trim().toLowerCase();
    if (key === "") return;
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  });
  const duplicateIndexes = rawHeaders
    .map((raw, i) => i)
    .filter((i) => {
      const key = rawHeaders[i].trim().toLowerCase();
      return key !== "" && (nameCounts.get(key) ?? 0) > 1;
    });

  if (duplicateIndexes.length > 0) {
    issues.push({
      id: "issue-duplicate-header",
      type: "duplicate-header",
      category: "safe",
      column: null,
      affectedCount: duplicateIndexes.length,
      examples: duplicateIndexes.slice(0, 3).map((i) => ({ before: rawHeaders[i], after: headers[i] })),
      description: `${plural(duplicateIndexes.length, "column header")} repeated the same name.`,
      suggestion:
        'Duplicate headers were automatically renamed (e.g. "Status (2)") to keep columns distinguishable. Nothing to review here.',
    });
  }
}

function detectRowLevelIssues(
  rows: string[][],
  issues: DataIssue[],
  changes: ProposedChange[]
): Set<number> {
  const emptyRowIndexes = new Set<number>();

  rows.forEach((row, rowIndex) => {
    if (!isEmptyRow(row)) return;
    emptyRowIndexes.add(rowIndex);
    changes.push({
      id: `change-empty-row-${rowIndex}`,
      issueId: "issue-empty-row",
      type: "empty-row",
      // Blank rows are frequently intentional — visual spacing between sections
      // of a real report, not accidental noise (see the "empty row" bug report:
      // a monthly report used blank rows as section dividers, and Project Bridge
      // silently compressed the whole layout by removing them by default). There
      // is no way to tell a deliberate spacer row from an accidental blank one
      // from the data alone, so removal is still offered as an explicit,
      // opt-in choice — it's just never pre-selected or applied automatically.
      category: "review",
      rowIndex,
      columnIndex: -1,
      columnName: "(entire row)",
      before: "(all values empty)",
      after: "(row removed)",
    });
  });

  if (emptyRowIndexes.size > 0) {
    issues.push({
      id: "issue-empty-row",
      type: "empty-row",
      category: "review",
      column: null,
      affectedCount: emptyRowIndexes.size,
      examples: [{ before: "(all values empty)", after: "(row removed)" }],
      description: `${plural(emptyRowIndexes.size, "row")} had no value in any column.`,
      suggestion:
        "Preserved by default — blank rows are often intentional spacing between sections of a report. Check the box below only if you want them removed.",
    });
  }

  const firstSeenAt = new Map<string, number>();
  const examples: IssueExample[] = [];
  let duplicateCount = 0;

  rows.forEach((row, rowIndex) => {
    if (emptyRowIndexes.has(rowIndex)) return;
    const key = rowKey(row);
    if (firstSeenAt.has(key)) {
      duplicateCount++;
      changes.push({
        id: `change-duplicate-row-${rowIndex}`,
        issueId: "issue-duplicate-row",
        type: "duplicate-row",
        category: "safe",
        rowIndex,
        columnIndex: -1,
        columnName: "(entire row)",
        before: row.join(" | "),
        after: "(row removed)",
      });
      if (examples.length < 3) examples.push({ before: row.join(" | "), after: "(row removed)" });
    } else {
      firstSeenAt.set(key, rowIndex);
    }
  });

  if (duplicateCount > 0) {
    issues.push({
      id: "issue-duplicate-row",
      type: "duplicate-row",
      category: "safe",
      column: null,
      affectedCount: duplicateCount,
      examples,
      description: `${plural(duplicateCount, "row")} exactly duplicate an earlier row.`,
      suggestion: "Remove the repeated rows, keeping the first occurrence of each.",
    });
  }

  return emptyRowIndexes;
}

function detectDuplicateIds(
  headers: string[],
  rows: string[][],
  analysis: AnalysisResult,
  issues: DataIssue[]
): void {
  headers.forEach((name, colIndex) => {
    const column = analysis.columns[colIndex];
    if (!isIdLikeColumn(name, column, analysis.totalRows)) return;

    const groups = new Map<string, number[]>();
    rows.forEach((row, rowIndex) => {
      const raw = row[colIndex] ?? "";
      if (isMissingValue(raw)) return;
      const key = raw.trim();
      const list = groups.get(key) ?? [];
      list.push(rowIndex);
      groups.set(key, list);
    });

    let affected = 0;
    const examples: IssueExample[] = [];

    groups.forEach((rowIndexes, value) => {
      if (rowIndexes.length < 2) return;
      // Exact duplicate rows are already handled (safely) by the duplicate-row issue —
      // only flag ID repeats where the surrounding data actually differs.
      const distinctRows = new Set(rowIndexes.map((i) => rowKey(rows[i])));
      if (distinctRows.size === 1) return;

      affected += rowIndexes.length;
      if (examples.length < 3) {
        examples.push({ before: `"${value}" used by ${rowIndexes.length} different records` });
      }
    });

    if (affected > 0) {
      issues.push({
        id: `issue-duplicate-id-${colIndex}`,
        type: "duplicate-id",
        category: "review",
        column: name,
        affectedCount: affected,
        examples,
        description: `Column "${name}" has ${plural(affected, "record")} sharing an ID with a different record.`,
        suggestion:
          "Review these rows manually — a repeated ID with different data could be a data-entry error or two distinct records. Never merged automatically.",
      });
    }
  });
}

function detectWhitespace(
  name: string,
  colIndex: number,
  rows: string[][],
  issues: DataIssue[],
  changes: ProposedChange[]
): void {
  const examples: IssueExample[] = [];
  let affected = 0;

  rows.forEach((row, rowIndex) => {
    const raw = row[colIndex] ?? "";
    if (isMissingValue(raw)) return;
    const trimmed = trimWhitespace(raw);
    if (trimmed === raw) return;

    affected++;
    changes.push({
      id: `change-whitespace-${rowIndex}-${colIndex}`,
      issueId: `issue-whitespace-${colIndex}`,
      type: "whitespace",
      category: "safe",
      rowIndex,
      columnIndex: colIndex,
      columnName: name,
      before: raw,
      after: trimmed,
    });
    if (examples.length < 3) examples.push({ before: raw, after: trimmed });
  });

  if (affected > 0) {
    issues.push({
      id: `issue-whitespace-${colIndex}`,
      type: "whitespace",
      category: "safe",
      column: name,
      affectedCount: affected,
      examples,
      description: `Column "${name}" has ${plural(affected, "value")} with leading or trailing whitespace.`,
      suggestion: "Trim leading and trailing whitespace.",
    });
  }
}

function detectEmptyStrings(
  name: string,
  colIndex: number,
  rows: string[][],
  issues: DataIssue[],
  emptyRowIndexes: Set<number>
): void {
  // A row that's already reported once as a whole ("Empty row") shouldn't also be
  // reported again in every single column as an "Empty value" — that's the same
  // blank spacer row showing up 10+ times in the Issues table for a 10-column
  // file. Skip cells that belong to an already-flagged empty row; a cell that's
  // blank in an otherwise non-empty row is still reported exactly as before.
  const count = rows.filter(
    (row, rowIndex) => !emptyRowIndexes.has(rowIndex) && (row[colIndex] ?? "").trim() === ""
  ).length;
  if (count === 0) return;

  issues.push({
    id: `issue-empty-string-${colIndex}`,
    type: "empty-string",
    // There is no automatic fix here (no ProposedChange is ever raised for this type) —
    // a human has to decide whether to fill the value in or explain the gap. Labeling
    // this "safe" would contradict the suggestion text below and misleadingly imply
    // Project Bridge can resolve it unattended, so it's always "review" instead.
    category: "review",
    column: name,
    affectedCount: count,
    examples: [{ before: "(empty)" }],
    description: `Column "${name}" has ${plural(count, "empty value")}.`,
    suggestion: "No automatic fix is offered — review the source data to fill in or explain these gaps.",
  });
}

function detectNumericFormatting(
  name: string,
  colIndex: number,
  column: ColumnAnalysis,
  rows: string[][],
  issues: DataIssue[],
  changes: ProposedChange[]
): void {
  if (column.type !== "numeric" && column.type !== "text") return;

  const currencyExamples: IssueExample[] = [];
  const textExamples: IssueExample[] = [];
  let currencyCount = 0;
  let textCount = 0;

  rows.forEach((row, rowIndex) => {
    const raw = row[colIndex] ?? "";
    if (isMissingValue(raw)) return;
    const normalized = tryNormalizeNumeric(raw);
    if (normalized === null) return;

    // Thousands separators are grouped with currency symbols: like $/%, stripping a
    // comma from a number never changes its meaning, so it's just as safe to automate.
    const hasCurrencySymbol = /[$,]/.test(raw) && !raw.trim().endsWith("%");
    const isPercent = raw.trim().endsWith("%");
    // A clean plain number already sitting in a numeric column has nothing to fix.
    if (!hasCurrencySymbol && !isPercent && column.type === "numeric") return;

    const type: IssueType = hasCurrencySymbol ? "currency-formatting" : "numeric-as-text";
    changes.push({
      id: `change-${type}-${rowIndex}-${colIndex}`,
      issueId: `issue-${type}-${colIndex}`,
      type,
      // Currency symbols are unambiguous to strip. A bare numeric string sitting in a
      // text column might be a code with meaningful formatting (e.g. leading zeros),
      // so that conversion needs a human's okay.
      category: hasCurrencySymbol ? "safe" : "review",
      rowIndex,
      columnIndex: colIndex,
      columnName: name,
      before: raw,
      after: normalized,
    });

    if (hasCurrencySymbol) {
      currencyCount++;
      if (currencyExamples.length < 3) currencyExamples.push({ before: raw, after: normalized });
    } else {
      textCount++;
      if (textExamples.length < 3) textExamples.push({ before: raw, after: normalized });
    }
  });

  if (currencyCount > 0) {
    issues.push({
      id: `issue-currency-formatting-${colIndex}`,
      type: "currency-formatting",
      category: "safe",
      column: name,
      affectedCount: currencyCount,
      examples: currencyExamples,
      description: `Column "${name}" has ${plural(currencyCount, "value")} mixing currency symbols with numbers.`,
      suggestion: "Strip currency symbols and thousands separators, keeping the plain number.",
    });
  }

  if (textCount > 0) {
    issues.push({
      id: `issue-numeric-as-text-${colIndex}`,
      type: "numeric-as-text",
      category: "review",
      column: name,
      affectedCount: textCount,
      examples: textExamples,
      description: `Column "${name}" has ${plural(textCount, "numeric-looking value")} stored as text.`,
      suggestion:
        "Review before converting — leading zeros can be meaningful (e.g. product codes), and percentages may require a scale conversion.",
    });
  }
}

function detectInconsistentDates(
  name: string,
  colIndex: number,
  column: ColumnAnalysis,
  rows: string[][],
  issues: DataIssue[],
  changes: ProposedChange[]
): void {
  if (column.type !== "date" && column.type !== "text") return;

  const safeExamples: IssueExample[] = [];
  let safeAffected = 0;

  const ambiguousExamples: IssueExample[] = [];
  let ambiguousAffected = 0;

  rows.forEach((row, rowIndex) => {
    const raw = row[colIndex] ?? "";
    if (isMissingValue(raw)) return;
    const result = checkDate(raw);

    if (result.kind === "unambiguous") {
      safeAffected++;
      changes.push({
        id: `change-inconsistent-date-format-${rowIndex}-${colIndex}`,
        issueId: `issue-inconsistent-date-format-${colIndex}`,
        type: "inconsistent-date-format",
        category: "safe",
        rowIndex,
        columnIndex: colIndex,
        columnName: name,
        before: raw,
        after: result.iso,
      });
      if (safeExamples.length < 3) safeExamples.push({ before: raw, after: result.iso });
      return;
    }

    if (result.kind === "ambiguous") {
      ambiguousAffected++;
      // Deliberately no ProposedChange here: both day/month readings are valid, so
      // there is no unambiguous "after" value to offer. Silently picking one (even
      // gated behind a checkbox) would be exactly the guess this issue exists to
      // prevent — the value is only ever surfaced for a human to resolve.
      if (ambiguousExamples.length < 3) {
        ambiguousExamples.push({
          before: `Date format is ambiguous: ${raw} could represent ${result.reading.monthFirstLabel} or ${result.reading.dayFirstLabel}.`,
        });
      }
    }
  });

  if (safeAffected > 0) {
    issues.push({
      id: `issue-inconsistent-date-format-${colIndex}`,
      type: "inconsistent-date-format",
      category: "safe",
      column: name,
      affectedCount: safeAffected,
      examples: safeExamples,
      description: `Column "${name}" has ${plural(safeAffected, "date")} in a non-standard format.`,
      suggestion:
        "Convert to ISO format (YYYY-MM-DD). Only converted where day vs. month is unambiguous.",
    });
  }

  if (ambiguousAffected > 0) {
    issues.push({
      id: `issue-ambiguous-date-${colIndex}`,
      type: "ambiguous-date",
      category: "review",
      column: name,
      affectedCount: ambiguousAffected,
      examples: ambiguousExamples,
      description: `Column "${name}" has ${plural(
        ambiguousAffected,
        "date"
      )} where the day/month order is ambiguous.`,
      suggestion:
        "Confirm the intended day/month order in the source data — Project Bridge will not guess which reading is correct.",
    });
  }
}

/** Same value, different capitalization/spacing (e.g. " Acme " vs "ACME"). Safe to unify. */
function detectDuplicateValueFormatting(
  name: string,
  colIndex: number,
  column: ColumnAnalysis,
  rows: string[][],
  issues: DataIssue[],
  changes: ProposedChange[]
): void {
  if (column.type !== "text") return;

  const variantsByKey = new Map<string, Map<string, number[]>>();

  rows.forEach((row, rowIndex) => {
    const raw = row[colIndex] ?? "";
    if (isMissingValue(raw)) return;
    const trimmed = raw.trim();
    const key = normalizationKey(trimmed);
    if (!variantsByKey.has(key)) variantsByKey.set(key, new Map());
    const variants = variantsByKey.get(key)!;
    const list = variants.get(trimmed) ?? [];
    list.push(rowIndex);
    variants.set(trimmed, list);
  });

  const examples: IssueExample[] = [];
  let affected = 0;

  variantsByKey.forEach((variants) => {
    if (variants.size < 2) return;

    let canonical = "";
    let bestCount = -1;
    let bestFirstIndex = Infinity;
    variants.forEach((rowIndexes, trimmed) => {
      const firstIndex = Math.min(...rowIndexes);
      const better =
        rowIndexes.length > bestCount || (rowIndexes.length === bestCount && firstIndex < bestFirstIndex);
      if (better) {
        canonical = trimmed;
        bestCount = rowIndexes.length;
        bestFirstIndex = firstIndex;
      }
    });

    variants.forEach((rowIndexes, trimmed) => {
      if (trimmed === canonical) return;
      rowIndexes.forEach((rowIndex) => {
        // `before` is the trimmed value, not the raw cell, so this change is purely
        // a capitalization fix. Any leading/trailing whitespace on this same cell is
        // handled separately by detectWhitespace (safe) — keeping the two concerns
        // apart avoids one confusing change that silently bundles a case rewrite
        // into what looks like a whitespace cleanup.
        affected++;
        changes.push({
          id: `change-duplicate-value-formatting-${rowIndex}-${colIndex}`,
          issueId: `issue-duplicate-value-formatting-${colIndex}`,
          type: "duplicate-value-formatting",
          // Capitalization can be intentional (acronyms, brand names, product codes),
          // so this is never auto-applied — it always requires explicit review.
          category: "review",
          rowIndex,
          columnIndex: colIndex,
          columnName: name,
          before: trimmed,
          after: canonical,
        });
        if (examples.length < 3) examples.push({ before: trimmed, after: canonical });
      });
    });
  });

  if (affected > 0) {
    issues.push({
      id: `issue-duplicate-value-formatting-${colIndex}`,
      type: "duplicate-value-formatting",
      category: "review",
      column: name,
      affectedCount: affected,
      examples,
      description: `Column "${name}" has ${plural(
        affected,
        "value"
      )} that appear to be the same entry with different capitalization.`,
      suggestion:
        "Review before standardizing — capitalization can be intentional (acronyms, brand names, product codes).",
    });
  }
}

/** Column is mostly Title Case with a few ALL CAPS / all lowercase outliers. Needs review. */
function detectInconsistentCapitalization(
  name: string,
  colIndex: number,
  column: ColumnAnalysis,
  rows: string[][],
  analysis: AnalysisResult,
  issues: DataIssue[],
  changes: ProposedChange[]
): void {
  if (column.type !== "text") return;
  if (isIdLikeColumn(name, column, analysis.totalRows)) return;

  const values: { rowIndex: number; raw: string }[] = [];
  rows.forEach((row, rowIndex) => {
    const raw = row[colIndex] ?? "";
    if (isMissingValue(raw)) return;
    values.push({ rowIndex, raw });
  });
  if (values.length < 3) return;

  const hasLetters = (s: string) => /\p{L}/u.test(s);
  const isAllUpper = (s: string) => hasLetters(s) && s === s.toUpperCase() && s !== s.toLowerCase();
  const isAllLower = (s: string) => hasLetters(s) && s === s.toLowerCase() && s !== s.toUpperCase();
  const isTitleCase = (s: string) => hasLetters(s) && s === toTitleCase(s);

  const titleCaseCount = values.filter((v) => isTitleCase(v.raw)).length;
  // Only enforce Title Case when it's clearly the column's dominant, established style.
  if (titleCaseCount < values.length * 0.6) return;

  const examples: IssueExample[] = [];
  let affected = 0;

  values.forEach(({ rowIndex, raw }) => {
    if (isTitleCase(raw)) return;
    if (!isAllUpper(raw) && !isAllLower(raw)) return;
    if (raw.trim().length <= 2) return; // likely an intentional abbreviation

    const suggested = toTitleCase(raw);
    affected++;
    changes.push({
      id: `change-inconsistent-capitalization-${rowIndex}-${colIndex}`,
      issueId: `issue-inconsistent-capitalization-${colIndex}`,
      type: "inconsistent-capitalization",
      category: "review",
      rowIndex,
      columnIndex: colIndex,
      columnName: name,
      before: raw,
      after: suggested,
    });
    if (examples.length < 3) examples.push({ before: raw, after: suggested });
  });

  if (affected > 0) {
    issues.push({
      id: `issue-inconsistent-capitalization-${colIndex}`,
      type: "inconsistent-capitalization",
      category: "review",
      column: name,
      affectedCount: affected,
      examples,
      description: `Column "${name}" is mostly Title Case, but ${plural(
        affected,
        "value"
      )} use different capitalization.`,
      suggestion: "Review before converting — some values may intentionally be an acronym or code.",
    });
  }
}

export function detectIssues(parsed: ParsedCsv, analysis: AnalysisResult): IssueDetectionResult {
  const issues: DataIssue[] = [];
  const changes: ProposedChange[] = [];
  const { headers, rows } = parsed;

  detectHeaderIssues(parsed, issues);
  const emptyRowIndexes = detectRowLevelIssues(rows, issues, changes);
  detectDuplicateIds(headers, rows, analysis, issues);

  headers.forEach((name, colIndex) => {
    const column = analysis.columns[colIndex];
    if (column.type === "empty") return;

    detectWhitespace(name, colIndex, rows, issues, changes);
    detectEmptyStrings(name, colIndex, rows, issues, emptyRowIndexes);
    detectNumericFormatting(name, colIndex, column, rows, issues, changes);
    detectInconsistentDates(name, colIndex, column, rows, issues, changes);
    detectDuplicateValueFormatting(name, colIndex, column, rows, issues, changes);
    detectInconsistentCapitalization(name, colIndex, column, rows, analysis, issues, changes);
  });

  return { issues, changes };
}


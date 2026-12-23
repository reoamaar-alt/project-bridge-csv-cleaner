import { isMissingValue, MAX_ANALYZED_ROWS, PREVIEW_ROW_COUNT } from "./constants";
import { checkDate, isRealCalendarDate, parseSafeNumeric } from "./normalize";
import type { AnalysisResult, ColumnAnalysis, ColumnType, ParsedCsv } from "./types";

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const BOOLEAN_VALUES = new Set(["true", "false", "yes", "no"]);

// Column type detection and numeric summaries (min/max/average/median) both need to
// agree with the currency-formatting Safe Fix on what counts as "a number" — this
// used to be a separate, more naive implementation here that stripped every comma
// unconditionally, so a column of European-style decimals (e.g. "1,5" meaning 1.5)
// was silently typed "numeric" with statistics computed from the corrupted value
// (15 instead of 1.5). Reusing `parseSafeNumeric` fixes both at once.
const parseNumeric = parseSafeNumeric;

/**
 * Recognizes a value as "a date" for column-typing purposes only — this never guesses
 * which reading an ambiguous value uses. Deliberately reuses `checkDate` (the same
 * day/month-ambiguity-aware logic that drives issue detection) instead of the previous
 * approach of `Date.parse`, which assumes US month-first order and was silently
 * mis-typing whole columns as "text" whenever they contained an unambiguous day-first
 * date like "13/08/2026" (Date.parse can't read "13" as a month, so it returned NaN).
 * That mismatch never affected which fixes got applied, only the "Type" label shown in
 * Column Statistics — but a wrong label is still a real inconsistency worth fixing.
 *
 * Trade-off: `checkDate` only recognizes 4-digit years, so a 2-digit-year date like
 * "08/15/26" now types as "text" rather than "date". That's intentional — a 2-digit
 * year is its own source of ambiguity (which century?) that neither this app nor
 * `Date.parse` ever resolved reliably, so it's better addressed by human review than
 * by a type label that implies more confidence than the data supports.
 *
 * Second regression note: an ISO-shaped value isn't automatically a real date either —
 * "2026-13-45" matches the YYYY-MM-DD shape but month 13 and day 45 don't exist on any
 * calendar. `checkDate` treats already-ISO-shaped text as "nothing to fix" (correct for
 * a genuinely valid ISO date, since there's no conversion to offer), which meant this
 * function used to wave through garbage-but-ISO-shaped values as confidently "a date"
 * too. It now checks real calendar validity for the ISO case explicitly, the same way
 * the slash/dot-separated cases already do.
 */
function isRecognizedDate(raw: string): boolean {
  const value = raw.trim();
  if (ISO_DATE_REGEX.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return isRealCalendarDate(y, m, d);
  }
  return checkDate(value).kind !== "none";
}

function detectColumnType(values: string[]): ColumnType {
  const nonMissing = values.filter((v) => !isMissingValue(v));
  if (nonMissing.length === 0) return "empty";

  if (nonMissing.every((v) => parseNumeric(v) !== null)) return "numeric";
  if (nonMissing.every((v) => isRecognizedDate(v))) return "date";
  if (nonMissing.every((v) => BOOLEAN_VALUES.has(v.trim().toLowerCase()))) return "boolean";
  return "text";
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function analyzeColumn(name: string, values: string[], emptyRowMask: readonly boolean[]): ColumnAnalysis {
  // A completely empty row (every cell missing — see emptyRowMask below) is an
  // intentional blank spacer, not a record with missing data, so its cell in this
  // column must not count toward missingCount. This is the only line that needs the
  // mask: `nonMissingValues`, column type detection, and numeric stats below are
  // already unaffected either way, because a spacer row's cell is always "" and so
  // was already excluded from all of those by plain `isMissingValue` on its own.
  const missingCount = values.filter((v, i) => !emptyRowMask[i] && isMissingValue(v)).length;
  const nonMissingValues = values.filter((v) => !isMissingValue(v));

  const seen = new Set<string>();
  let duplicateValueCount = 0;
  for (const value of nonMissingValues) {
    const key = value.trim().toLowerCase();
    if (seen.has(key)) duplicateValueCount++;
    else seen.add(key);
  }

  const type = detectColumnType(values);
  const column: ColumnAnalysis = {
    name,
    type,
    missingCount,
    missingPercent: values.length === 0 ? 0 : (missingCount / values.length) * 100,
    uniqueCount: seen.size,
    duplicateValueCount,
  };

  if (type === "numeric") {
    const numbers = nonMissingValues
      .map(parseNumeric)
      .filter((n): n is number => n !== null)
      .sort((a, b) => a - b);

    if (numbers.length > 0) {
      const sum = numbers.reduce((acc, n) => acc + n, 0);
      column.numeric = {
        min: numbers[0],
        max: numbers[numbers.length - 1],
        average: sum / numbers.length,
        median: median(numbers),
      };
    }
  }

  return column;
}

export function analyzeCsv(fileName: string, parsed: ParsedCsv): AnalysisResult {
  const { headers, rows, malformedRowCount } = parsed;
  const truncated = rows.length > MAX_ANALYZED_ROWS;
  const analyzedRows = truncated ? rows.slice(0, MAX_ANALYZED_ROWS) : rows;

  // Same "every cell missing" definition as the Empty row issue in issues.ts and the
  // duplicate-row exclusion just below — kept as one predicate here so all three stay
  // consistent about what counts as an intentional blank spacer row.
  const emptyRowMask = analyzedRows.map((row) => row.every(isMissingValue));

  const columns = headers.map((name, colIndex) =>
    analyzeColumn(
      name,
      analyzedRows.map((row) => row[colIndex] ?? ""),
      emptyRowMask
    )
  );

  const totalMissingValues = columns.reduce((acc, c) => acc + c.missingCount, 0);
  const rowsWithMissingValues = analyzedRows.filter(
    (row, i) => !emptyRowMask[i] && row.some((cell) => isMissingValue(cell))
  ).length;

  const seenRows = new Set<string>();
  let duplicateRowCount = 0;
  for (const row of analyzedRows) {
    // Completely empty rows are never counted as "duplicates" of one another here.
    // A report with several blank rows used as visual spacing between sections
    // isn't the same problem as two rows of real data pasted in twice, and
    // counting it that way would both show a misleading "Duplicate Rows" count
    // and wrongly dock the quality score for what is actually intentional
    // structure. Uses the same definition of "empty" as the empty-row issue in
    // issues.ts, so the two stay consistent.
    if (row.every(isMissingValue)) continue;
    const key = row.map((c) => c.trim().toLowerCase()).join("");
    if (seenRows.has(key)) duplicateRowCount++;
    else seenRows.add(key);
  }

  const emptyColumns = columns.filter((c) => c.type === "empty").map((c) => c.name);

  return {
    fileName,
    headers,
    totalRows: analyzedRows.length,
    totalColumns: headers.length,
    totalMissingValues,
    rowsWithMissingValues,
    duplicateRowCount,
    emptyColumns,
    columns,
    preview: analyzedRows.slice(0, PREVIEW_ROW_COUNT),
    truncated,
    malformedRowCount,
  };
}

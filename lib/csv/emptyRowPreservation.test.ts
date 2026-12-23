import { describe, expect, it } from "vitest";
import { analyzeCsv } from "./analyze";
import { applyAcceptedChanges, buildDefaultAcceptedMap } from "./changes";
import { detectIssues } from "./issues";
import { parseCsv } from "./parseCsv";
import { calculateQualityScore } from "./qualityScore";
import { tokenizeCsv } from "./tokenize";

/**
 * Regression tests for a real-world bug report: a user's monthly CSV report used
 * completely blank rows as intentional visual spacing between sections. Project
 * Bridge classified them as a "Safe Fix" and removed them by default, compressing
 * the report and destroying the user's intended layout. Blank rows must be
 * preserved by default everywhere in the pipeline — parsing, issue detection,
 * default change selection, and applying other changes — and only ever removed
 * if the user explicitly opts in.
 */

function pipeline(csvText: string) {
  const parsed = parseCsv(csvText);
  const analysis = analyzeCsv("test.csv", parsed);
  const { issues, changes } = detectIssues(parsed, analysis);
  const quality = calculateQualityScore(analysis, issues);
  return { parsed, analysis, issues, changes, quality };
}

// Section 1 (2 rows) — blank spacer row — Section 2 (2 rows)
const REPORT_WITH_SPACER_ROW = [
  "Equipment ID,Equipment Type,Maintenance Cost",
  "EQ001,Forklift,500",
  "EQ002,Generator,750",
  ",,",
  "EQ003,Lathe,300",
  "EQ004,CNC Machine,900",
].join("\n");

describe("completely empty rows are preserved by default (bug fix)", () => {
  it("keeps a blank row in the parsed data at its original position", () => {
    const { parsed } = pipeline(REPORT_WITH_SPACER_ROW);

    expect(parsed.rows).toHaveLength(5);
    expect(parsed.rows[2]).toEqual(["", "", ""]);
    expect(parsed.rows[0][0]).toBe("EQ001");
    expect(parsed.rows[4][0]).toBe("EQ004");
  });

  it("preserves a blank line with no commas at all (not just a comma-padded blank row)", () => {
    // The tokenizer used to silently drop a bare blank line before parseCsv ever
    // saw it — no issue, no checkbox, no visibility at all. This is the exact
    // shape a real spreadsheet export produces for a blank row.
    const csv = [
      "Equipment ID,Equipment Type,Maintenance Cost",
      "EQ001,Forklift,500",
      "", // bare blank line, no commas
      "EQ003,Lathe,300",
    ].join("\n");

    const { parsed } = pipeline(csv);
    expect(parsed.rows).toHaveLength(3);
    expect(parsed.rows[1]).toEqual(["", "", ""]);
    expect(parsed.rows[2][0]).toBe("EQ003");
  });

  it("reports the empty row as Review Required, never a Safe Fix", () => {
    const { issues } = pipeline(REPORT_WITH_SPACER_ROW);

    const emptyRowIssue = issues.find((i) => i.type === "empty-row");
    expect(emptyRowIssue).toBeDefined();
    expect(emptyRowIssue?.category).toBe("review");
    expect(emptyRowIssue?.affectedCount).toBe(1);
  });

  it("is never pre-selected for removal by default", () => {
    const { changes } = pipeline(REPORT_WITH_SPACER_ROW);

    const emptyRowChange = changes.find((c) => c.type === "empty-row");
    expect(emptyRowChange).toBeDefined();

    const defaults = buildDefaultAcceptedMap(changes);
    expect(defaults[emptyRowChange!.id]).toBe(false);
  });

  it("stays in place when only the default (Safe Fix) changes are applied", () => {
    const { parsed, changes } = pipeline(REPORT_WITH_SPACER_ROW);

    const defaults = buildDefaultAcceptedMap(changes);
    const acceptedChanges = changes.filter((c) => defaults[c.id]);

    // Sanity check: this file has no other Safe Fixes to apply, so applying the
    // defaults should be a no-op — proving nothing removes the row "by accident".
    const cleaned = applyAcceptedChanges(parsed, acceptedChanges);

    expect(cleaned.rows).toHaveLength(5);
    expect(cleaned.rows[2]).toEqual(["", "", ""]);
    expect(cleaned.rows[0][0]).toBe("EQ001");
    expect(cleaned.rows[1][0]).toBe("EQ002");
    expect(cleaned.rows[3][0]).toBe("EQ003");
    expect(cleaned.rows[4][0]).toBe("EQ004");
  });

  it("keeps rows before and after the blank row in their original relative order", () => {
    const csv = [
      "Equipment ID,Equipment Type,Maintenance Cost",
      "EQ001,Forklift,500",
      "EQ002,Generator,750",
      ",,",
      ",,",
      "EQ003,Lathe,300",
    ].join("\n");
    const { parsed, changes } = pipeline(csv);

    const defaults = buildDefaultAcceptedMap(changes);
    const cleaned = applyAcceptedChanges(
      parsed,
      changes.filter((c) => defaults[c.id])
    );

    // Two blank spacer rows, unresolved, should still separate section 1 from
    // section 2 by exactly the same gap as in the original file.
    expect(cleaned.rows.map((r) => r[0])).toEqual(["EQ001", "EQ002", "", "", "EQ003"]);
  });

  it("can still be removed if the user explicitly chooses to (opt-in, not automatic)", () => {
    const { parsed, changes } = pipeline(REPORT_WITH_SPACER_ROW);

    const emptyRowChange = changes.find((c) => c.type === "empty-row")!;
    const cleaned = applyAcceptedChanges(parsed, [emptyRowChange]);

    expect(cleaned.rows).toHaveLength(4);
    expect(cleaned.rows.map((r) => r[0])).toEqual(["EQ001", "EQ002", "EQ003", "EQ004"]);
  });

  it("does not count a blank interior row as malformed", () => {
    const { parsed } = pipeline(REPORT_WITH_SPACER_ROW);
    // Only the blank row differs in raw shape from the header (it started as a
    // bare line with 0 or fewer fields before padding) — it must not be reported
    // as "malformed", which would misleadingly suggest corrupted data.
    expect(parsed.malformedRowCount).toBe(0);
  });

  it("still counts a genuinely ragged (non-blank) row as malformed, alongside a preserved blank row", () => {
    const csv = [
      "Equipment ID,Equipment Type,Maintenance Cost",
      "EQ001,Forklift,500",
      "", // intentional blank spacer
      "EQ002,Lathe", // genuinely short/ragged row, missing a real value
    ].join("\n");
    const { parsed } = pipeline(csv);

    expect(parsed.rows[1]).toEqual(["", "", ""]);
    expect(parsed.rows[2]).toEqual(["EQ002", "Lathe", ""]);
    expect(parsed.malformedRowCount).toBe(1);
  });

  it("whitespace trimming elsewhere in the file still works while the blank row stays untouched", () => {
    const csv = [
      "Equipment ID,Equipment Type,Maintenance Cost",
      "EQ001, Forklift ,500",
      ",,",
      "EQ002,Lathe,300",
    ].join("\n");
    const { parsed, changes } = pipeline(csv);

    const whitespaceChange = changes.find((c) => c.type === "whitespace");
    expect(whitespaceChange?.category).toBe("safe");

    const defaults = buildDefaultAcceptedMap(changes);
    const cleaned = applyAcceptedChanges(
      parsed,
      changes.filter((c) => defaults[c.id])
    );

    expect(cleaned.rows[0]).toEqual(["EQ001", "Forklift", "500"]);
    expect(cleaned.rows[1]).toEqual(["", "", ""]); // still present, still in position
    expect(cleaned.rows[2]).toEqual(["EQ002", "Lathe", "300"]);
  });

  it("never flags multiple blank spacer rows as duplicate rows", () => {
    const csv = [
      "Equipment ID,Equipment Type,Maintenance Cost",
      "EQ001,Forklift,500",
      ",,",
      "EQ002,Generator,750",
      ",,",
      "EQ003,Lathe,300",
    ].join("\n");
    const { issues } = pipeline(csv);

    expect(issues.find((i) => i.type === "duplicate-row")).toBeUndefined();
    const emptyRowIssue = issues.find((i) => i.type === "empty-row");
    expect(emptyRowIssue?.affectedCount).toBe(2);
  });

  it("does not inflate the Duplicate Rows stat or quality score for multiple blank spacer rows", () => {
    const csv = [
      "Equipment ID,Equipment Type,Maintenance Cost",
      "EQ001,Forklift,500",
      ",,",
      "EQ002,Generator,750",
      ",,",
      "EQ003,Lathe,300",
    ].join("\n");
    const { analysis, quality } = pipeline(csv);

    expect(analysis.duplicateRowCount).toBe(0);
    expect(quality.breakdown.duplicateRowsDeduction).toBe(0);
  });

  it("still correctly flags genuine duplicate rows (real repeated data, not blank spacing)", () => {
    const csv = [
      "Equipment ID,Equipment Type,Maintenance Cost",
      "EQ001,Forklift,500",
      "EQ001,Forklift,500", // exact duplicate of a real data row
      "EQ002,Lathe,300",
    ].join("\n");
    const { issues, analysis, changes } = pipeline(csv);

    const dupIssue = issues.find((i) => i.type === "duplicate-row");
    expect(dupIssue).toBeDefined();
    expect(dupIssue?.category).toBe("safe");
    expect(analysis.duplicateRowCount).toBe(1);

    // Genuine duplicate rows remain a Safe Fix, pre-selected by default — this
    // bug fix only changes behavior for completely empty rows.
    const dupChange = changes.find((c) => c.type === "duplicate-row");
    const defaults = buildDefaultAcceptedMap(changes);
    expect(defaults[dupChange!.id]).toBe(true);
  });
});

describe("tokenizeCsv distinguishes an intentional interior blank line from a trailing EOF artifact", () => {
  it("preserves an interior blank line as a one-field row", () => {
    expect(tokenizeCsv("a,b\n\nc,d\n")).toEqual([["a", "b"], [""], ["c", "d"]]);
  });

  it("drops a single stray blank line at the very end of the file", () => {
    expect(tokenizeCsv("a,b\nc,d\n\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("preserves multiple genuinely blank interior lines", () => {
    expect(tokenizeCsv("a,b\n\n\nc,d\n")).toEqual([["a", "b"], [""], [""], ["c", "d"]]);
  });
});

/**
 * Regression tests for a follow-up UX bug: a completely empty row was correctly
 * preserved and correctly reported once as a row-level "Empty row" issue, but the
 * same row's blank cells ALSO tripped the per-column "empty value" (empty-string)
 * check in every single column — so a 10-column file with one blank spacer row
 * showed up as 11 issues in the table (1 empty-row + 10 empty-value), making a
 * single blank row look like ten separate problems.
 */
describe("a completely empty row is reported as exactly one issue, not one per column", () => {
  const CSV_WITH_SPACER_ROW = [
    "Equipment ID,Equipment Type,Notes,Last Maintenance",
    "EQ001,Forklift,Fine,2026-08-01",
    ",,,",
    "EQ002,Generator,Also fine,2026-08-05",
  ].join("\n");

  it("creates exactly one empty-row issue for the blank row", () => {
    const { issues } = pipeline(CSV_WITH_SPACER_ROW);
    const emptyRowIssues = issues.filter((i) => i.type === "empty-row");

    expect(emptyRowIssues).toHaveLength(1);
    expect(emptyRowIssues[0].affectedCount).toBe(1);
  });

  it("does not also create a per-column empty-value issue for any column in that row", () => {
    const { issues } = pipeline(CSV_WITH_SPACER_ROW);
    const emptyStringIssues = issues.filter((i) => i.type === "empty-string");

    // 4 columns, all blank only in the one spacer row — none of them should
    // report an "empty value" issue, since that row is already fully accounted
    // for by the single empty-row issue above.
    expect(emptyStringIssues).toHaveLength(0);
  });

  it("keeps the empty-row issue Review Required", () => {
    const { issues } = pipeline(CSV_WITH_SPACER_ROW);
    const emptyRowIssue = issues.find((i) => i.type === "empty-row");

    expect(emptyRowIssue?.category).toBe("review");
  });

  it("still reports a per-column empty value when the row is only partially empty", () => {
    const csv = [
      "Equipment ID,Equipment Type,Notes,Last Maintenance",
      "EQ001,Forklift,Fine,2026-08-01",
      "EQ002,CNC Machine,,2026-08-01", // Notes is blank, but the row is not empty
      "EQ003,Generator,Also fine,2026-08-05",
    ].join("\n");
    const { issues } = pipeline(csv);

    expect(issues.find((i) => i.type === "empty-row")).toBeUndefined();

    const notesIssue = issues.find((i) => i.type === "empty-string" && i.column === "Notes");
    expect(notesIssue).toBeDefined();
    expect(notesIssue?.affectedCount).toBe(1);
    expect(notesIssue?.category).toBe("review");
  });

  it("counts a genuinely blank cell in a non-empty row separately from a fully blank row in the same file", () => {
    const csv = [
      "Equipment ID,Equipment Type,Notes,Last Maintenance",
      "EQ001,Forklift,,2026-08-01", // partially empty row: blank Notes only
      ",,,", // fully empty spacer row
      "EQ002,Generator,Also fine,2026-08-05",
    ].join("\n");
    const { issues } = pipeline(csv);

    const emptyRowIssue = issues.find((i) => i.type === "empty-row");
    expect(emptyRowIssue?.affectedCount).toBe(1);

    // Only the partially-empty row's Notes cell counts here — the fully empty
    // row's Notes cell is already covered by the empty-row issue above.
    const notesIssue = issues.find((i) => i.type === "empty-string" && i.column === "Notes");
    expect(notesIssue?.affectedCount).toBe(1);
  });

  it("still preserves the blank row at its original position, unchanged by this fix", () => {
    const { parsed, changes } = pipeline(CSV_WITH_SPACER_ROW);
    const defaults = buildDefaultAcceptedMap(changes);
    const cleaned = applyAcceptedChanges(
      parsed,
      changes.filter((c) => defaults[c.id])
    );

    expect(cleaned.rows).toHaveLength(3);
    expect(cleaned.rows[1]).toEqual(["", "", "", ""]);
    expect(cleaned.rows.map((r) => r[0])).toEqual(["EQ001", "", "EQ002"]);
  });

  it("does not affect genuine duplicate-row detection", () => {
    const csv = [
      "Equipment ID,Equipment Type,Notes,Last Maintenance",
      "EQ001,Forklift,Fine,2026-08-01",
      "EQ001,Forklift,Fine,2026-08-01", // exact duplicate of real data
      ",,,", // unrelated blank spacer row
      "EQ002,Generator,Also fine,2026-08-05",
    ].join("\n");
    const { issues } = pipeline(csv);

    const dupIssue = issues.find((i) => i.type === "duplicate-row");
    expect(dupIssue).toBeDefined();
    expect(dupIssue?.category).toBe("safe");
    expect(dupIssue?.affectedCount).toBe(1);

    const emptyRowIssue = issues.find((i) => i.type === "empty-row");
    expect(emptyRowIssue?.affectedCount).toBe(1);
    expect(issues.filter((i) => i.type === "empty-string")).toHaveLength(0);
  });

  it("does not change the quality score contribution of a preserved blank row", () => {
    const { quality } = pipeline(CSV_WITH_SPACER_ROW);
    // Blank rows were already excluded from every score deduction before this
    // fix (see the empty-row preservation fix); this just confirms suppressing
    // the redundant empty-string issues doesn't change that.
    expect(quality.breakdown.duplicateRowsDeduction).toBe(0);
    expect(quality.breakdown.invalidValuesDeduction).toBe(0);
  });
});

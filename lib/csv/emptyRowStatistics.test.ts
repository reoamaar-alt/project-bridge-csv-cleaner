import { describe, expect, it } from "vitest";
import { analyzeCsv } from "./analyze";
import { detectIssues } from "./issues";
import { parseCsv } from "./parseCsv";
import { calculateQualityScore } from "./qualityScore";

/**
 * Regression tests for a statistics bug found during manual validation: a
 * completely empty row (intentional blank spacing, e.g. between sections of a
 * report) was correctly preserved, correctly flagged once as a Review Required
 * "Empty row" issue, and correctly excluded from duplicate-row detection — but its
 * cells were still counted toward each column's Missing Values and, from there,
 * the quality score's missing-values deduction. A blank spacer row is not a record
 * with incomplete data, so it must contribute zero to that statistic in either
 * direction, while a genuinely partially-empty row must keep counting exactly as
 * before.
 */
function pipeline(csvText: string) {
  const parsed = parseCsv(csvText);
  const analysis = analyzeCsv("test.csv", parsed);
  const { issues, changes } = detectIssues(parsed, analysis);
  const quality = calculateQualityScore(analysis, issues);
  return { parsed, analysis, issues, changes, quality };
}

describe("A. a single completely empty row", () => {
  const csv = ["ID,Name,Date", "1,Alice,2026-08-01", ",,", "2,Bob,2026-08-02"].join("\n");

  it("is still detected as an Empty row issue", () => {
    const { issues } = pipeline(csv);
    const emptyRowIssue = issues.find((i) => i.type === "empty-row");
    expect(emptyRowIssue).toBeDefined();
    expect(emptyRowIssue?.category).toBe("review");
    expect(emptyRowIssue?.affectedCount).toBe(1);
  });

  it("does not count the blank row's cells toward Missing Values", () => {
    const { analysis } = pipeline(csv);
    expect(analysis.totalMissingValues).toBe(0);
    for (const column of analysis.columns) {
      expect(column.missingCount).toBe(0);
    }
  });

  it("does not lose quality-score points for the blank row", () => {
    const { quality } = pipeline(csv);
    expect(quality.breakdown.missingValuesDeduction).toBe(0);
  });
});

describe("B. multiple completely empty rows (the exact reported scenario)", () => {
  // Two bare blank lines used as spacing, matching the user's report verbatim.
  const csv = ["ID,Name,Date", "1,Alice,2026-08-01", "", "", "2,Bob,2026-08-02"].join("\n");

  it("matches the expected Rows/Columns/Missing/Duplicate/Score numbers", () => {
    const { analysis, issues, quality } = pipeline(csv);

    expect(analysis.totalRows).toBe(4);
    expect(analysis.totalColumns).toBe(3);
    expect(analysis.totalMissingValues).toBe(0);
    expect(analysis.duplicateRowCount).toBe(0);

    expect(issues).toHaveLength(1);
    const emptyRowIssue = issues[0];
    expect(emptyRowIssue.type).toBe("empty-row");
    expect(emptyRowIssue.category).toBe("review");
    expect(emptyRowIssue.affectedCount).toBe(2);

    expect(quality.score).toBe(100);
  });

  it("neither blank row contributes to any column's missing count", () => {
    const { analysis } = pipeline(csv);
    for (const column of analysis.columns) {
      expect(column.missingCount).toBe(0);
      expect(column.missingPercent).toBe(0);
    }
  });

  it("does not count either blank row toward rowsWithMissingValues", () => {
    const { analysis } = pipeline(csv);
    expect(analysis.rowsWithMissingValues).toBe(0);
  });

  it("still preserves both blank rows in the data preview, at their original positions", () => {
    const { parsed } = pipeline(csv);
    expect(parsed.rows).toHaveLength(4);
    expect(parsed.rows[1]).toEqual(["", "", ""]);
    expect(parsed.rows[2]).toEqual(["", "", ""]);
    expect(parsed.rows[0][0]).toBe("1");
    expect(parsed.rows[3][0]).toBe("2");
  });
});

describe("C. a partially empty row (unchanged behavior)", () => {
  const csv = [
    "Equipment ID,Equipment Type,Last Maintenance",
    "EQ001,Forklift,2026-08-01",
    "EQ002,CNC Machine,",
  ].join("\n");

  it("still counts the blank Date cell as a missing value", () => {
    const { analysis } = pipeline(csv);
    const dateColumn = analysis.columns.find((c) => c.name === "Last Maintenance");
    expect(dateColumn?.missingCount).toBe(1);
    expect(analysis.totalMissingValues).toBe(1);
  });

  it("still produces the per-column empty-value issue for that cell", () => {
    const { issues } = pipeline(csv);
    const emptyValueIssue = issues.find(
      (i) => i.type === "empty-string" && i.column === "Last Maintenance"
    );
    expect(emptyValueIssue).toBeDefined();
    expect(emptyValueIssue?.affectedCount).toBe(1);
    expect(issues.find((i) => i.type === "empty-row")).toBeUndefined();
  });

  it("still docks the quality score for the genuinely missing value", () => {
    const { quality } = pipeline(csv);
    expect(quality.breakdown.missingValuesDeduction).toBeGreaterThan(0);
  });
});

describe("D. a file mixing completely empty spacer rows and partially empty rows", () => {
  const csv = [
    "Equipment ID,Equipment Type,Notes,Last Maintenance",
    "EQ001,Forklift,,2026-08-01", // partially empty: blank Notes only
    ",,,", // fully empty spacer row
    "EQ002,Generator,Also fine,2026-08-05",
  ].join("\n");

  it("counts only the partially-empty cell as missing, not the spacer row's cells", () => {
    const { analysis } = pipeline(csv);

    // Exactly one missing value in the whole file: EQ001's blank Notes cell.
    expect(analysis.totalMissingValues).toBe(1);

    const notesColumn = analysis.columns.find((c) => c.name === "Notes");
    expect(notesColumn?.missingCount).toBe(1);

    for (const column of analysis.columns) {
      if (column.name === "Notes") continue;
      expect(column.missingCount).toBe(0);
    }
  });

  it("reports exactly one empty-row issue and one empty-value issue, not conflated", () => {
    const { issues } = pipeline(csv);

    const emptyRowIssue = issues.find((i) => i.type === "empty-row");
    expect(emptyRowIssue?.affectedCount).toBe(1);

    const notesIssue = issues.find((i) => i.type === "empty-string" && i.column === "Notes");
    expect(notesIssue?.affectedCount).toBe(1);
  });

  it("only docks the quality score for the one genuinely missing cell", () => {
    const { analysis, quality } = pipeline(csv);
    const totalCells = analysis.totalRows * analysis.totalColumns; // 3 rows * 4 cols = 12
    const expectedDeduction = Math.round((1 / totalCells) * 30);
    expect(quality.breakdown.missingValuesDeduction).toBe(expectedDeduction);
    expect(quality.breakdown.missingValuesDeduction).toBeGreaterThan(0);
  });

  it("does not count the spacer row toward rowsWithMissingValues, but does count the partial row", () => {
    const { analysis } = pipeline(csv);
    expect(analysis.rowsWithMissingValues).toBe(1);
  });
});

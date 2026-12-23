import { describe, expect, it } from "vitest";
import { analyzeCsv } from "./analyze";
import { detectIssues } from "./issues";
import { parseCsv } from "./parseCsv";
import { calculateQualityScore } from "./qualityScore";

/**
 * Regression test for the reported bug: "Test 3" from manual validation — a Last
 * Maintenance column full of ambiguous slash dates was silently treated as clean
 * (0 issues, 0 review required, 100/100 score). Project Bridge must never assume a
 * day/month reading when both are valid; ambiguous dates must be flagged for review
 * without being auto-transformed or penalized in the score.
 */
const AMBIGUOUS_ONLY_CSV = [
  "Equipment ID,Equipment Type,Last Maintenance",
  "EQ001,CNC Machine,03/04/2026",
  "EQ002,CNC Machine,04/05/2026",
  "EQ003,Lathe,05/06/2026",
].join("\n");

function detect(csvText: string) {
  const parsed = parseCsv(csvText);
  const analysis = analyzeCsv("test.csv", parsed);
  return { ...detectIssues(parsed, analysis), analysis };
}

describe("ambiguous date detection (bug fix)", () => {
  it("flags all-ambiguous dates as Review Required instead of reporting 0 issues", () => {
    const { issues, changes, analysis } = detect(AMBIGUOUS_ONLY_CSV);

    const ambiguousIssue = issues.find((i) => i.type === "ambiguous-date");
    expect(ambiguousIssue).toBeDefined();
    expect(ambiguousIssue?.category).toBe("review");
    expect(ambiguousIssue?.column).toBe("Last Maintenance");
    expect(ambiguousIssue?.affectedCount).toBe(3);

    // No "inconsistent-date-format" (safe) issue should appear — nothing here is safe.
    expect(issues.find((i) => i.type === "inconsistent-date-format")).toBeUndefined();

    // No transformation is ever proposed for an ambiguous value.
    expect(changes.some((c) => c.columnName === "Last Maintenance")).toBe(false);

    // The score should not drop just because dates are ambiguous — the underlying
    // data may well be valid, we just can't tell which reading it uses.
    const quality = calculateQualityScore(analysis, issues);
    expect(quality.score).toBe(100);
    expect(quality.breakdown.formattingDeduction).toBe(0);
    expect(quality.breakdown.invalidValuesDeduction).toBe(0);
  });

  it("explains the ambiguity in plain language, per the required message format", () => {
    const { issues } = detect(AMBIGUOUS_ONLY_CSV);
    const ambiguousIssue = issues.find((i) => i.type === "ambiguous-date");

    expect(ambiguousIssue?.examples[0]?.before).toBe(
      "Date format is ambiguous: 03/04/2026 could represent March 4 or April 3."
    );
  });

  it("still auto-proposes a fix for clearly unambiguous slash dates", () => {
    const csv = [
      "Equipment ID,Last Maintenance",
      "EQ001,08/15/2026", // day=15 > 12 -> unambiguous MM/DD/YYYY
      "EQ002,13/08/2026", // first=13 > 12 -> unambiguous DD/MM/YYYY
    ].join("\n");

    const { issues, changes } = detect(csv);

    const safeIssue = issues.find((i) => i.type === "inconsistent-date-format");
    expect(safeIssue).toBeDefined();
    expect(safeIssue?.category).toBe("safe");
    expect(safeIssue?.affectedCount).toBe(2);
    expect(issues.find((i) => i.type === "ambiguous-date")).toBeUndefined();

    const dateChanges = changes.filter((c) => c.columnName === "Last Maintenance");
    expect(dateChanges).toHaveLength(2);
    expect(dateChanges.find((c) => c.before === "08/15/2026")?.after).toBe("2026-08-15");
    expect(dateChanges.find((c) => c.before === "13/08/2026")?.after).toBe("2026-08-13");
  });

  it("leaves already-ISO dates untouched and reports no date issues for them", () => {
    const csv = [
      "Equipment ID,Last Maintenance",
      "EQ001,2026-08-01",
      "EQ002,2026-09-12",
    ].join("\n");

    const { issues, changes } = detect(csv);

    expect(issues.find((i) => i.type === "inconsistent-date-format")).toBeUndefined();
    expect(issues.find((i) => i.type === "ambiguous-date")).toBeUndefined();
    expect(changes.filter((c) => c.columnName === "Last Maintenance")).toHaveLength(0);
  });

  it("reports both a safe fix and a review-required issue when a column mixes the two", () => {
    const csv = [
      "Equipment ID,Signup Date",
      "EQ001,13/02/2024", // unambiguous (day-first)
      "EQ002,01/05/2024", // ambiguous
      "EQ003,03/04/2024", // ambiguous
    ].join("\n");

    const { issues, changes } = detect(csv);

    const safeIssue = issues.find((i) => i.type === "inconsistent-date-format");
    const ambiguousIssue = issues.find((i) => i.type === "ambiguous-date");

    expect(safeIssue?.affectedCount).toBe(1);
    expect(ambiguousIssue?.affectedCount).toBe(2);
    expect(ambiguousIssue?.category).toBe("review");

    // Only the unambiguous row gets a proposed change.
    const dateChanges = changes.filter((c) => c.columnName === "Signup Date");
    expect(dateChanges).toHaveLength(1);
    expect(dateChanges[0].before).toBe("13/02/2024");
  });
});

/**
 * Regression test for a labeling bug found during manual stress-testing ("Test 4"):
 * empty values were flagged as a "Safe Fix" even though the issue's own suggestion
 * text says "No automatic fix is offered — review the source data..." A category of
 * "safe" is supposed to mean Project Bridge can and will fix it unattended, which
 * isn't true here — nobody, human or software, gets to guess what a blank cell was
 * supposed to contain. That contradiction between the badge and the text undermines
 * the whole "we're careful with your data" pitch, so it must always read "review".
 */
describe("empty values are Review Required, never a Safe Fix (bug fix)", () => {
  it("categorizes an empty-string issue as review, with no proposed change attached", () => {
    const csv = ["Equipment ID,Notes", "EQ001,Fine", "EQ002,", "EQ003,Also fine"].join("\n");
    const { issues, changes } = detect(csv);

    const emptyIssue = issues.find((i) => i.type === "empty-string");
    expect(emptyIssue).toBeDefined();
    expect(emptyIssue?.category).toBe("review");
    expect(emptyIssue?.affectedCount).toBe(1);

    // Never proposed as a change — there's nothing to auto-apply, by design.
    expect(changes.some((c) => c.type === "empty-string")).toBe(false);
  });

  it("does not double-count empty values in the quality score", () => {
    // The same blank cell is already penalized once via missingValuesDeduction;
    // making empty-string "review" must not also dock invalidValuesDeduction.
    const csv = ["Equipment ID,Notes", "EQ001,Fine", "EQ002,", "EQ003,Also fine"].join("\n");
    const { issues, analysis } = detect(csv);

    const quality = calculateQualityScore(analysis, issues);
    expect(quality.breakdown.invalidValuesDeduction).toBe(0);
    expect(quality.breakdown.missingValuesDeduction).toBeGreaterThan(0);
  });
});

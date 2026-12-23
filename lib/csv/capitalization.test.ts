import { describe, expect, it } from "vitest";
import { analyzeCsv } from "./analyze";
import { buildDefaultAcceptedMap } from "./changes";
import { detectIssues } from "./issues";
import { parseCsv } from "./parseCsv";

/**
 * Regression test for the reported bug: capitalization-only normalization
 * (" cnc machine " -> "CNC Machine") was being classified as a Safe Fix. Case can
 * be intentional (acronyms, brand names, product codes), so any change that alters
 * capitalization must always be Review Required, never auto-applied.
 */
function detect(csvText: string) {
  const parsed = parseCsv(csvText);
  const analysis = analyzeCsv("test.csv", parsed);
  return detectIssues(parsed, analysis);
}

describe("capitalization changes are never a Safe Fix", () => {
  it("keeps pure whitespace trimming as a Safe Fix", () => {
    const csv = ["Equipment Type", " cnc machine ", "cnc machine", "cnc machine"].join("\n");
    const { issues, changes } = detect(csv);

    const whitespaceIssue = issues.find((i) => i.type === "whitespace");
    expect(whitespaceIssue?.category).toBe("safe");

    const whitespaceChange = changes.find((c) => c.type === "whitespace");
    expect(whitespaceChange?.before).toBe(" cnc machine ");
    expect(whitespaceChange?.after).toBe("cnc machine");

    // No capitalization issue here — every value agrees on lowercase.
    expect(issues.find((i) => i.type === "duplicate-value-formatting")).toBeUndefined();
  });

  it("requires review for a pure capitalization difference (the reported bug)", () => {
    const csv = ["Equipment Type", "cnc machine", "CNC Machine", "CNC Machine"].join("\n");
    const { issues, changes } = detect(csv);

    const capsIssue = issues.find((i) => i.type === "duplicate-value-formatting");
    expect(capsIssue).toBeDefined();
    expect(capsIssue?.category).toBe("review");

    const capsChange = changes.find((c) => c.type === "duplicate-value-formatting");
    expect(capsChange).toBeDefined();
    expect(capsChange?.category).toBe("review");
    expect(capsChange?.before).toBe("cnc machine");
    expect(capsChange?.after).toBe("CNC Machine");

    // Never proposed as safe, under any issue type.
    expect(issues.every((i) => !(i.type === "duplicate-value-formatting" && i.category === "safe"))).toBe(
      true
    );

    // Review items are unchecked by default — nothing is auto-applied.
    const defaults = buildDefaultAcceptedMap(changes);
    expect(defaults[capsChange!.id]).toBe(false);
  });

  it("splits a value with both whitespace and capitalization issues into two separate changes, not one bundled safe fix", () => {
    // " cnc machine " has stray whitespace AND the "wrong" case relative to the
    // column's canonical spelling "CNC Machine".
    const csv = ["Equipment Type", " cnc machine ", "CNC Machine", "CNC Machine"].join("\n");
    const { issues, changes } = detect(csv);

    const whitespaceChange = changes.find((c) => c.type === "whitespace");
    const capsChange = changes.find((c) => c.type === "duplicate-value-formatting");

    expect(whitespaceChange?.category).toBe("safe");
    expect(whitespaceChange?.before).toBe(" cnc machine ");
    expect(whitespaceChange?.after).toBe("cnc machine"); // trims only — case untouched

    expect(capsChange?.category).toBe("review");
    expect(capsChange?.before).toBe("cnc machine"); // already-trimmed value, not the raw cell
    expect(capsChange?.after).toBe("CNC Machine");

    // Confirms the two changes address different concerns rather than one change
    // silently doing both a trim and a case rewrite together.
    expect(whitespaceChange?.after).not.toBe(capsChange?.after);

    const issuesForColumn = issues.filter((i) => i.column === "Equipment Type");
    expect(issuesForColumn.map((i) => i.category).sort()).toEqual(["review", "safe"]);
  });

  it("never auto-title-cases an acronym-like value such as NASA", () => {
    // A column that's otherwise consistently Title Case, with one ALL-CAPS acronym.
    const csv = [
      "Agency Name",
      "Acme Partners",
      "Beta Industries",
      "Gamma Holdings",
      "NASA",
    ].join("\n");
    const { issues, changes } = detect(csv);

    const capsIssue = issues.find((i) => i.type === "inconsistent-capitalization");
    expect(capsIssue?.category).toBe("review");

    const nasaChange = changes.find(
      (c) => c.type === "inconsistent-capitalization" && c.before === "NASA"
    );
    expect(nasaChange).toBeDefined();
    expect(nasaChange?.category).toBe("review");

    // The suggestion exists for a human to consider, but is never pre-accepted.
    const defaults = buildDefaultAcceptedMap(changes);
    expect(defaults[nasaChange!.id]).toBe(false);
  });

  it("keeps duplicate row removal, currency formatting, and ambiguous-date behavior correct (Test 1 / Test 2 regression)", () => {
    const csv = [
      "Equipment ID,Equipment Type,Maintenance Cost,Last Maintenance",
      'EQ001,Lathe,"$1,200",03/04/2026', // ambiguous date
      'EQ001,Lathe,"$1,200",03/04/2026', // exact duplicate row
      "EQ002,CNC Machine,950,13/02/2026", // unambiguous date (day=13)
    ].join("\n");

    const { issues, changes } = detect(csv);

    const dupRow = issues.find((i) => i.type === "duplicate-row");
    expect(dupRow?.category).toBe("safe");
    expect(dupRow?.affectedCount).toBe(1);

    const currency = issues.find((i) => i.type === "currency-formatting");
    expect(currency?.category).toBe("safe");
    expect(changes.find((c) => c.type === "currency-formatting")?.after).toBe("1200");

    const safeDate = issues.find((i) => i.type === "inconsistent-date-format");
    expect(safeDate?.category).toBe("safe");
    expect(changes.find((c) => c.type === "inconsistent-date-format")?.after).toBe("2026-02-13");

    const ambiguousDate = issues.find((i) => i.type === "ambiguous-date");
    expect(ambiguousDate?.category).toBe("review");
    expect(ambiguousDate?.affectedCount).toBe(2);
    expect(changes.some((c) => c.type === "ambiguous-date")).toBe(false);
  });
});

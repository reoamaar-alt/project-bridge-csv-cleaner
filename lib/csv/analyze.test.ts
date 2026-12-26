import { describe, expect, it } from "vitest";
import { analyzeCsv } from "./analyze";
import { parseCsv } from "./parseCsv";

function analyze(csvText: string) {
  return analyzeCsv("test.csv", parseCsv(csvText));
}

function columnType(csvText: string, columnName: string) {
  const result = analyze(csvText);
  return result.columns.find((c) => c.name === columnName)?.type;
}

/**
 * Regression test for a labeling bug found during manual stress-testing ("Test 7"):
 * a column of unambiguous day-first dates (e.g. "13/08/2026", where 13 can only be a
 * day) was typed "text" instead of "date" in Column Statistics. Root cause: the old
 * type detector used `Date.parse`, which assumes US month-first order and returns NaN
 * for "13/08/2026" (there's no 13th month). This never affected which fixes were
 * offered (issue detection has always used the ambiguity-aware `checkDate`), but the
 * displayed column type disagreeing with reality is still a real bug.
 */
describe("column type detection uses ambiguity-aware date checking, not Date.parse", () => {
  it("types a column of unambiguous day-first dates as 'date', not 'text'", () => {
    const csv = ["Last Maintenance", "13/08/2026", "20/01/2026", "31/12/2025"].join("\n");
    expect(columnType(csv, "Last Maintenance")).toBe("date");
  });

  it("types a column of genuinely ambiguous dates as 'date' (still recognized, just not normalized)", () => {
    const csv = ["Last Maintenance", "03/04/2026", "04/05/2026", "05/06/2026"].join("\n");
    expect(columnType(csv, "Last Maintenance")).toBe("date");
  });

  it("types a column of ISO dates as 'date'", () => {
    const csv = ["Last Maintenance", "2026-08-01", "2026-09-12"].join("\n");
    expect(columnType(csv, "Last Maintenance")).toBe("date");
  });

  it("types a mixed unambiguous/ambiguous/ISO date column as 'date'", () => {
    const csv = ["Last Maintenance", "13/08/2026", "03/04/2026", "2026-08-01"].join("\n");
    expect(columnType(csv, "Last Maintenance")).toBe("date");
  });

  it("still types genuinely non-date text as 'text', not 'date'", () => {
    const csv = ["Notes", "Handles paper", "Needs review", "Fine"].join("\n");
    expect(columnType(csv, "Notes")).toBe("text");
  });

  it("does not misdetect a 2-digit-year value as a date (documented trade-off)", () => {
    const csv = ["Last Maintenance", "08/15/26", "09/01/26"].join("\n");
    expect(columnType(csv, "Last Maintenance")).toBe("text");
  });
});

describe("other column types are unaffected by the date-detection change", () => {
  it("still detects a numeric column, including currency-formatted values", () => {
    const csv = ["Maintenance Cost", '"$1,200"', "850", '"1,500"'].join("\n");
    expect(columnType(csv, "Maintenance Cost")).toBe("numeric");
  });

  it("still detects a boolean column", () => {
    const csv = ["Operational", "true", "false", "yes", "no"].join("\n");
    expect(columnType(csv, "Operational")).toBe("boolean");
  });

  it("still detects a fully-empty column as 'empty', not 'text'", () => {
    const csv = ["Equipment ID,Notes", "EQ001,", "EQ002,", "EQ003,"].join("\n");
    expect(columnType(csv, "Notes")).toBe("empty");
  });

  it("treats missing-value tokens (N/A, unknown, --) as missing rather than breaking type detection", () => {
    const csv = ["Last Maintenance", "N/A", "13/08/2026", "unknown", "2026-08-01"].join("\n");
    expect(columnType(csv, "Last Maintenance")).toBe("date");
  });
});

/**
 * Regression test for a statistics-corruption bug found during adversarial
 * stress-testing: analyze.ts used to have its own separate, naive number parser that
 * stripped every comma unconditionally, so a column of European-style decimals (e.g.
 * "1,5" meaning 1.5) was typed "numeric" with an average computed from the corrupted
 * value (15 instead of 1.5) — wrong by 10x, shown with full confidence in Column
 * Statistics. It now shares the same comma-grouping validation as the currency-
 * formatting Safe Fix, so an ambiguous column like this is typed "text" instead of
 * silently producing fabricated statistics.
 */
describe("column statistics never silently corrupt European-style decimal values", () => {
  it("types an all-European-decimal column as 'text', not 'numeric', instead of computing a wrong average", () => {
    // Values must be quoted in the CSV text itself — an unquoted "1,5" would be split
    // into two columns by the tokenizer before analysis ever sees it as one value.
    const csv = ['Maintenance Cost', '"1,5"', '"2,3"', '"4,1"'].join("\n");
    const result = analyze(csv);
    const column = result.columns.find((c) => c.name === "Maintenance Cost");
    expect(column?.type).toBe("text");
    expect(column?.numeric).toBeUndefined();
  });

  it("still computes a correct average for a genuinely US-formatted numeric column", () => {
    const csv = ['Maintenance Cost', '"$1,200"', "850", '"1,500"'].join("\n");
    const result = analyze(csv);
    const column = result.columns.find((c) => c.name === "Maintenance Cost");
    expect(column?.type).toBe("numeric");
    expect(column?.numeric?.average).toBe((1200 + 850 + 1500) / 3);
  });
});

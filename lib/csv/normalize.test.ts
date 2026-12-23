import { describe, expect, it } from "vitest";
import { checkDate, parseSafeNumeric, tryNormalizeDate, tryNormalizeNumeric } from "./normalize";

describe("checkDate", () => {
  it("treats an already-ISO date as nothing to do", () => {
    expect(checkDate("2026-08-01")).toEqual({ kind: "none" });
  });

  it("converts an unambiguous MM/DD/YYYY date (day > 12) to ISO", () => {
    // 08/15/2026: 15 can only be a day, so month-first is the only valid reading.
    expect(checkDate("08/15/2026")).toEqual({ kind: "unambiguous", iso: "2026-08-15" });
  });

  it("converts an unambiguous DD/MM/YYYY date (first component > 12) to ISO", () => {
    // 13/08/2026: 13 can only be a day, so day-first is the only valid reading.
    expect(checkDate("13/08/2026")).toEqual({ kind: "unambiguous", iso: "2026-08-13" });
  });

  it("converts an unambiguous YYYY/MM/DD date to ISO", () => {
    expect(checkDate("2026/08/01")).toEqual({ kind: "unambiguous", iso: "2026-08-01" });
  });

  it("flags a genuinely ambiguous slash date instead of guessing", () => {
    const result = checkDate("03/04/2026");
    expect(result.kind).toBe("ambiguous");
    if (result.kind === "ambiguous") {
      expect(result.reading.monthFirstLabel).toBe("March 4");
      expect(result.reading.dayFirstLabel).toBe("April 3");
    }
  });

  it("flags every ambiguous date from the reported bug report (Test 3)", () => {
    for (const raw of ["03/04/2026", "04/05/2026", "05/06/2026"]) {
      expect(checkDate(raw).kind).toBe("ambiguous");
    }
  });

  it("treats a value where both components exceed 12 as not a recognizable date", () => {
    expect(checkDate("13/14/2026")).toEqual({ kind: "none" });
  });

  it("treats blank input as nothing to do", () => {
    expect(checkDate("")).toEqual({ kind: "none" });
    expect(checkDate("   ")).toEqual({ kind: "none" });
  });
});

/**
 * Regression tests for a data-fabrication bug found during adversarial stress-testing:
 * checkDate used to only range-check the numbers (month <= 12, day <= 31) without
 * checking they form a real calendar date, so nonexistent dates like "Feb 30" or a
 * "day 45" were confidently auto-converted to ISO and offered as a Safe Fix. Silently
 * inventing a date that never happened is worse than the original ambiguous-date bug —
 * every one of these must now come back "none" (not a recognized date at all), never
 * "unambiguous" with a fabricated ISO value.
 */
describe("checkDate rejects numbers that don't form a real calendar date", () => {
  it("rejects February 30 in D/M/Y or M/D/Y form (the only grammatically possible reading)", () => {
    expect(checkDate("30/02/2026")).toEqual({ kind: "none" }); // day=30 > 12, so grammatically D/M/Y only
    expect(checkDate("02/30/2026")).toEqual({ kind: "none" }); // day=30 > 12, so grammatically M/D/Y only
  });

  it("rejects a 31st in a 30-day month (April, June, September, November)", () => {
    expect(checkDate("04/31/2026")).toEqual({ kind: "none" });
    expect(checkDate("06/31/2026")).toEqual({ kind: "none" });
    expect(checkDate("09/31/2026")).toEqual({ kind: "none" });
    expect(checkDate("11/31/2026")).toEqual({ kind: "none" });
  });

  it("rejects a day or month number that isn't a real calendar value at all", () => {
    expect(checkDate("45/06/2026")).toEqual({ kind: "none" }); // no 45th day of any month
    expect(checkDate("00/15/2026")).toEqual({ kind: "none" }); // month 0 doesn't exist
    expect(checkDate("13/00/2026")).toEqual({ kind: "none" }); // day 0 doesn't exist
    expect(checkDate("00/00/2026")).toEqual({ kind: "none" }); // both zero
  });

  it("rejects the same invalid dates in YYYY/MM/DD form", () => {
    expect(checkDate("2026/02/30")).toEqual({ kind: "none" });
    expect(checkDate("2026/00/15")).toEqual({ kind: "none" });
    expect(checkDate("2026/06/31")).toEqual({ kind: "none" });
  });

  it("respects real leap-year rules for February 29", () => {
    expect(checkDate("2025/02/29")).toEqual({ kind: "none" }); // 2025 is not a leap year
    expect(checkDate("2025-02-29".replace(/-/g, "/"))).toEqual({ kind: "none" });
    expect(checkDate("2024/02/29")).toEqual({ kind: "unambiguous", iso: "2024-02-29" }); // 2024 is
  });

  it("never produces a MONTH_NAMES-out-of-range label for a zero component in the ambiguous branch", () => {
    // Before the fix, "00/05/2026" fell into the "both <= 12" ambiguous branch and
    // produced "undefined 5" as a label. It must now be rejected outright instead.
    expect(checkDate("00/05/2026")).toEqual({ kind: "none" });
  });
});

/**
 * Regression tests for a data-fabrication bug found during adversarial stress-testing:
 * commas were stripped from a numeric-looking value unconditionally, so a European-
 * style decimal like "1,5" (meaning 1.5) was silently turned into "15" — a 10x
 * magnitude error — and offered as a confident Safe Fix. A comma is now only treated
 * as a thousands separator when every group after the first is exactly 3 digits;
 * anything else is left alone rather than "fixed" into a different number.
 */
describe("parseSafeNumeric / tryNormalizeNumeric never corrupt an ambiguous comma", () => {
  it("refuses to guess at a value that looks like a European decimal", () => {
    expect(parseSafeNumeric("1,5")).toBeNull();
    expect(parseSafeNumeric("12,34")).toBeNull();
    expect(tryNormalizeNumeric("1,5")).toBeNull();
    expect(tryNormalizeNumeric("12,34")).toBeNull();
  });

  it("refuses to guess at a mixed period-thousands/comma-decimal value", () => {
    expect(parseSafeNumeric("1.234,56")).toBeNull();
  });

  it("refuses malformed, non-3-digit comma grouping", () => {
    expect(parseSafeNumeric("1,2,3")).toBeNull();
    expect(parseSafeNumeric("1,23")).toBeNull();
  });

  it("still strips valid US-style thousands grouping", () => {
    expect(parseSafeNumeric("1,234")).toBe(1234);
    expect(parseSafeNumeric("1,234,567")).toBe(1234567);
    expect(tryNormalizeNumeric("$1,200")).toBe("1200");
  });

  it("handles negative currency in both sign/symbol orders", () => {
    expect(parseSafeNumeric("-$1,200")).toBe(-1200);
    expect(parseSafeNumeric("$-1,200")).toBe(-1200);
    expect(tryNormalizeNumeric("-$1,200")).toBe("-1200");
  });

  it("treats accounting-style parentheses as negative", () => {
    expect(parseSafeNumeric("($1,200)")).toBe(-1200);
    expect(parseSafeNumeric("(850)")).toBe(-850);
    expect(tryNormalizeNumeric("($1,200)")).toBe("-1200");
  });

  it("still strips a trailing percent sign", () => {
    expect(parseSafeNumeric("50%")).toBe(50);
    expect(tryNormalizeNumeric("50%")).toBe("50");
  });

  it("returns null (no change) for an already-clean plain number", () => {
    expect(tryNormalizeNumeric("850")).toBeNull();
    expect(parseSafeNumeric("850")).toBe(850);
  });

  it("rejects scientific notation instead of silently accepting it", () => {
    expect(parseSafeNumeric("1e10")).toBeNull();
  });
});

describe("tryNormalizeDate (back-compat wrapper)", () => {
  it("returns the ISO string for unambiguous dates", () => {
    expect(tryNormalizeDate("13/08/2026")).toBe("2026-08-13");
  });

  it("returns null for ambiguous dates instead of guessing", () => {
    expect(tryNormalizeDate("03/04/2026")).toBeNull();
  });

  it("returns null for an already-ISO date (nothing to change)", () => {
    expect(tryNormalizeDate("2026-08-01")).toBeNull();
  });
});

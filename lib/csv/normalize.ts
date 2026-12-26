/**
 * Pure, deterministic value transforms shared by issue detection (to preview the
 * "after" value) and change application (to actually produce it). Every function
 * here either returns a corrected value or `null` meaning "leave it alone" —
 * nothing here guesses at intent beyond what the input unambiguously supports.
 */

export function trimWhitespace(raw: string): string {
  return raw.trim();
}

export function toTitleCase(raw: string): string {
  return raw.toLowerCase().replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());
}

/** Valid US-style thousands grouping: 1-3 leading digits, then groups of exactly 3. */
const VALID_THOUSANDS_GROUPING = /^\d{1,3}(,\d{3})*(\.\d+)?$/;

/**
 * Parses a value that may be wrapped in a currency symbol, a percent sign, or
 * accounting-style negative parentheses (e.g. "-$1,200", "($1,200)", "50%") into a
 * plain number. Shared by `tryNormalizeNumeric` (the currency-formatting Safe Fix)
 * and column-type/statistics detection in analyze.ts, so both places agree on what
 * counts as "safely numeric" instead of drifting apart.
 *
 * Regression note: this used to strip every comma unconditionally, which is safe for
 * "1,234" but silently corrupts a European-style decimal value like "1,5" (meaning
 * 1.5) into "15" — a 10x magnitude error, presented with full confidence as a Safe
 * Fix. It now only strips a comma when every group after the first is exactly 3
 * digits (real US thousands grouping); anything else (a European decimal, or
 * something malformed like "1,2,3") is left untouched — better to not "fix" a value
 * than to fix it into something else with false confidence.
 */
export function parseSafeNumeric(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;

  // Accounting-style negative: "(1,200)" or "($1,200)" means -1200.
  const accountingMatch = trimmed.match(/^\(([^()]*)\)$/);
  const isAccountingNegative = accountingMatch !== null;
  const body = isAccountingNegative ? accountingMatch[1] : trimmed;

  // A +/- sign and a currency symbol can appear in either order ("-$1,200" or "$-1,200").
  const signAndSymbol = body.match(/^([+-]?)\$?([+-]?)(.*)$/);
  if (!signAndSymbol) return null;
  const [, signBefore, signAfter, rest] = signAndSymbol;
  if ((signBefore && signAfter) || (isAccountingNegative && (signBefore || signAfter))) return null;
  if (body.includes("$") && rest.endsWith("%")) return null;
  const isNegativeSign = signBefore === "-" || signAfter === "-";

  let numericPart = rest.replace(/%$/, "");
  if (numericPart.includes(",")) {
    if (!VALID_THOUSANDS_GROUPING.test(numericPart)) return null;
    numericPart = numericPart.replace(/,/g, "");
  }
  if (numericPart === "" || !/^\d+(\.\d+)?$/.test(numericPart)) return null;

  const num = Number(numericPart);
  if (!Number.isFinite(num) || (Number.isInteger(num) && !Number.isSafeInteger(num))) return null;
  // Never turn a precise decimal into a different value through binary floating
  // point conversion. Compare canonical decimal spellings (ignoring cosmetic
  // leading/trailing zeros); refuse scientific notation rather than rewrite it.
  const [integer, fraction = ""] = numericPart.split(".");
  const canonicalInteger = integer.replace(/^0+(?=\d)/, "");
  const canonicalFraction = fraction.replace(/0+$/, "");
  const canonical = canonicalFraction ? `${canonicalInteger}.${canonicalFraction}` : canonicalInteger;
  if (String(num) !== canonical) return null;

  return isAccountingNegative || isNegativeSign ? -num : num;
}

/**
 * Strips currency/percent symbols and thousands separators from an otherwise-numeric
 * string. Returns null if the value isn't safely numeric (see `parseSafeNumeric`), or
 * if it was already in plain numeric form (nothing to fix).
 */
export function tryNormalizeNumeric(raw: string): string | null {
  const num = parseSafeNumeric(raw);
  if (num === null) return null;

  const normalized = String(num);
  return normalized === raw ? null : normalized;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Human-readable reading of a value under one day/month interpretation, e.g. "March 4". */
export interface AmbiguousDateReading {
  monthFirstLabel: string;
  dayFirstLabel: string;
}

export type DateCheckResult =
  | { kind: "none" }
  | { kind: "unambiguous"; iso: string }
  | { kind: "ambiguous"; reading: AmbiguousDateReading };

/**
 * True only if (year, month, day) is a real day on the real calendar — rejects
 * Feb 30, a 31st in a 30-day month, Feb 29 outside a leap year, a zero or
 * out-of-range month/day, etc. `month` is 1-indexed (1 = January).
 *
 * Works by asking JS's Date to build the date and then checking it didn't have to
 * roll over into a different day/month/year to do it — the normal Date constructor
 * "corrects" invalid input instead of rejecting it (e.g. `new Date(2026, 1, 30)` — Feb
 * 30 — silently becomes March 2), which is exactly the silent-guessing behavior this
 * app exists to avoid, so the correction has to be caught rather than trusted.
 */
export function isRealCalendarDate(year: number, month: number, day: number): boolean {
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

/**
 * Checks a date value against three outcomes:
 *  - "none": not a recognized date pattern, already canonical ISO, or the numbers
 *    don't form a real calendar date under any reading (see `isRealCalendarDate`).
 *  - "unambiguous": one of the two numeric components is greater than 12, so it can
 *    only be a day, AND that reading is a real calendar date — safe to convert to
 *    ISO automatically.
 *  - "ambiguous": both components are 1-12, so "03/04/2024" could equally be March 4
 *    or April 3 — every month has at least 28 days, so both readings are always real
 *    dates here. Project Bridge never guesses a locale convention in this case — the
 *    caller is expected to surface this for human review rather than transform it.
 *
 * Regression note: this used to only range-check the numbers (month <= 12, day <= 31)
 * without checking they form a real date, so "02/30/2026" (Feb 30), "06/31/2026"
 * (June has 30 days), "2025/02/29" (2025 isn't a leap year), and even "45/06/2026"
 * (day 45) were all confidently auto-converted to a fabricated ISO date and offered
 * as a "Safe Fix" — silently inventing a date that never happened is a worse failure
 * than the ambiguous-date bug this function was originally written to fix.
 */
export function checkDate(raw: string): DateCheckResult {
  const value = raw.trim();
  if (value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value)) return { kind: "none" };

  const yearFirst = value.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (yearFirst) {
    const [, y, m, d] = yearFirst;
    if (isRealCalendarDate(Number(y), Number(m), Number(d))) {
      return { kind: "unambiguous", iso: `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}` };
    }
    return { kind: "none" };
  }

  const dayMonthOrMonthDay = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dayMonthOrMonthDay) {
    const [, a, b, y] = dayMonthOrMonthDay;
    const first = Number(a);
    const second = Number(b);
    const year = Number(y);

    if (first > 12 && second <= 12) {
      // Grammatically only valid as D/M/Y — but that reading still has to be a real
      // calendar date (rejects e.g. "45/06/2026" and "31/04/2026").
      return isRealCalendarDate(year, second, first)
        ? { kind: "unambiguous", iso: `${y}-${b.padStart(2, "0")}-${a.padStart(2, "0")}` }
        : { kind: "none" };
    }
    if (second > 12 && first <= 12) {
      // Grammatically only valid as M/D/Y — same calendar check, reading reversed.
      return isRealCalendarDate(year, first, second)
        ? { kind: "unambiguous", iso: `${y}-${a.padStart(2, "0")}-${b.padStart(2, "0")}` }
        : { kind: "none" };
    }
    if (first >= 1 && first <= 12 && second >= 1 && second <= 12) {
      // Both components 1-12: every month has at least 28 days, so both readings are
      // guaranteed real dates — genuinely ambiguous, not just unrecognized.
      return {
        kind: "ambiguous",
        reading: {
          monthFirstLabel: `${MONTH_NAMES[first - 1]} ${second}`,
          dayFirstLabel: `${MONTH_NAMES[second - 1]} ${first}`,
        },
      };
    }
    // A zero component, both >12, or otherwise not a real date under any reading.
    return { kind: "none" };
  }

  return { kind: "none" };
}

/**
 * Normalizes a date to ISO (YYYY-MM-DD) only when the day/month order is unambiguous.
 * Returns null for anything else, including ambiguous dates — see `checkDate` for the
 * full picture (this is a convenience wrapper kept for existing callers).
 */
export function tryNormalizeDate(raw: string): string | null {
  const result = checkDate(raw);
  return result.kind === "unambiguous" ? result.iso : null;
}

/** Case/whitespace-insensitive key used to group values that are "the same" once normalized. */
export function normalizationKey(raw: string): string {
  return raw.trim().toLowerCase();
}


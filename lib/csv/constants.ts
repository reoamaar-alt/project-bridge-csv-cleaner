// Tunable limits so "very large files" degrade gracefully instead of freezing the tab.
export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_ANALYZED_ROWS = 50_000;
export const PREVIEW_ROW_COUNT = 10;

// Values treated as "missing" beyond a plain empty string.
export const MISSING_VALUE_TOKENS = new Set([
  "",
  "na",
  "n/a",
  "null",
  "none",
  "nil",
  "-",
  "--",
  "unknown",
]);

export function isMissingValue(raw: string): boolean {
  return MISSING_VALUE_TOKENS.has(raw.trim().toLowerCase());
}

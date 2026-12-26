import { MAX_FILE_SIZE_BYTES } from "./constants";
import { CsvError } from "./errors";
import { tokenizeCsv } from "./tokenize";
import type { ParsedCsv } from "./types";

/** Throws a friendly CsvError if the File is unusable before we ever read it. */
export function validateFile(file: File): void {
  if (file.size === 0) {
    throw new CsvError("This file is empty. Please choose a CSV with data in it.");
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    const maxMb = Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024));
    throw new CsvError(
      `This file is too large (max ${maxMb} MB). Try exporting a smaller date range or removing unused columns.`
    );
  }

  const name = file.name.toLowerCase();
  const looksLikeCsv =
    name.endsWith(".csv") || file.type === "text/csv" || file.type === "application/vnd.ms-excel";
  if (!looksLikeCsv) {
    throw new CsvError("Please upload a .csv file.");
  }
}

/** Turns raw header text into unique, non-empty column names. */
function normalizeHeaders(rawHeaders: string[]): string[] {
  const reserved = new Set(rawHeaders.map((raw) => raw.trim()).filter(Boolean));
  const used = new Set<string>();
  const nextSuffix = new Map<string, number>();

  return rawHeaders.map((raw, index) => {
    const trimmed = raw.trim();
    const base = trimmed === "" ? `Column ${index + 1}` : trimmed;
    // Keep actual names intact, even when an earlier generated suffix or blank
    // column would otherwise collide with them.
    let name = base;
    if (used.has(name) || (!trimmed && reserved.has(name))) {
      let suffix = nextSuffix.get(base) ?? 2;
      do {
        name = `${base} (${suffix++})`;
      } while (used.has(name) || reserved.has(name));
      nextSuffix.set(base, suffix);
    }
    used.add(name);
    return name;
  });
}

export function parseCsv(text: string): ParsedCsv {
  const table = tokenizeCsv(text);

  if (table.length === 0) {
    throw new CsvError("This file is empty. Please choose a CSV with data in it.");
  }

  const rawHeaders = table[0];
  const headers = normalizeHeaders(rawHeaders);
  const columnCount = headers.length;
  const rawRows = table.slice(1);

  if (rawRows.length === 0) {
    throw new CsvError("This CSV only has a header row — there's no data to analyze.");
  }

  let malformedRowCount = 0;
  const rows = rawRows.map((row) => {
    if (row.length === columnCount) return row;

    // A row that's the wrong width purely because it's blank — e.g. an interior
    // blank line used as visual spacing, which the tokenizer preserves as a
    // single-field row instead of silently dropping — isn't malformed data, just
    // a different literal shape than a data row. Padding/truncating it to line
    // up with the header is still correct, but counting it toward
    // `malformedRowCount` would misleadingly tell the user their data is
    // corrupted when it's actually just an intentional blank row.
    const isBlank = row.every((cell) => cell.trim() === "");
    if (!isBlank) malformedRowCount++;

    if (row.length < columnCount) {
      return [...row, ...Array(columnCount - row.length).fill("")];
    }
    return row.slice(0, columnCount);
  });

  return { headers, rawHeaders, rows, malformedRowCount };
}


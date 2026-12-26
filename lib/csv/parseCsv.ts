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
  const rows = rawRows.map((row, index) => {
    if (row.length === columnCount) return row;

    // Reject surplus fields instead of guessing which data to discard. The
    // record number includes the header and counts multiline quoted fields once.
    if (row.length > columnCount) {
      throw new CsvError(
        `CSV record ${index + 2} has ${row.length} fields, but the header has ${columnCount}. Check the extra columns before importing.`
      );
    }

    // Short rows can be padded without losing any input fields. Intentional
    // blank spacer rows are not included in the malformed-row count.
    const isBlank = row.every((cell) => cell.trim() === "");
    if (!isBlank) malformedRowCount++;
    return [...row, ...Array(columnCount - row.length).fill("")];
  });

  return { headers, rawHeaders, rows, malformedRowCount };
}


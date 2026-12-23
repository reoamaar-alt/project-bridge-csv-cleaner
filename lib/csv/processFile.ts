import { CsvError } from "./errors";
import { parseCsv, validateFile } from "./parseCsv";
import type { ParsedCsv } from "./types";

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new CsvError("We couldn't read this file. Please try again."));
    reader.readAsText(file);
  });
}

export interface LoadedCsv {
  fileName: string;
  parsed: ParsedCsv;
}

/**
 * Client-side pipeline: validate -> read -> parse. Analysis, issue detection, and
 * scoring are derived from the returned ParsedCsv by the caller. Nothing leaves the browser.
 */
export async function processFile(file: File): Promise<LoadedCsv> {
  validateFile(file);

  let text: string;
  try {
    text = await readFileAsText(file);
  } catch (err) {
    if (err instanceof CsvError) throw err;
    throw new CsvError("We couldn't read this file. Please try again.");
  }

  return { fileName: file.name, parsed: parseCsv(text) };
}

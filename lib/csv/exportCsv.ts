import type { ParsedCsv } from "./types";

function escapeField(field: string): string {
  if (/[",\r\n]/.test(field)) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

export function toCsvText(dataset: ParsedCsv): string {
  const lines = [dataset.headers, ...dataset.rows].map((row) => row.length === 1 && row[0] === "" ? '""' : row.map(escapeField).join(","));
  return lines.join("\r\n");
}

function deriveCleanFileName(originalFileName: string): string {
  const withoutExt = originalFileName.replace(/\.csv$/i, "");
  return `${withoutExt || "data"}-cleaned.csv`;
}

/** Triggers a browser download of the dataset as a CSV file. Never leaves the browser. */
export function downloadCleanedCsv(originalFileName: string, dataset: ParsedCsv): void {
  const csvText = toCsvText(dataset);
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = deriveCleanFileName(originalFileName);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}


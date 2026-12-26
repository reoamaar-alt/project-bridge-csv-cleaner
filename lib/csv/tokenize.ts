import { CsvError } from "./errors";

/**
 * RFC4180-style tokenizer: handles quoted fields, commas/newlines inside
 * quotes, escaped quotes, and LF/CRLF/CR line endings. Rejects invalid quoting
 * rather than silently losing field boundaries or characters.
 */
export function tokenizeCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let closedQuote = false;
  let rowQuoted = false;
  let lastBareBlank = false;

  const finishField = () => {
    row.push(field);
    field = "";
    closedQuote = false;
  };
  const finishRow = () => {
    finishField();
    lastBareBlank = !rowQuoted && row.length === 1 && row[0] === "";
    rows.push(row);
    row = [];
    rowQuoted = false;
  };
  const invalidQuote = () =>
    new CsvError(`Invalid CSV quote in record ${rows.length + 1}. Check the file's quotation marks and try again.`);

  // Skip an optional UTF-8 BOM before the first field.
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  while (i < text.length) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        closedQuote = true;
      } else {
        field += char;
      }
      i++;
      continue;
    }
    if (char === ",") {
      finishField();
    } else if (char === "\r" || char === "\n") {
      finishRow();
      if (char === "\r" && text[i + 1] === "\n") i++;
    } else if (char === '"') {
      if (field.length > 0 || closedQuote) throw invalidQuote();
      inQuotes = true;
      rowQuoted = true;
    } else {
      if (closedQuote) throw invalidQuote();
      field += char;
    }
    i++;
  }

  if (inQuotes) throw invalidQuote();
  if (field.length > 0 || row.length > 0 || closedQuote) finishRow();

  // Remove one unquoted trailing blank line (a formatting artifact), but keep
  // interior blanks, whitespace-only values and intentional quoted empty records.
  if (lastBareBlank) rows.pop();
  return rows;
}

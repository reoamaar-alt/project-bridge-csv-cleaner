/**
 * Minimal RFC4180-style CSV tokenizer: handles quoted fields, commas/newlines
 * inside quotes, escaped quotes (""), and both \n and \r\n line endings.
 * Written by hand instead of pulling in a dependency for something this small.
 */
export function tokenizeCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const len = text.length;
  let i = 0;

  while (i < len) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += char;
      i++;
      continue;
    }

    if (char === '"') {
      inQuotes = true;
      i++;
      continue;
    }

    if (char === ",") {
      row.push(field);
      field = "";
      i++;
      continue;
    }

    if (char === "\r") {
      i++;
      continue;
    }

    if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
      continue;
    }

    field += char;
    i++;
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  // Drop a single stray trailing blank line (e.g. an extra newline at EOF) — but
  // preserve genuinely blank INTERIOR rows. A blank line in the middle of a real
  // file is frequently intentional visual spacing between sections of a report
  // (see the "empty row" bug report), and silently discarding it here destroys
  // that structure before analysis, issue detection, or the user ever gets a
  // chance to see it — there's no "Safe Fix" checkbox to uncheck for something
  // that never survives parsing in the first place. A trailing blank line, by
  // contrast, has no content on either side to space apart, so it's safe to
  // treat as a file-format artifact rather than a deliberate row.
  const isBlankLine = (r: string[]) => r.length === 1 && r[0].trim() === "";
  if (rows.length > 0 && isBlankLine(rows[rows.length - 1])) {
    rows.pop();
  }
  return rows;
}

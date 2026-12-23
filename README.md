# Project Bridge

A browser-based CSV cleaning tool. Load a messy spreadsheet export, see what is wrong with it, approve or reject
each proposed fix, and download a cleaned copy. Files are processed in the browser and are never uploaded.

![Quality score, summary and detected issues for a fictional file](docs/screenshots/01-analysis.png)

## What it does

1. **Load** a `.csv` file (up to 10 MB), or the built-in fictional sample.
2. **Analyze** column types, missing values, duplicates, and numeric summaries.
3. **Detect issues**, each labelled *Safe Fix* or *Review Required*.
4. **Review changes** one by one or by group. Safe fixes start selected; anything needing judgment starts unselected.
5. **Apply and export.** The analysis reruns on the cleaned data, and changes can be reset to the original.

![Reviewing individual before/after changes](docs/screenshots/02-review-changes.png)

| Issue | Handling |
| --- | --- |
| Exact duplicate rows, extra whitespace, currency symbols, unambiguous non-ISO dates | Safe fix, preselected |
| Ambiguous dates such as `03/04/2026` | Flagged, never guessed |
| Repeated IDs with different data | Flagged, never merged |
| Numbers stored as text, inconsistent capitalization | Review required |
| Empty cells | Reported, never filled in |

It also shows a 0–100 quality score. This is a heuristic defined for this project
([`qualityScore.ts`](lib/csv/qualityScore.ts)), not an industry standard. The "Automated Data Insights" are plain
rules, not AI output.

## Tech

Next.js 16, React 19, TypeScript, Tailwind CSS 4, and Vitest. The CSV parser and cleaning logic are in
[`lib/csv`](lib/csv) and use no CSV library.

## Setup

Requires Node.js 20.9 or later. No environment variables, accounts, or database.

```bash
npm ci
npm run dev      # http://localhost:3000
```

`npm run build` downloads the Geist font from Google Fonts, so it needs internet access.
[`test-fixtures/`](test-fixtures) has small fictional files for trying edge cases by hand.

## Verified results

Run on this copy of the code on 2026-12-22 (Windows 11, Node 24):

| Check | Result |
| --- | --- |
| `npm test` | 105 of 105 tests passed (7 files) |
| `npm run lint` | No errors |
| `npx tsc --noEmit` (after a build, which generates types) | No errors |
| `npm run build` | Succeeded |

The tests cover parsing, analysis, issue detection, and normalization. There are no automated UI tests.

## Limitations

- Comma-separated files with a header row only. No Excel files or other delimiters.
- Only the first 50,000 rows are analyzed.
- Dates are recognized in a limited set of numeric formats, and numbers assume US-style grouping (`1,200.50`).
- Rows with the wrong number of columns are padded or cut to match the header, so extra values are dropped. The app reports how many rows were affected.
- Exported cells are not protected against spreadsheet formula injection (values beginning with `=`, `+`, `-`, or `@`). Take care when opening a cleaned file from an untrusted source in Excel.
- This is a prototype. It has not been used in production.

## How this was built

This project was built with substantial help from AI coding assistants, which generated much of the code. I set the
goals and directed the work. It should not be read as a sample of code I wrote entirely by hand.

All sample and test data is fictional.

## License

[MIT](LICENSE)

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
| Numbers stored as text, percentages, inconsistent capitalization | Review required |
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

Full-checkout validation on 2026-12-25 at PR commit `029bc06` (Linux, Node 24.24.0, locked dependencies):

| Check | Result |
| --- | --- |
| `npm test` | 124 of 124 tests passed (9 files) |
| `npm run lint` | No errors |
| `npx tsc --noEmit` (after a build, which generates types) | No errors |
| `npm run build` | Succeeded |

The tests cover parsing, analysis, issue detection, normalization, round-trip preservation and accepted changes. There are no automated UI tests. The subsequent record-preservation patch has targeted runtime verification; the full suite, typecheck and production build must be repeated for that patch.

See the [code walkthrough](docs/LEARN_THE_CODE.md) for learning exercises and [CSV reliability experiments](docs/CSV_RELIABILITY.md) for before/after test and performance measurements. Reproduce the change-application benchmark (Node 24+) with `node scripts/benchmark-accepted-changes.mjs`.

## Limitations

- Comma-separated files with a header row only. No Excel files or other delimiters.
- Only the first 50,000 rows are analyzed.
- Dates are recognized in a limited set of numeric formats; numeric normalization refuses lossy conversions and assumes US-style grouping (`1,200.50`).
- Short rows are padded with empty fields (nonblank short rows are counted); rows with surplus fields are rejected with a record number instead of silently discarding data. One unquoted empty trailing line is treated as a formatting artifact.
- Exported cells are not protected against spreadsheet formula injection (values beginning with `=`, `+`, `-`, or `@`). Take care when opening a cleaned file from an untrusted source in Excel.
- This is a prototype. It has not been used in production.

## How this was built

This project was built with substantial help from AI coding assistants, which generated much of the code. I set the
goals and directed the work. It should not be read as a sample of code I wrote entirely by hand.

All sample and test data is fictional.

## License

[MIT](LICENSE)

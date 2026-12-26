# CSV reliability and change-application performance (December 25, 2026)

## Changes

- Header repair reserves explicit names before generating suffixes or positional names, ensuring unique normalized names even when a file already contains generated-looking names.
- The tokenizer accepts LF, CRLF and CR record endings, skips an optional BOM, preserves explicitly quoted empty records, and rejects invalid quotes with a record number. This is intentional fail-closed behavior instead of silently altering malformed CSV.
- Export explicitly quotes an empty single-column cell so final empty records survive round trips.
- Applying accepted changes now indexes cell edits by row in one pass; processing is O(rows + edits) rather than O(rows × edits). Row removal and ordered last-write-wins behavior remain unchanged.

## Reproduce

```sh
npm test -- lib/csv
node scripts/benchmark-accepted-changes.mjs
```

The benchmark requires Node 24 (native TypeScript loading). It creates 20,000 rows, each with a cell edit, verifies the entire output and original after every run, discards one warm-up, and reports the median of five runs. To reproduce the baseline, run the same benchmark script against the main-branch version of lib/csv/changes.ts.

| Measure | Before | After |
|---|---:|---:|
| CSV tests passing (including new tests) | 106/113 | 113/113 |
| Median apply time (20,000 accepted cell edits) | 650.20 ms | 5.73 ms |

Measured on one execution environment with Node 24.24.0. Vitest 4.1.11 confirmed the same before/after test counts; the scoped strict TypeScript check passed. An independent repeat using the checked-in benchmark script measured 694.44 ms before and 5.13 ms after. Approximately 113x faster in the first measurement on this synthetic workload; timings vary by hardware and workload. The benchmark measures the pure change-application function, not upload, analysis, rendering or end-to-end browser latency. The existing behavior of padding/truncating ragged rows (with a malformed-row count) was not changed.

## Follow-up: preserving data during safe fixes

Added 11 adversarial checks; all failed against the preceding PR commit and all now pass. Full CSV unit suite: 113/124 before, 124/124 after, using Vitest 4.1.11. Scoped strict TypeScript check passed.

- Exact duplicate-row detection now uses JSON array serialization in both analysis and issue detection, preserving case and whitespace and preventing delimiter collisions. The test contains four distinct rows (including a case-distinct identifier and two rows with embedded control characters) plus one exact repeat; exactly one row is removed.
- Numeric conversion rejects contradictory signs, mixed currency/percent decoration, integers beyond JavaScript's safe integer range, and decimals whose canonical spelling would round/change in Number conversion. Scientific-notation outputs are conservatively left unchanged as well. This is not an arbitrary-precision statistics engine.
- Percentages are offered only as review-required numeric edits because changing units or scales may require interpretation.

The new tests are synthetic regression fixtures. They demonstrate prevention of specific unsafe automated changes, not universal data-cleaning accuracy.

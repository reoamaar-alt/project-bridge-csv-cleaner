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

## Full-checkout verification

All 64 tracked files at the follow-up commit were retrieved and checked against GitHub blob hashes. Installed exact locked dependencies using `npm ci`. On Linux, Node 24.24.0, Vitest 4.1.12:

- `npm test`: 124/124 passed (9 files).
- `npm run build`: success (Next.js 16.4.6 production build).
- `npx tsc --noEmit` after build and `npm run lint`: exit 0.

These are local checks, not a deployed browser test.

A further repeat of the 20,000-edit benchmark measured 634.67 ms baseline versus 7.33 ms after (about 86.5x), with all assertions passing. Timings vary with system load; a separate after-only run while other tests were active measured 20.50 ms. Do not present a single timing as a production guarantee.

## Follow-up: record width and trailing whitespace

The prior parser silently truncated surplus fields, including nonempty values, and treated a final whitespace-only single-field record as an empty line. The revised parser rejects surplus fields with a logical record number (header is record 1), preserves literal trailing whitespace and retains short-row padding. Even a surplus empty field is rejected: the intended record width is ambiguous. One genuinely empty unquoted trailing line remains a documented formatting convention.

Reproduce the new cases against the previous PR head (`029bc06`) and this patch:

```sh
npm test -- lib/csv/record-preservation.test.ts lib/csv/edgeCases.test.ts
npm test
npx tsc --noEmit
npm run lint
npm run build
```

The new round-trip fixture generates 300 datasets with a fixed seed across 1, 2 and 5 columns, eight rows per dataset, including escapes, Unicode, embedded line endings, significant whitespace, empty cells and formula-looking strings. It asserts exact row and header values (not byte-identical CSV source). The existing ragged-row tests now require rejection rather than data loss.

The normal environment could not start for this follow-up. A limited V8 runtime check executed the fetched parser, tokenizer, export and supporting functions with only TypeScript annotations/imports stripped, and the four new tests plus five tests from the updated edge-case suite using direct assertions. At the previous head, 3/9 passed; with the patch, 9/9 passed, including all 300 round-trip scenarios. This is not a Vitest, TypeScript, lint or build result. Repeat full-checkout verification before release. Prior performance measurements above remain scoped to change application and were not rerun in this follow-up.

## Full verification and scaling (December 25, 2026)

The full executor was restored and the previous patch (`aabd7b6`) produced 127/128 passing tests. The remaining test used unquoted thousands separators in a one-column CSV; the parser correctly rejected those surplus fields. The fixture now quotes the currency and grouped numeral rather than relying on accidental truncation. Two additional tests verify the exact bundled 30-record sample round-trips and the malformed-row fixture is rejected.

- Node 24.24.0, Vitest 4.1.12: `npm test` 130/130 passed (10 files).
- `npm run lint`, `npm run build` and `npx tsc --noEmit` after build all exit 0.
- No browser interaction, production deployment or real customer data was involved.

### Scaling experiment

The benchmark script now accepts an optional path to a baseline module. Reproduce against unchanged main at `d9dee1a1192275919984a82ed897b937d2350448`:

```sh
git show d9dee1a1192275919984a82ed897b937d2350448:lib/csv/changes.ts > /tmp/bridge-baseline-changes.ts
node scripts/benchmark-accepted-changes.mjs /tmp/bridge-baseline-changes.ts
node scripts/benchmark-accepted-changes.mjs
```

Each workload has two columns and one accepted cell edit per row. Two warm-up runs are discarded; the median of five timed runs is reported, with all five raw times printed. Every run asserts exact output rows and unchanged inputs outside the timer. The baseline source was fetched from the exact main commit and its Git blob hash verified; the indexed function is unchanged from the prior PR. On the same Linux executor, Node 24.24.0, sequential runs:

| Rows / edits | Main median (ms) | Indexed median (ms) | Speedup |
|---:|---:|---:|---:|
| 1,000 | 7.28 | 0.21 | 35.3× |
| 5,000 | 37.22 | 0.70 | 52.9× |
| 20,000 | 604.18 | 10.80 | 55.9× |

These are one observed set of timings, not guaranteed latency. Short measurements have higher relative noise; GC, JIT, hardware and workload alter timings. For fixed-width rows, indexing avoids a repeated row-by-edit scan; copying and filtering rows still costs time and the index consumes extra memory. The experiment measures accepted-change application only, not parsing, issue detection, UI or end-to-end performance. The raw sample data are generated in the script and require no external files.

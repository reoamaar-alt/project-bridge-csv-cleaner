# Learn Bridge's CSV pipeline

Begin with `lib/csv/types.ts` (data structures analogous to C++ structs), then follow `parseCsv.ts` / `tokenize.ts` → `analyze.ts` → `issues.ts` → `changes.ts` → `exportCsv.ts`. The UI in `components/Dashboard.tsx` orchestrates this pipeline in the browser.

## Practice
1. Hand-tokenize `id,note\n1,"a,b"\n2,"a""b"`. Explain the in-quotes flag and what doubled quotes mean. Sketch a C++ loop over a string.
2. Compare the values `SKU-ABC` and `SKU-abc`. Why isn't case-insensitive duplicate removal safe without knowing the identifier's semantics? Explain how serializing the array avoids delimiter collisions.
3. Try the numeric normalization examples `$1,200`, `1,5`, and `$9007199254740993`. Predict which are safe, then locate the tests and inspect the precision check.
4. Before indexing, applying 20,000 edits to 20,000 rows scans up to 400 million row/edit pairs (quadratic). Draw a table of edits keyed by row index. In `changes.ts`, find where the map is created and why this reduces the work to one pass over edits and one over rows. In C++, sketch the same approach using an unordered_map<int, vector<Edit>>.
5. Try `id,note\n1,ok,extra` (write an actual newline). Why should a parser reject this rather than drop the last value? Compare with a short row and explain the tradeoff.
6. Run `npm test` and `node scripts/benchmark-accepted-changes.mjs` with Node 24. Add a new synthetic CSV test; explain what it proves and what it doesn't.

## Teach-back
Demonstrate an input, previewed fixes, approved changes and output. Explain the distinction between a safe proposed transform and a human decision, how the parser preserves quoting, why the benchmark is synthetic, and one known limitation (ragged rows, uncertain formats or formula injection).

This was an AI-assisted implementation. The student should complete the exercises and independently explain or modify the code before claiming specific personal technical skills.

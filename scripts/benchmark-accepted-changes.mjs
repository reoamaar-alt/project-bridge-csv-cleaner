import { performance } from "node:perf_hooks";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Optional path to a baseline changes.ts in a clean checkout.
const moduleUrl = process.argv[2]
  ? pathToFileURL(resolve(process.argv[2]))
  : new URL("../lib/csv/changes.ts", import.meta.url);
const { applyAcceptedChanges } = await import(moduleUrl.href);
for (const count of [1_000, 5_000, 20_000]) {
  const rows = Array.from({ length: count }, (_, i) => [String(i), " old "]);
  const dataset = { headers: ["id", "value"], rawHeaders: ["id", "value"], rows, malformedRowCount: 0 };
  const changes = rows.map((row, i) => ({ id: String(i), issueId: "trim", type: "whitespace", category: "safe", rowIndex: i, columnIndex: 1, columnName: "value", before: row[1], after: "old" }));
  const timings = [];
  for (let i = 0; i < 7; i++) {
    const start = performance.now();
    const result = applyAcceptedChanges(dataset, changes);
    const elapsed = performance.now() - start;
    if (result.rows.length !== rows.length ||
        !result.rows.every((row, idx) => row[0] === String(idx) && row[1] === "old") ||
        !dataset.rows.every((row, idx) => row[0] === String(idx) && row[1] === " old ")) {
      throw Error("Incorrect result or mutated input");
    }
    if (i >= 2) timings.push(elapsed);
  }
  timings.sort((a,b) => a-b);
  console.log(JSON.stringify({ rows: count, changes: changes.length, ms: timings, medianMs: timings[2] }));
}

import { performance } from "node:perf_hooks";
const { applyAcceptedChanges } = await import("../lib/csv/changes.ts");
const rows = Array.from({length: 20000}, (_, i) => [String(i), " old "]);
const dataset = { headers: ["id", "value"], rawHeaders: ["id", "value"], rows, malformedRowCount: 0 };
const changes = rows.map((row, i) => ({ id: String(i), issueId: "trim", type: "whitespace", category: "safe", rowIndex: i, columnIndex: 1, columnName: "value", before: row[1], after: "old" }));
const timings = [];
for(let i=0;i<6;i++) {
  const start = performance.now();
  const result = applyAcceptedChanges(dataset, changes);
  const elapsed = performance.now() - start;
  if(result.rows.length !== rows.length || !result.rows.every((row, idx) => row[0] === String(idx) && row[1] === "old") || !dataset.rows.every(row => row[1] === " old ")) throw Error("bad output");
  if(i>0) timings.push(elapsed);
}
timings.sort((a,b)=>a-b);
console.log(JSON.stringify({rows:rows.length,changes:changes.length,ms:timings,medianMs:timings[2]}));

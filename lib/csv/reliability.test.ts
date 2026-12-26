import { describe, expect, it } from "vitest";
import { parseCsv } from "./parseCsv";
import { tokenizeCsv } from "./tokenize";
import { toCsvText } from "./exportCsv";
import { applyAcceptedChanges } from "./changes";
import type { ParsedCsv, ProposedChange } from "./types";

describe("CSV reliability regressions", () => {
  it("reserves real column names before resolving duplicate headers", () => {
    expect(parseCsv("Status,Status,Status (2),,Column 4\na,b,c,d,e").headers)
      .toEqual(["Status", "Status (3)", "Status (2)", "Column 4 (2)", "Column 4"]);
  });
  it("handles CR-only and mixed line endings without merging rows", () => {
    expect(tokenizeCsv("a,b\r1,2\r\n3,4\n5,6")).toEqual([["a","b"],["1","2"],["3","4"],["5","6"]]);
  });
  it("preserves a quoted empty final record", () => {
    expect(tokenizeCsv('a\n""')).toEqual([["a"],[""]]);
    expect(tokenizeCsv('a\n""\n')).toEqual([["a"],[""]]);
  });
  it.each(['a,b\n1,"unterminated', 'a,b\n1,un"quoted', 'a,b\n1,"quoted"junk'])("rejects malformed quotes rather than silently altering data: %s", csv => {
    expect(() => parseCsv(csv)).toThrow(/quote/i);
  });
  it("round-trips quoted delimiters, Unicode and final single-column empty records", () => {
    const dataset: ParsedCsv = { headers: ["Notes"], rawHeaders: ["Notes"], rows: [["a,b"], ['a"b'], ["one\r\ntwo"], ["é"], [""]], malformedRowCount: 0 };
    expect(parseCsv(toCsvText(dataset)).rows).toEqual(dataset.rows);
  });
  it("applies 20,000 cell changes without mutating the source, preserving order and removals", () => {
    const rows = Array.from({length: 20_000}, (_, i) => [String(i), " old "]);
    const dataset: ParsedCsv = { headers: ["id", "value"], rawHeaders: ["id", "value"], rows, malformedRowCount: 0 };
    const changes: ProposedChange[] = rows.map((row, i) => ({ id: String(i), issueId: "trim", type: "whitespace", category: "safe", rowIndex: i, columnIndex: 1, columnName: "value", before: row[1], after: "old" }));
    changes.push({ ...changes[0], id: "later", after: "new" }, { ...changes[1], id: "remove", columnIndex: -1, after: "" });
    const result = applyAcceptedChanges(dataset, changes);
    expect(result.rows).toHaveLength(19_999);
    expect(result.rows[0]).toEqual(["0", "new"]);
    expect(result.rows[1]).toEqual(["2", "old"]);
    expect(result.rows.at(-1)).toEqual(["19999", "old"]);
    expect(dataset.rows.every(row => row[1] === " old ")).toBe(true);
  });
});

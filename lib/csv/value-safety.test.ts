import { describe, expect, it } from "vitest";
import { parseCsv } from "./parseCsv";
import { analyzeCsv } from "./analyze";
import { detectIssues } from "./issues";
import { applyAcceptedChanges } from "./changes";
import { parseSafeNumeric, tryNormalizeNumeric } from "./normalize";

describe("data preservation",()=>{
  it("never treats case-distinct rows or embedded delimiter collisions as exact duplicates",()=>{
    const parsed=parseCsv('left,right\nSKU-ABC,z\nSKU-abc,z\na\u0001b,c\na,b\u0001c\nSKU-ABC,z');
    const analysis=analyzeCsv("synthetic.csv",parsed);
    const result=detectIssues(parsed,analysis);
    expect(analysis.duplicateRowCount).toBe(1);
    const removals=result.changes.filter(c=>c.type==="duplicate-row");
    expect(removals.map(c=>c.rowIndex)).toEqual([4]);
    expect(applyAcceptedChanges(parsed,removals).rows).toEqual(parsed.rows.slice(0,4));
  });
  it.each(["$9007199254740993", "$1.0000000000000001", "$0.1234567890123456789"])("does not round or rewrite precise numeric input %s", raw=>{
    expect(tryNormalizeNumeric(raw)).toBeNull();
    expect(parseSafeNumeric(raw)).toBeNull();
  });
  it.each(["--12","+-12","-$-12","(-12)","($+12)","$12%"])("rejects contradictory numeric decoration %s", raw=>{
    expect(parseSafeNumeric(raw)).toBeNull();
    expect(tryNormalizeNumeric(raw)).toBeNull();
  });
  it("does not offer unsafe default edits for percentages",()=>{
    const parsed=parseCsv("rate\n50%\n25%\n75%");
    const result=detectIssues(parsed,analyzeCsv("rates.csv",parsed));
    expect(result.changes.filter(c=>c.category==="safe")).toHaveLength(0);
    expect(result.issues.some(i=>i.category==="review")).toBe(true);
  });
});

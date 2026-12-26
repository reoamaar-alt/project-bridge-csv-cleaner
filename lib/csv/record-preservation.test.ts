import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseCsv } from "./parseCsv";
import { tokenizeCsv } from "./tokenize";
import { toCsvText } from "./exportCsv";

describe("CSV record preservation", () => {
  it("imports and round-trips the actual bundled sample without dropping records", () => {
    const text = readFileSync(new URL("../../public/sample-data/equipment-maintenance-sample.csv", import.meta.url), "utf8");
    const parsed = parseCsv(text);
    expect(parsed.headers).toHaveLength(8);
    expect(parsed.rows).toHaveLength(30);
    expect(parsed.malformedRowCount).toBe(0);
    expect(parseCsv(toCsvText(parsed)).rows).toEqual(parsed.rows);
  });

  it("rejects the bundled malformed-row fixture rather than losing its extra value", () => {
    const text = readFileSync(new URL("../../test-fixtures/malformed-rows.csv", import.meta.url), "utf8");
    expect(() => parseCsv(text)).toThrow(/record 4 has 4 fields/i);
  });
  it("rejects surplus values after a quoted multiline record", () => {
    expect(() => parseCsv('id,note\n1,"line one\nline two"\n2,ok,surplus'))
      .toThrow(/record 3 has 3 fields, but the header has 2/i);
  });

  it("rejects surplus empty fields rather than guessing the intended width", () => {
    expect(() => parseCsv("id,note\n1,ok,")).toThrow(/record 2 has 3 fields/i);
  });

  it("preserves literal spaces and tabs in the last record, with or without a terminator", () => {
    for (const suffix of ["", "\n", "\r\n", "\r"]) {
      expect(tokenizeCsv("note\n \t " + suffix)).toEqual([["note"], [" \t "]]);
      expect(parseCsv("note\n \t " + suffix).rows).toEqual([[" \t "]]);
    }
  });

  it("round-trips 300 deterministic datasets across one, two and five columns", () => {
    const values = ["", " ", "\t", "  x ", "comma,value", 'quote"value', "\r", "\n", "\r\n", "é", "漢字", "😀", "00001", "1,20", "=1+1", "\uFEFF"];
    let seed = 0x12345678;
    for (const width of [1, 2, 5]) {
      for (let trial = 0; trial < 100; trial++) {
        const headers = Array.from({ length: width }, (_, col) => "column" + col);
        const rows = Array.from({ length: 8 }, () => headers.map(() => {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          return values[(seed >>> 16) % values.length];
        }));
        const data = { headers, rawHeaders: headers, rows, malformedRowCount: 0 };
        const parsed = parseCsv(toCsvText(data));
        expect(parsed.rows).toEqual(rows);
        expect(parsed.headers).toEqual(headers);
        expect(parsed.malformedRowCount).toBe(0);
      }
    }
  });
});

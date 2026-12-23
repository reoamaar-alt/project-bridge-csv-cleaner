import { describe, expect, it } from "vitest";
import { CsvError } from "./errors";
import { parseCsv, validateFile } from "./parseCsv";
import { tokenizeCsv } from "./tokenize";
import { isMissingValue } from "./constants";

/**
 * Regression tests for the manual stress-testing round ("Test 4" through "Test 7"):
 * ragged row lengths, header-only files, non-CSV uploads, and quoted/unicode content.
 * None of these should ever crash the parser — a real user's messy export is exactly
 * where an untested CSV tool falls over.
 */
describe("parseCsv handles ragged rows without crashing (Test 4)", () => {
  it("pads a short row with empty strings and counts it as malformed", () => {
    const csv = ["Equipment ID,Equipment Type,Notes", "EQ001,Press,Fine", "EQ002,Lathe"].join("\n");
    const parsed = parseCsv(csv);

    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[1]).toEqual(["EQ002", "Lathe", ""]);
    expect(parsed.malformedRowCount).toBe(1);
  });

  it("truncates a long row to the header's column count and counts it as malformed", () => {
    const csv = [
      "Equipment ID,Equipment Type,Notes",
      "EQ001,Press,Fine",
      "EQ002,CNC Machine,Fine,Extra Column Here",
    ].join("\n");
    const parsed = parseCsv(csv);

    expect(parsed.rows[1]).toEqual(["EQ002", "CNC Machine", "Fine"]);
    expect(parsed.malformedRowCount).toBe(1);
  });

  it("counts both a short row and a long row as malformed in the same file", () => {
    const csv = [
      "Equipment ID,Equipment Type,Notes",
      "EQ001,Press,\"Handles paper, cardboard, and thin metal\"",
      "EQ002,Lathe",
      "EQ003,CNC Machine,Fine,Extra Column Here",
    ].join("\n");
    const parsed = parseCsv(csv);

    expect(parsed.rows).toHaveLength(3);
    expect(parsed.malformedRowCount).toBe(2);
    // The quoted field's embedded comma must not have been mistaken for a column break.
    expect(parsed.rows[0]).toEqual(["EQ001", "Press", "Handles paper, cardboard, and thin metal"]);
  });
});

describe("parseCsv rejects unusable files with a friendly message (Test 5)", () => {
  it("throws for a header-only file with no data rows", () => {
    expect(() => parseCsv("Equipment ID,Equipment Type,Last Maintenance\n")).toThrow(CsvError);
    expect(() => parseCsv("Equipment ID,Equipment Type,Last Maintenance\n")).toThrow(
      /no data to analyze/i
    );
  });

  it("throws for a completely empty string", () => {
    expect(() => parseCsv("")).toThrow(CsvError);
  });
});

describe("validateFile rejects non-CSV uploads with a friendly message (Test 6)", () => {
  it("rejects a .txt file even if it claims a text/plain type", () => {
    const file = new File(["just some text"], "wrong-type.txt", { type: "text/plain" });
    expect(() => validateFile(file)).toThrow(CsvError);
    expect(() => validateFile(file)).toThrow(/upload a \.csv file/i);
  });

  it("accepts a .csv file", () => {
    const file = new File(["a,b\n1,2\n"], "data.csv", { type: "text/csv" });
    expect(() => validateFile(file)).not.toThrow();
  });

  it("rejects a zero-byte file, even one named .csv", () => {
    const file = new File([], "empty.csv", { type: "text/csv" });
    expect(() => validateFile(file)).toThrow(CsvError);
    expect(() => validateFile(file)).toThrow(/empty/i);
  });

  it("accepts a file with no declared MIME type as long as the extension is .csv", () => {
    // Windows frequently hands the browser an empty `file.type` for CSVs.
    const file = new File(["a,b\n1,2\n"], "data.csv", { type: "" });
    expect(() => validateFile(file)).not.toThrow();
  });
});

describe("parseCsv + tokenizeCsv handle quoting, unicode, and messy formatting (Test 7)", () => {
  it("keeps accented characters intact", () => {
    const parsed = parseCsv(["Equipment Type", "Presse à Découper"].join("\n"));
    expect(parsed.rows[0]).toEqual(["Presse à Découper"]);
  });

  it("unescapes doubled quotes and preserves commas inside quoted fields", () => {
    const csv = 'Notes\n"Café-side unit, ""top floor"""';
    const parsed = parseCsv(csv);
    expect(parsed.rows[0]).toEqual(['Café-side unit, "top floor"']);
  });

  it("handles CRLF line endings the same as LF", () => {
    const csv = "Equipment ID,Notes\r\nEQ001,Fine\r\nEQ002,Also fine\r\n";
    const parsed = parseCsv(csv);
    expect(parsed.rows).toEqual([
      ["EQ001", "Fine"],
      ["EQ002", "Also fine"],
    ]);
  });

  it("preserves a genuinely blank interior line instead of silently dropping it (bug fix)", () => {
    // Regression test: a blank line in the middle of a real file is frequently
    // intentional visual spacing between sections (e.g. a monthly report), and
    // this used to be silently discarded at the tokenizer level — before
    // analysis, issue detection, or the user ever got a chance to see it.
    const table = tokenizeCsv("a,b\n\nc,d\n");
    expect(table).toEqual([
      ["a", "b"],
      [""],
      ["c", "d"],
    ]);
  });

  it("still drops a single stray blank line at the very end of the file", () => {
    // A trailing blank line has no content on either side to space apart, so
    // it's still safe to treat as a file-format artifact (e.g. a double
    // newline at EOF) rather than a deliberate row.
    const table = tokenizeCsv("a,b\nc,d\n\n");
    expect(table).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("treats N/A and unknown (case-insensitively) as missing values", () => {
    expect(isMissingValue("N/A")).toBe(true);
    expect(isMissingValue("n/a")).toBe(true);
    expect(isMissingValue("Unknown")).toBe(true);
    expect(isMissingValue("--")).toBe(true);
    expect(isMissingValue("Not a real value")).toBe(false);
  });
});

describe("blank and duplicate headers are repaired instead of breaking downstream logic", () => {
  it("names a blank header positionally", () => {
    const parsed = parseCsv(["Equipment ID,,Notes", "EQ001,x,Fine"].join("\n"));
    expect(parsed.headers[1]).toBe("Column 2");
  });

  it("disambiguates a duplicate header name", () => {
    const parsed = parseCsv(["Status,Status", "Operational,Idle"].join("\n"));
    expect(parsed.headers).toEqual(["Status", "Status (2)"]);
  });
});

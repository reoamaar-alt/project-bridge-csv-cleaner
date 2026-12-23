/**
 * User-facing CSV errors. The `message` is written to be shown directly in the UI,
 * so keep it short and free of technical jargon.
 */
export class CsvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CsvError";
  }
}

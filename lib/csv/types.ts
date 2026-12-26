export type ColumnType = "numeric" | "date" | "boolean" | "text" | "empty";

export interface ParsedCsv {
  headers: string[];
  /** Header text exactly as it appeared in the file, before blank/duplicate-name repair. */
  rawHeaders: string[];
  rows: string[][];
  /** Nonblank short rows padded to match the header; surplus fields are rejected during parsing. */
  malformedRowCount: number;
}

export interface NumericSummary {
  min: number;
  max: number;
  average: number;
  median: number;
}

export interface ColumnAnalysis {
  name: string;
  type: ColumnType;
  missingCount: number;
  missingPercent: number;
  uniqueCount: number;
  /** Non-missing values that repeat an earlier value in the same column. */
  duplicateValueCount: number;
  numeric?: NumericSummary;
}

export interface AnalysisResult {
  fileName: string;
  headers: string[];
  totalRows: number;
  totalColumns: number;
  totalMissingValues: number;
  rowsWithMissingValues: number;
  duplicateRowCount: number;
  emptyColumns: string[];
  columns: ColumnAnalysis[];
  preview: string[][];
  /** True when the file had more rows than we analyzed (see MAX_ANALYZED_ROWS). */
  truncated: boolean;
  malformedRowCount: number;
}

export type InsightSeverity = "info" | "notice" | "warning";

export interface Insight {
  id: string;
  text: string;
  severity: InsightSeverity;
}

// ---------------------------------------------------------------------------
// V2: data-quality issues, proposed fixes, and change tracking
// ---------------------------------------------------------------------------

export type IssueType =
  | "blank-header"
  | "duplicate-header"
  | "empty-row"
  | "duplicate-row"
  | "duplicate-id"
  | "whitespace"
  | "empty-string"
  | "numeric-as-text"
  | "currency-formatting"
  | "inconsistent-date-format"
  | "ambiguous-date"
  | "duplicate-value-formatting"
  | "inconsistent-capitalization";

/** Safe fixes are unambiguous transformations. Review-required ones need a human call. */
export type FixCategory = "safe" | "review";

export interface IssueExample {
  before: string;
  after?: string;
}

export interface DataIssue {
  id: string;
  type: IssueType;
  category: FixCategory;
  /** Column name, or null for row-level/file-level issues (e.g. duplicate rows, headers). */
  column: string | null;
  affectedCount: number;
  examples: IssueExample[];
  description: string;
  suggestion: string;
}

/**
 * A single proposed edit to one cell, or a proposed row removal (columnIndex -1).
 * Row/column indexes refer to the dataset the issue was detected against.
 */
export interface ProposedChange {
  id: string;
  issueId: string;
  type: IssueType;
  category: FixCategory;
  rowIndex: number;
  /** -1 for row-level changes (row removal). */
  columnIndex: number;
  columnName: string;
  before: string;
  after: string;
}

export interface IssueDetectionResult {
  issues: DataIssue[];
  changes: ProposedChange[];
}

export interface QualityScoreBreakdown {
  missingValuesDeduction: number;
  duplicateRowsDeduction: number;
  emptyColumnsDeduction: number;
  formattingDeduction: number;
  invalidValuesDeduction: number;
}

export interface QualityScoreResult {
  score: number;
  breakdown: QualityScoreBreakdown;
}

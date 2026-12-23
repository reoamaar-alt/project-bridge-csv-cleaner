import type { AnalysisResult, DataIssue, IssueType, QualityScoreResult } from "./types";

/**
 * The "Project Bridge Data Quality Score" — a deterministic 0-100 score computed
 * entirely from numbers already produced by analyze.ts and issues.ts. This is a
 * heuristic built for this product, not an industry-standard metric.
 *
 * Method: start at 100 and subtract a penalty for each of five factors, each capped
 * at a fixed maximum so no single factor can sink the score alone. All penalties are
 * proportional to how much of the dataset is affected (a ratio of cells/rows/columns),
 * so a small file with one blemish scores very differently from one riddled with them.
 *
 *   Missing values         — up to 30 points, scaled by (missing cells / total cells)
 *   Duplicate rows          — up to 20 points, scaled by (duplicate rows / total rows)
 *   Empty columns           — up to 15 points, scaled by (empty columns / total columns)
 *   Formatting issues       — up to 20 points, scaled by (formatting-affected cells / total cells)
 *   Values needing review   — up to 15 points, scaled by (review-flagged cells / total cells)
 *
 * The five maximums sum to 100, so a dataset that is bad on every axis bottoms out at 0.
 */
const MAX_DEDUCTION = {
  missingValues: 30,
  duplicateRows: 20,
  emptyColumns: 15,
  formatting: 20,
  invalidValues: 15,
} as const;

const FORMATTING_ISSUE_TYPES = new Set<IssueType>([
  "whitespace",
  "currency-formatting",
  "inconsistent-date-format",
]);

const REVIEW_ISSUE_TYPES = new Set<IssueType>([
  "duplicate-id",
  "numeric-as-text",
  "inconsistent-capitalization",
  // Capitalization-only variants (e.g. " cnc machine " vs "CNC Machine") are a
  // review-required judgment call, not a safe formatting fix — see issues.ts.
  "duplicate-value-formatting",
]);

// "ambiguous-date" is intentionally excluded from every deduction bucket above.
// An ambiguous date isn't evidence of bad data — the underlying value may be
// perfectly valid, we just can't tell which day/month reading it uses. It still
// counts toward the "Review Required" total (see IssueSummaryCards), just not
// toward the numeric score.
//
// "empty-string" is also intentionally excluded from REVIEW_ISSUE_TYPES (even though
// its category is "review" — see issues.ts). The same missing cells it reports are
// already penalized once via `missingValuesDeduction` above; adding them here too
// would double-count the same gap under two different deductions.

function sumAffected(issues: DataIssue[], types: Set<IssueType>): number {
  return issues.filter((issue) => types.has(issue.type)).reduce((sum, issue) => sum + issue.affectedCount, 0);
}

function scaledDeduction(ratio: number, max: number): number {
  return Math.round(Math.min(1, Math.max(0, ratio)) * max);
}

export function calculateQualityScore(analysis: AnalysisResult, issues: DataIssue[]): QualityScoreResult {
  const totalCells = analysis.totalRows * analysis.totalColumns;

  const missingValuesDeduction = scaledDeduction(
    totalCells > 0 ? analysis.totalMissingValues / totalCells : 0,
    MAX_DEDUCTION.missingValues
  );

  const duplicateRowsDeduction = scaledDeduction(
    analysis.totalRows > 0 ? analysis.duplicateRowCount / analysis.totalRows : 0,
    MAX_DEDUCTION.duplicateRows
  );

  const emptyColumnsDeduction = scaledDeduction(
    analysis.totalColumns > 0 ? analysis.emptyColumns.length / analysis.totalColumns : 0,
    MAX_DEDUCTION.emptyColumns
  );

  const formattingDeduction = scaledDeduction(
    totalCells > 0 ? sumAffected(issues, FORMATTING_ISSUE_TYPES) / totalCells : 0,
    MAX_DEDUCTION.formatting
  );

  const invalidValuesDeduction = scaledDeduction(
    totalCells > 0 ? sumAffected(issues, REVIEW_ISSUE_TYPES) / totalCells : 0,
    MAX_DEDUCTION.invalidValues
  );

  const totalDeduction =
    missingValuesDeduction +
    duplicateRowsDeduction +
    emptyColumnsDeduction +
    formattingDeduction +
    invalidValuesDeduction;

  const score = Math.max(0, Math.min(100, 100 - totalDeduction));

  return {
    score,
    breakdown: {
      missingValuesDeduction,
      duplicateRowsDeduction,
      emptyColumnsDeduction,
      formattingDeduction,
      invalidValuesDeduction,
    },
  };
}

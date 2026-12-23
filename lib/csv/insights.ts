import type { AnalysisResult, ColumnAnalysis, Insight } from "./types";

/**
 * Generates deterministic, rule-based observations from an AnalysisResult.
 * Nothing here calls an external model — these are plain conditionals over
 * numbers we already computed, labeled in the UI as "Automated Data Insights"
 * rather than AI-generated findings.
 */

const CURRENCY_NAME_PATTERN = /cost|price|amount|expense|revenue|spend|budget/i;

function formatNumber(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return rounded.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

function formatValue(column: ColumnAnalysis, value: number): string {
  if (CURRENCY_NAME_PATTERN.test(column.name)) {
    return value.toLocaleString(undefined, {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    });
  }
  return formatNumber(value);
}

function pluralize(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function generateInsights(analysis: AnalysisResult): Insight[] {
  const insights: Insight[] = [];
  const push = (id: string, text: string, severity: Insight["severity"] = "info") =>
    insights.push({ id, text, severity });

  if (analysis.rowsWithMissingValues > 0) {
    const verb = analysis.rowsWithMissingValues === 1 ? "contains" : "contain";
    push(
      "missing-values",
      `${pluralize(analysis.rowsWithMissingValues, "record")} ${verb} missing values out of ${analysis.totalRows} total.`,
      "warning"
    );
  }

  if (analysis.duplicateRowCount > 0) {
    push(
      "duplicate-rows",
      `${pluralize(analysis.duplicateRowCount, "duplicate row")} detected in the dataset.`,
      "warning"
    );
  }

  for (const column of analysis.emptyColumns) {
    push(`empty-column-${column}`, `Column "${column}" is completely empty.`, "notice");
  }

  // Column with the most repeated (non-missing) values, if it's a meaningful amount.
  const columnsWithDuplicateValues = analysis.columns
    .filter((c) => c.type !== "empty" && c.duplicateValueCount > 0)
    .sort((a, b) => b.duplicateValueCount - a.duplicateValueCount);

  if (columnsWithDuplicateValues.length > 0) {
    const top = columnsWithDuplicateValues[0];
    push(
      `duplicate-values-${top.name}`,
      `Column "${top.name}" contains ${pluralize(top.duplicateValueCount, "duplicate value")}.`
    );
  }

  // Most complete column (no missing values), preferring the first in file order.
  const complete = analysis.columns.find((c) => c.type !== "empty" && c.missingCount === 0);
  if (complete && analysis.columns.some((c) => c.missingCount > 0)) {
    push("most-complete", `"${complete.name}" appears to be the most complete column.`);
  }

  // Numeric summaries + high-variation flag.
  for (const column of analysis.columns) {
    if (!column.numeric) continue;

    push(
      `average-${column.name}`,
      `"${column.name}" has an average value of ${formatValue(column, column.numeric.average)}.`
    );

    const { min, max, average } = column.numeric;
    const spread = max - min;
    if (average !== 0 && spread / Math.abs(average) > 3) {
      push(
        `variation-${column.name}`,
        `Column "${column.name}" has unusually high variation, ranging from ${formatValue(
          column,
          min
        )} to ${formatValue(column, max)}.`,
        "notice"
      );
    }
  }

  if (analysis.malformedRowCount > 0) {
    push(
      "malformed-rows",
      `${pluralize(
        analysis.malformedRowCount,
        "row"
      )} had a different number of columns than the header and were adjusted automatically.`,
      "notice"
    );
  }

  if (analysis.truncated) {
    push(
      "truncated",
      `This file is large — analysis is based on the first ${analysis.totalRows.toLocaleString()} rows.`,
      "notice"
    );
  }

  if (insights.length === 0) {
    push("clean", "No major data quality issues were found in this file.");
  }

  return insights;
}

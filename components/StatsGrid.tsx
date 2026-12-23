import type { AnalysisResult } from "@/lib/csv/types";
import { StatCard } from "./StatCard";

export function StatsGrid({ analysis }: { analysis: AnalysisResult }) {
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      <StatCard label="Rows" value={analysis.totalRows.toLocaleString()} />
      <StatCard label="Columns" value={analysis.totalColumns.toLocaleString()} />
      <StatCard
        label="Missing Values"
        value={analysis.totalMissingValues.toLocaleString()}
        accent={analysis.totalMissingValues > 0 ? "warning" : "default"}
      />
      <StatCard
        label="Duplicate Rows"
        value={analysis.duplicateRowCount.toLocaleString()}
        accent={analysis.duplicateRowCount > 0 ? "warning" : "default"}
      />
    </div>
  );
}

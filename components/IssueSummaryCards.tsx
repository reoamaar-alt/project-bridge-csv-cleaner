import type { DataIssue, QualityScoreResult } from "@/lib/csv/types";
import { QualityScoreCard } from "./QualityScoreCard";
import { StatCard } from "./StatCard";

interface IssueSummaryCardsProps {
  issues: DataIssue[];
  quality: QualityScoreResult;
}

export function IssueSummaryCards({ issues, quality }: IssueSummaryCardsProps) {
  const safeCount = issues.filter((i) => i.category === "safe").length;
  const reviewCount = issues.filter((i) => i.category === "review").length;

  return (
    <div className="flex flex-col gap-4">
      <QualityScoreCard result={quality} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Issues Found" value={issues.length.toLocaleString()} />
        <StatCard label="Safe Fixes" value={safeCount.toLocaleString()} />
        <StatCard
          label="Review Required"
          value={reviewCount.toLocaleString()}
          accent={reviewCount > 0 ? "warning" : "default"}
        />
      </div>
    </div>
  );
}

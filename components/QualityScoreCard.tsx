import type { QualityScoreResult } from "@/lib/csv/types";

function scoreColor(score: number): string {
  if (score >= 80) return "text-emerald-600";
  if (score >= 50) return "text-amber-600";
  return "text-red-600";
}

export function QualityScoreCard({ result }: { result: QualityScoreResult }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-500">Project Bridge Data Quality Score</p>
      <p className={`mt-2 text-4xl font-semibold tracking-tight ${scoreColor(result.score)}`}>
        {result.score}
        <span className="text-lg font-medium text-slate-400"> / 100</span>
      </p>
      <p className="mt-2 text-xs text-slate-400">
        A Project Bridge-specific heuristic based on missing values, duplicates, empty
        columns, formatting issues, and values flagged for review — not an
        industry-standard metric.
      </p>
    </div>
  );
}

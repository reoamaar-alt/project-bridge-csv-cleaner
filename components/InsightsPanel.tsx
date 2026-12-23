import type { Insight } from "@/lib/csv/types";

const SEVERITY_DOT: Record<Insight["severity"], string> = {
  info: "bg-slate-400",
  notice: "bg-blue-500",
  warning: "bg-amber-500",
};

export function InsightsPanel({ insights }: { insights: Insight[] }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-4">
        <h2 className="text-sm font-semibold text-slate-900">Key Insights</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Automated Data Insights — rule-based findings computed from your file, not
          AI-generated.
        </p>
      </div>
      <ul className="divide-y divide-slate-100">
        {insights.map((insight) => (
          <li key={insight.id} className="flex items-start gap-3 px-5 py-3 text-sm">
            <span
              className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${SEVERITY_DOT[insight.severity]}`}
              aria-hidden="true"
            />
            <span className="text-slate-700">{insight.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

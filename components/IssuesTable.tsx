import type { DataIssue, IssueType } from "@/lib/csv/types";

const TYPE_LABELS: Record<IssueType, string> = {
  "blank-header": "Blank header",
  "duplicate-header": "Duplicate header",
  "empty-row": "Empty row",
  "duplicate-row": "Duplicate row",
  "duplicate-id": "Duplicate ID",
  whitespace: "Whitespace",
  "empty-string": "Empty value",
  "numeric-as-text": "Numeric stored as text",
  "currency-formatting": "Currency formatting",
  "inconsistent-date-format": "Inconsistent date format",
  "ambiguous-date": "Ambiguous date",
  "duplicate-value-formatting": "Duplicate value (formatting)",
  "inconsistent-capitalization": "Inconsistent capitalization",
};

function CategoryBadge({ category }: { category: DataIssue["category"] }) {
  const isSafe = category === "safe";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
        isSafe ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
      }`}
    >
      {isSafe ? "Safe Fix" : "Review Required"}
    </span>
  );
}

export function IssuesTable({ issues }: { issues: DataIssue[] }) {
  if (issues.length === 0) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-500 shadow-sm">
        No data quality issues were detected.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-4">
        <h2 className="text-sm font-semibold text-slate-900">Data Quality Issues</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              {["Issue", "Column", "Affected", "Example", "Category", "Suggested Correction"].map(
                (header) => (
                  <th
                    key={header}
                    scope="col"
                    className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-600"
                  >
                    {header}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody>
            {issues.map((issue) => {
              const example = issue.examples[0];
              return (
                <tr
                  key={issue.id}
                  className="border-b border-slate-100 last:border-0 even:bg-slate-50/50 align-top"
                >
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {TYPE_LABELS[issue.type]}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                    {issue.column ?? "—"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                    {issue.affectedCount.toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">
                    {example ? (
                      <span className="font-mono text-xs">
                        &quot;{example.before}&quot;
                        {example.after !== undefined && (
                          <>
                            {" "}
                            <span className="text-slate-400">→</span> &quot;{example.after}&quot;
                          </>
                        )}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-2.5">
                    <CategoryBadge category={issue.category} />
                  </td>
                  <td className="px-4 py-2.5 text-slate-600">{issue.suggestion}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

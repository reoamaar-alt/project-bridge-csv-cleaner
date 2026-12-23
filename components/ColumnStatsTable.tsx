import type { AnalysisResult } from "@/lib/csv/types";

const TYPE_LABELS: Record<string, string> = {
  numeric: "Numeric",
  date: "Date",
  boolean: "Boolean",
  text: "Text",
  empty: "Empty",
};

function formatNumber(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function ColumnStatsTable({ analysis }: { analysis: AnalysisResult }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-4">
        <h2 className="text-sm font-semibold text-slate-900">Column Statistics</h2>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50">
              {["Column", "Type", "Missing", "Unique", "Min", "Max", "Average", "Median"].map(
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
            {analysis.columns.map((column) => (
              <tr
                key={column.name}
                className="border-b border-slate-100 last:border-0 even:bg-slate-50/50"
              >
                <td className="whitespace-nowrap px-4 py-2.5 font-medium text-slate-900">
                  {column.name}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                  {TYPE_LABELS[column.type]}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                  {column.missingCount.toLocaleString()} (
                  {column.missingPercent.toFixed(0)}%)
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                  {column.uniqueCount.toLocaleString()}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                  {column.numeric ? formatNumber(column.numeric.min) : "—"}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                  {column.numeric ? formatNumber(column.numeric.max) : "—"}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                  {column.numeric ? formatNumber(column.numeric.average) : "—"}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">
                  {column.numeric ? formatNumber(column.numeric.median) : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

import type { DataIssue, ProposedChange } from "@/lib/csv/types";

const MAX_VISIBLE_PER_GROUP = 6;

interface ChangeGroupProps {
  issue: DataIssue;
  changes: ProposedChange[];
  acceptedIds: Record<string, boolean>;
  onToggle: (id: string) => void;
  onSetGroup: (issueId: string, value: boolean) => void;
}

function ChangeGroup({ issue, changes, acceptedIds, onToggle, onSetGroup }: ChangeGroupProps) {
  const acceptedCount = changes.filter((c) => acceptedIds[c.id]).length;
  const visible = changes.slice(0, MAX_VISIBLE_PER_GROUP);
  const hiddenCount = changes.length - visible.length;

  return (
    <div className="border-b border-slate-100 last:border-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${
                issue.category === "safe"
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {issue.category === "safe" ? "Safe Fix" : "Review Required"}
            </span>
            <p className="text-sm font-medium text-slate-900">{issue.description}</p>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {acceptedCount} of {changes.length} selected
          </p>
        </div>
        <div className="flex gap-2 text-xs font-medium">
          <button
            type="button"
            onClick={() => onSetGroup(issue.id, true)}
            className="rounded-md border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-50"
          >
            Accept all
          </button>
          <button
            type="button"
            onClick={() => onSetGroup(issue.id, false)}
            className="rounded-md border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-50"
          >
            Reject all
          </button>
        </div>
      </div>

      <ul className="space-y-2 px-5 pb-4">
        {visible.map((change) => (
          <li key={change.id} className="flex items-start gap-3 rounded-lg bg-slate-50 p-3 text-sm">
            <input
              type="checkbox"
              checked={acceptedIds[change.id] ?? false}
              onChange={() => onToggle(change.id)}
              className="mt-1 h-4 w-4 shrink-0 accent-slate-900"
              aria-label={`Accept change for ${change.columnName}, row ${change.rowIndex + 1}`}
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate-500">
                {change.columnName} · row {change.rowIndex + 1}
              </p>
              <div className="mt-1 grid gap-1 sm:grid-cols-2">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    Before
                  </p>
                  <p className="break-words font-mono text-xs text-slate-700">
                    &quot;{change.before}&quot;
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                    After
                  </p>
                  <p className="break-words font-mono text-xs text-slate-900">
                    &quot;{change.after}&quot;
                  </p>
                </div>
              </div>
            </div>
          </li>
        ))}
        {hiddenCount > 0 && (
          <li className="px-3 text-xs text-slate-500">
            +{hiddenCount} more change{hiddenCount === 1 ? "" : "s"} in this group (included in
            &quot;Accept all&quot; / &quot;Reject all&quot;).
          </li>
        )}
      </ul>
    </div>
  );
}

interface ChangeReviewPanelProps {
  issues: DataIssue[];
  changes: ProposedChange[];
  acceptedIds: Record<string, boolean>;
  onToggle: (id: string) => void;
  onSetGroup: (issueId: string, value: boolean) => void;
}

export function ChangeReviewPanel({
  issues,
  changes,
  acceptedIds,
  onToggle,
  onSetGroup,
}: ChangeReviewPanelProps) {
  const issuesWithChanges = issues.filter((issue) =>
    changes.some((change) => change.issueId === issue.id)
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 px-5 py-4">
        <h2 className="text-sm font-semibold text-slate-900">Review Changes</h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Check the fixes you want, then apply. Nothing is changed until you click &quot;Apply
          Selected Changes.&quot;
        </p>
      </div>

      {issuesWithChanges.length === 0 ? (
        <p className="px-5 py-6 text-sm text-slate-500">No proposed changes to review.</p>
      ) : (
        issuesWithChanges.map((issue) => (
          <ChangeGroup
            key={issue.id}
            issue={issue}
            changes={changes.filter((c) => c.issueId === issue.id)}
            acceptedIds={acceptedIds}
            onToggle={onToggle}
            onSetGroup={onSetGroup}
          />
        ))
      )}
    </div>
  );
}

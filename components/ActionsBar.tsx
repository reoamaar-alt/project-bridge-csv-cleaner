interface ActionsBarProps {
  selectedChangeCount: number;
  affectedRowCount: number;
  hasCleanedDataset: boolean;
  onApply: () => void;
  onReset: () => void;
  onDownload: () => void;
}

export function ActionsBar({
  selectedChangeCount,
  affectedRowCount,
  hasCleanedDataset,
  onApply,
  onReset,
  onDownload,
}: ActionsBarProps) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-slate-600">
        {selectedChangeCount === 0 ? (
          "No changes selected."
        ) : (
          <>
            <span className="font-medium text-slate-900">{selectedChangeCount}</span>{" "}
            transformation{selectedChangeCount === 1 ? "" : "s"} selected, affecting{" "}
            <span className="font-medium text-slate-900">{affectedRowCount}</span> row
            {affectedRowCount === 1 ? "" : "s"}.
          </>
        )}
      </p>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onApply}
          disabled={selectedChangeCount === 0}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Apply Selected Changes
        </button>
        <button
          type="button"
          onClick={onReset}
          disabled={!hasCleanedDataset}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Reset Changes
        </button>
        <button
          type="button"
          onClick={onDownload}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          Download Clean CSV
        </button>
      </div>
    </div>
  );
}

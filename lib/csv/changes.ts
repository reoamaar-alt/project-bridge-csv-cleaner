import type { ParsedCsv, ProposedChange } from "./types";

/** Safe fixes are pre-checked; anything requiring review starts unchecked. Nothing is ever applied by this alone. */
export function buildDefaultAcceptedMap(changes: ProposedChange[]): Record<string, boolean> {
  const accepted: Record<string, boolean> = {};
  for (const change of changes) {
    accepted[change.id] = change.category === "safe";
  }
  return accepted;
}

/**
 * Produces a new ParsedCsv with the given changes applied. Never mutates `original` —
 * callers keep the original dataset around so changes can always be reset.
 */
export function applyAcceptedChanges(original: ParsedCsv, changes: ProposedChange[]): ParsedCsv {
  const rowsToRemove = new Set(
    changes.filter((c) => c.columnIndex === -1).map((c) => c.rowIndex)
  );
  const cellEdits = changes.filter((c) => c.columnIndex >= 0);

  const editedRows = original.rows.map((row, rowIndex) => {
    const editsForRow = cellEdits.filter((c) => c.rowIndex === rowIndex);
    if (editsForRow.length === 0) return row;

    const nextRow = [...row];
    for (const edit of editsForRow) {
      nextRow[edit.columnIndex] = edit.after;
    }
    return nextRow;
  });

  const rows = editedRows.filter((_, rowIndex) => !rowsToRemove.has(rowIndex));

  return {
    headers: original.headers,
    rawHeaders: original.rawHeaders,
    rows,
    malformedRowCount: original.malformedRowCount,
  };
}

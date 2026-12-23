"use client";

import { useMemo, useState } from "react";
import { analyzeCsv } from "@/lib/csv/analyze";
import { applyAcceptedChanges, buildDefaultAcceptedMap } from "@/lib/csv/changes";
import { CsvError } from "@/lib/csv/errors";
import { downloadCleanedCsv } from "@/lib/csv/exportCsv";
import { generateInsights } from "@/lib/csv/insights";
import { detectIssues } from "@/lib/csv/issues";
import { parseCsv } from "@/lib/csv/parseCsv";
import { processFile } from "@/lib/csv/processFile";
import { calculateQualityScore } from "@/lib/csv/qualityScore";
import type { ParsedCsv } from "@/lib/csv/types";
import { ActionsBar } from "./ActionsBar";
import { ChangeReviewPanel } from "./ChangeReviewPanel";
import { ColumnStatsTable } from "./ColumnStatsTable";
import { DataPreviewTable } from "./DataPreviewTable";
import { ErrorBanner } from "./ErrorBanner";
import { InsightsPanel } from "./InsightsPanel";
import { IssueSummaryCards } from "./IssueSummaryCards";
import { IssuesTable } from "./IssuesTable";
import { Logo } from "./Logo";
import { StatsGrid } from "./StatsGrid";
import { UploadCard } from "./UploadCard";

const SAMPLE_DATA_URL = "/sample-data/equipment-maintenance-sample.csv";

export function Dashboard() {
  const [fileName, setFileName] = useState<string>("");
  const [original, setOriginal] = useState<ParsedCsv | null>(null);
  const [cleaned, setCleaned] = useState<ParsedCsv | null>(null);
  // User-toggled changes only, as a sparse diff on top of `defaultAcceptedMap` below —
  // NOT the full checked/unchecked map. Cleared (never rebuilt by calling detectIssues
  // again) whenever the active dataset changes; see the comment on `analysis` for why
  // avoiding a second analysis pass here matters.
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // The dataset currently on screen: the original upload, or the last applied cleanup.
  const activeDataset = cleaned ?? original;

  // Analysis, issues, and score are always derived fresh from activeDataset — never
  // stored as separate state — so "re-run analysis after applying changes" falls out
  // naturally instead of needing to be implemented as a special case.
  const analysis = useMemo(
    () => (activeDataset ? analyzeCsv(fileName, activeDataset) : null),
    [activeDataset, fileName]
  );

  const detection = useMemo(
    () => (activeDataset && analysis ? detectIssues(activeDataset, analysis) : null),
    [activeDataset, analysis]
  );

  const quality = useMemo(
    () => (analysis && detection ? calculateQualityScore(analysis, detection.issues) : null),
    [analysis, detection]
  );

  const insights = useMemo(() => (analysis ? generateInsights(analysis) : []), [analysis]);

  // Regression note: this used to be plain state, imperatively seeded by calling
  // analyzeCsv + detectIssues a SECOND time (once here, once again via the `detection`
  // memo above) every time a dataset loaded, changes were applied, or changes were
  // reset — doubling the processing time of every user interaction for no reason,
  // since both calls always produced identical results for the same dataset. Deriving
  // it from `detection` instead means there is exactly one place that ever computes
  // issues for a given dataset.
  const defaultAcceptedMap = useMemo(
    () => (detection ? buildDefaultAcceptedMap(detection.changes) : {}),
    [detection]
  );
  const acceptedIds = useMemo(
    () => ({ ...defaultAcceptedMap, ...overrides }),
    [defaultAcceptedMap, overrides]
  );

  function loadDataset(name: string, parsed: ParsedCsv) {
    setFileName(name);
    setOriginal(parsed);
    setCleaned(null);
    setOverrides({});
  }

  async function handleFileSelected(file: File) {
    setIsProcessing(true);
    setError(null);
    try {
      const { fileName: name, parsed } = await processFile(file);
      loadDataset(name, parsed);
    } catch (err) {
      setError(
        err instanceof CsvError
          ? err.message
          : "Something went wrong while reading that file. Please try again."
      );
    } finally {
      setIsProcessing(false);
    }
  }

  async function handleSampleDataRequested() {
    setIsProcessing(true);
    setError(null);
    try {
      const response = await fetch(SAMPLE_DATA_URL);
      if (!response.ok) throw new Error("fetch failed");
      const text = await response.text();
      loadDataset("equipment-maintenance-sample.csv", parseCsv(text));
    } catch {
      setError("We couldn't load the sample data. Please try again.");
    } finally {
      setIsProcessing(false);
    }
  }

  function handleUploadAnother() {
    setFileName("");
    setOriginal(null);
    setCleaned(null);
    setOverrides({});
    setError(null);
  }

  function handleToggleChange(id: string) {
    // Flip relative to the current effective (default + override) state, but store
    // only the override — `acceptedIds` itself is derived, never written to directly.
    setOverrides((prev) => ({ ...prev, [id]: !acceptedIds[id] }));
  }

  function handleSetGroupAccepted(issueId: string, value: boolean) {
    if (!detection) return;
    setOverrides((prev) => {
      const next = { ...prev };
      for (const change of detection.changes) {
        if (change.issueId === issueId) next[change.id] = value;
      }
      return next;
    });
  }

  function handleApply() {
    if (!activeDataset || !detection) return;
    const acceptedChanges = detection.changes.filter((c) => acceptedIds[c.id]);
    if (acceptedChanges.length === 0) return;

    const nextDataset = applyAcceptedChanges(activeDataset, acceptedChanges);
    setCleaned(nextDataset);
    setOverrides({});
  }

  function handleResetChanges() {
    if (!original) return;
    setCleaned(null);
    setOverrides({});
  }

  function handleDownload() {
    if (!activeDataset || !detection) return;
    const acceptedChanges = detection.changes.filter((c) => acceptedIds[c.id]);
    const exportDataset = applyAcceptedChanges(activeDataset, acceptedChanges);
    downloadCleanedCsv(fileName, exportDataset);
  }

  const selectedChanges = detection?.changes.filter((c) => acceptedIds[c.id]) ?? [];
  const affectedRowCount = new Set(selectedChanges.map((c) => c.rowIndex)).size;

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Logo />
          {activeDataset && (
            <button
              type="button"
              onClick={handleUploadAnother}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Upload another file
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-10">
        {!activeDataset && (
          <div className="mx-auto max-w-2xl text-center">
            <h1 className="text-3xl font-semibold tracking-tight text-slate-900 sm:text-4xl">
              Project Bridge
            </h1>
            <p className="mt-3 text-base text-slate-600">
              Turn messy business data into useful insights.
            </p>

            <div className="mt-8">
              {error && (
                <div className="mb-4 text-left">
                  <ErrorBanner message={error} onDismiss={() => setError(null)} />
                </div>
              )}
              <UploadCard
                onFileSelected={handleFileSelected}
                onSampleDataRequested={handleSampleDataRequested}
                isProcessing={isProcessing}
              />
            </div>
          </div>
        )}

        {activeDataset && analysis && detection && quality && (
          <div className="flex flex-col gap-6">
            {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

            <div>
              <p className="text-sm text-slate-500">
                {cleaned ? "Cleaned version of" : "Analyzing"}
              </p>
              <h1 className="text-xl font-semibold text-slate-900">{fileName}</h1>
            </div>

            <StatsGrid analysis={analysis} />
            <IssueSummaryCards issues={detection.issues} quality={quality} />

            <ActionsBar
              selectedChangeCount={selectedChanges.length}
              affectedRowCount={affectedRowCount}
              hasCleanedDataset={cleaned !== null}
              onApply={handleApply}
              onReset={handleResetChanges}
              onDownload={handleDownload}
            />

            <IssuesTable issues={detection.issues} />
            <ChangeReviewPanel
              issues={detection.issues}
              changes={detection.changes}
              acceptedIds={acceptedIds}
              onToggle={handleToggleChange}
              onSetGroup={handleSetGroupAccepted}
            />

            <InsightsPanel insights={insights} />
            <DataPreviewTable analysis={analysis} />
            <ColumnStatsTable analysis={analysis} />
          </div>
        )}
      </main>
    </div>
  );
}

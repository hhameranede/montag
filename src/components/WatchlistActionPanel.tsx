import { useState, type FormEvent } from "react";
import {
  AlertTriangleIcon,
  CalendarIcon,
  ChevronDownIcon,
  DownloadIcon,
  TargetIcon,
  TrashIcon,
} from "./Brand";
import { EmptyStateIllustration } from "./WorkspaceVisuals";
import {
  evaluateWatchlistTarget,
  type ActionPlanItem,
  type WatchlistKind,
  type WatchlistTarget,
} from "../lib/action-plan.js";
import { buildCsv } from "../lib/report-export.js";

type SearchRow = { name: string; clicks: number; impressions: number; ctr: number; position: number };

const STATUS_LABELS: Record<string, string> = {
  goal_met: "Goal met",
  close: "Close to goal",
  needs_push: "Needs push",
  missing: "Not in window",
  no_report: "Load report",
  tracking: "Tracking",
};

export function WatchlistActionPanel({
  hasReport,
  actionPlan,
  watchlist,
  queries,
  pages,
  savingTarget,
  watchlistError,
  onAddTarget,
  onDeleteTarget,
  onSendToChangeLog,
}: {
  hasReport: boolean;
  actionPlan: ActionPlanItem[];
  watchlist: WatchlistTarget[];
  queries: SearchRow[];
  pages: SearchRow[];
  savingTarget: boolean;
  watchlistError: string;
  onAddTarget: (payload: { kind: WatchlistKind; target: string; targetPosition: number | null; note: string }) => Promise<boolean>;
  onDeleteTarget: (id: string) => Promise<void>;
  onSendToChangeLog: (item: ActionPlanItem) => void;
}) {
  const [planFilter, setPlanFilter] = useState<"all" | "high">("all");
  const [watchFilter, setWatchFilter] = useState<"all" | WatchlistKind>("all");
  const [kind, setKind] = useState<WatchlistKind>("query");
  const [target, setTarget] = useState("");
  const [targetPosition, setTargetPosition] = useState("");
  const [note, setNote] = useState("");

  const visiblePlan = actionPlan.filter((item) => (planFilter === "all" ? true : item.priority === "high"));
  const visibleWatchlist = watchlist.filter((item) => (watchFilter === "all" ? true : item.kind === watchFilter));
  const trackedKeys = new Set(watchlist.map((item) => `${item.kind}:${item.target.toLowerCase()}`));

  async function handleAddSubmit(event: FormEvent) {
    event.preventDefault();
    const cleaned = target.trim();
    if (!cleaned) return;
    const posNum = targetPosition.trim() === "" ? null : Number(targetPosition);
    const ok = await onAddTarget({
      kind,
      target: cleaned,
      targetPosition: posNum !== null && Number.isFinite(posNum) ? posNum : null,
      note: note.trim(),
    });
    if (ok) {
      setTarget("");
      setTargetPosition("");
      setNote("");
    }
  }

  function exportActionPlanCsv() {
    if (!visiblePlan.length) return;
    const csv = buildCsv(
      visiblePlan.map((item) => ({
        score: item.score,
        priority: item.priority,
        source: item.sourceLabel,
        title: item.title,
        target: item.target,
        estimatedExtraClicks: item.estimatedExtraClicks,
        reason: item.reason,
        nextStep: item.nextStep,
      })),
      [
        { key: "score", label: "Priority score" },
        { key: "priority", label: "Priority" },
        { key: "source", label: "Signal source" },
        { key: "title", label: "Action" },
        { key: "target", label: "Target" },
        { key: "estimatedExtraClicks", label: "Estimated extra clicks" },
        { key: "reason", label: "Why" },
        { key: "nextStep", label: "Recommended next step" },
      ],
    );
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = "orgarank-action-plan.csv";
    link.click();
    URL.revokeObjectURL(objectUrl);
  }

  return (
    <div className="app-section-stack">
      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b><TargetIcon /> Prioritized SEO action plan</b>
            <span>Unified queue ranked from opportunities, conversion gaps, decay, overlap, and daily alerts.</span>
          </div>
          <div className="action-plan-controls">
            <div className="trend-metric-switch" role="group" aria-label="Filter action plan priority">
              <button type="button" aria-pressed={planFilter === "all"} onClick={() => setPlanFilter("all")}>All ({actionPlan.length})</button>
              <button type="button" aria-pressed={planFilter === "high"} onClick={() => setPlanFilter("high")}>High</button>
            </div>
            <button
              type="button"
              className="report-export-button"
              onClick={exportActionPlanCsv}
              disabled={!visiblePlan.length}
            >
              <DownloadIcon />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {!hasReport ? (
          <div className="annotation-empty">
            <EmptyStateIllustration variant="watchlist" />
            <p>Your prioritized action plan appears automatically once your connected Google properties are ready. Return to Overview to review your selected sources.</p>
          </div>
        ) : !visiblePlan.length ? (
          <p className="inline-loading">No action items match the selected filter.</p>
        ) : (
          <div className="action-plan-list">
            {visiblePlan.map((item) => {
              const alreadyWatched = item.watchable && trackedKeys.has(`${item.watchKind}:${item.target.toLowerCase()}`);
              return (
                <article className="action-plan-card" key={item.id}>
                  <div className="action-plan-score">
                    <b>{item.score}</b>
                    <small>score</small>
                  </div>
                  <div className="action-plan-body">
                    <div className="seo-opportunity-top">
                      <span className={`seo-priority ${item.priority}`}>{item.priority}</span>
                      <span className="seo-opportunity-kind">· {item.sourceLabel}</span>
                      {item.estimatedExtraClicks > 0 && (
                        <span className="impact-estimate-label">Est. +{item.estimatedExtraClicks.toLocaleString()} clicks</span>
                      )}
                    </div>
                    <h3>{item.title}</h3>
                    <small className="mono-target">{item.target}</small>
                    <p>{item.nextStep || item.reason}</p>
                  </div>
                  <div className="action-plan-actions">
                    <button
                      type="button"
                      className="auth-secondary"
                      onClick={() => onSendToChangeLog(item)}
                    >
                      <CalendarIcon />
                      <span>Log change</span>
                    </button>
                    {item.watchable && (
                      <button
                        type="button"
                        className="auth-secondary"
                        disabled={alreadyWatched || savingTarget}
                        onClick={() => onAddTarget({
                          kind: item.watchKind,
                          target: item.target,
                          targetPosition: item.watchKind === "query" ? 5 : null,
                          note: item.title,
                        })}
                      >
                        <TargetIcon />
                        <span>{alreadyWatched ? "Watching" : "Watch"}</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b>Tracked watchlist</b>
            <span>Monitor priority queries and landing pages against optional target ranking goals.</span>
          </div>
          <div className="trend-metric-switch" role="group" aria-label="Filter watchlist type">
            <button type="button" aria-pressed={watchFilter === "all"} onClick={() => setWatchFilter("all")}>All ({watchlist.length})</button>
            <button type="button" aria-pressed={watchFilter === "query"} onClick={() => setWatchFilter("query")}>Queries</button>
            <button type="button" aria-pressed={watchFilter === "page"} onClick={() => setWatchFilter("page")}>Pages</button>
          </div>
        </div>

        <form className="annotation-form" onSubmit={handleAddSubmit}>
          <div className="watchlist-form-grid">
            <label>
              <span>Type</span>
              <div className="select-wrap">
                <select value={kind} onChange={(event) => setKind(event.target.value as WatchlistKind)}>
                  <option value="query">Query</option>
                  <option value="page">Page URL / path</option>
                </select>
                <ChevronDownIcon className="select-chevron" />
              </div>
            </label>
            <label>
              <span>Target</span>
              <input
                type="text"
                required
                maxLength={500}
                placeholder={kind === "query" ? "e.g. technical seo checklist" : "e.g. /guides/technical-seo"}
                value={target}
                onChange={(event) => setTarget(event.target.value)}
              />
            </label>
            <label>
              <span>Goal position</span>
              <input
                type="number"
                min={1}
                max={100}
                step="0.5"
                placeholder="e.g. 5"
                value={targetPosition}
                onChange={(event) => setTargetPosition(event.target.value)}
              />
            </label>
            <label>
              <span>Note (optional)</span>
              <input
                type="text"
                maxLength={500}
                placeholder="Why this target matters"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
          </div>

          {watchlistError && (
            <p className="integration-error auth-inline-alert" role="alert">
              <AlertTriangleIcon />
              <span>{watchlistError}</span>
            </p>
          )}

          <div className="annotation-form-actions">
            <button type="submit" className="button button-dark" disabled={savingTarget}>
              <TargetIcon />
              <span>{savingTarget ? "Adding…" : "Add to watchlist"}</span>
            </button>
          </div>
        </form>

        {!visibleWatchlist.length ? (
          <p className="inline-loading" style={{ marginTop: 14 }}>No tracked targets yet. Add one above or click Watch from any action item.</p>
        ) : (
          <div className="integration-table-wrap" style={{ marginTop: 16 }}>
            <table>
              <thead>
                <tr>
                  <th>Target</th>
                  <th>Type</th>
                  <th className="num">Goal</th>
                  <th className="num">Current pos</th>
                  <th className="num">Clicks</th>
                  <th className="num">Impr.</th>
                  <th>Status</th>
                  <th>Remove</th>
                </tr>
              </thead>
              <tbody>
                {visibleWatchlist.map((entry) => {
                  const evalResult = evaluateWatchlistTarget(entry, { queries, pages });
                  return (
                    <tr key={entry.id}>
                      <td>
                        <div className="snapshot-meta-cell">
                          <b>{entry.target}</b>
                          {entry.note && <small>{entry.note}</small>}
                        </div>
                      </td>
                      <td>{entry.kind}</td>
                      <td className="num">{entry.targetPosition !== null ? `#${entry.targetPosition}` : "—"}</td>
                      <td className="num">{evalResult.position !== null ? evalResult.position.toFixed(1) : "—"}</td>
                      <td className="num">{evalResult.clicks !== null ? evalResult.clicks.toLocaleString() : "—"}</td>
                      <td className="num">{evalResult.impressions !== null ? evalResult.impressions.toLocaleString() : "—"}</td>
                      <td>
                        <span className={`watch-status ${evalResult.status}`}>
                          {STATUS_LABELS[evalResult.status] || evalResult.status}
                        </span>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="annotation-delete-btn"
                          aria-label={`Remove ${entry.target} from watchlist`}
                          onClick={() => onDeleteTarget(entry.id)}
                        >
                          <TrashIcon />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

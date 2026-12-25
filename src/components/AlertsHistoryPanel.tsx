import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangleIcon,
  BellIcon,
  CalendarIcon,
  CheckCircleIcon,
  TrashIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from "./Brand";
import { EmptyStateIllustration } from "./WorkspaceVisuals";
import type { AlertRules, DailyAnomaly } from "../lib/anomaly-health.js";

export type ReportSnapshotItem = {
  id: string;
  siteLabel: string;
  rangeStart: string;
  rangeEnd: string;
  clicks: number;
  impressions: number;
  ctr: number;
  avgPosition: number;
  sessions: number;
  conversions: number;
  opportunityCount: number;
  anomalyCount: number;
  healthScore: number;
  createdAt: string;
};

function formatDelta(current: number, previous: number | null) {
  if (previous === null) return null;
  const diff = current - previous;
  if (diff === 0) return { label: "0", tone: "neutral" as const };
  const sign = diff > 0 ? "+" : "";
  return {
    label: `${sign}${diff.toLocaleString()}`,
    tone: diff > 0 ? ("positive" as const) : ("negative" as const),
  };
}

export function AlertsHistoryPanel({
  hasReport,
  anomalies,
  evaluatedDays,
  alertRules,
  savingRules,
  rulesStatus,
  snapshots,
  savingSnapshot,
  snapshotError,
  healthScore,
  selectedSite,
  onSaveRules,
  onSaveSnapshot,
  onDeleteSnapshot,
  onInvestigateAnomaly,
}: {
  hasReport: boolean;
  anomalies: DailyAnomaly[];
  evaluatedDays: number;
  alertRules: AlertRules;
  savingRules: boolean;
  rulesStatus: string;
  snapshots: ReportSnapshotItem[];
  savingSnapshot: boolean;
  snapshotError: string;
  healthScore: number;
  selectedSite: string;
  onSaveRules: (rules: AlertRules) => Promise<void>;
  onSaveSnapshot: () => Promise<void>;
  onDeleteSnapshot: (id: string) => Promise<void>;
  onInvestigateAnomaly: (anomaly: DailyAnomaly) => void;
}) {
  const [filter, setFilter] = useState<"all" | "drop" | "spike">("all");
  const [draft, setDraft] = useState<AlertRules>(alertRules);

  useEffect(() => {
    setDraft(alertRules);
  }, [alertRules]);

  const visibleAnomalies = anomalies.filter((item) => (filter === "all" ? true : item.direction === filter));

  async function handleRulesSubmit(event: FormEvent) {
    event.preventDefault();
    await onSaveRules(draft);
  }

  return (
    <div className="app-section-stack">
      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b><BellIcon /> Daily anomaly alerts</b>
            <span>
              {hasReport
                ? `Evaluated ${evaluatedDays} daily windows against your rolling 7-day median baseline.`
                : "Daily Search Console + GA4 alerts appear automatically when your Google properties are ready."}
            </span>
          </div>
          <div className="trend-metric-switch" role="group" aria-label="Filter anomaly alerts">
            <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All ({anomalies.length})</button>
            <button type="button" aria-pressed={filter === "drop"} onClick={() => setFilter("drop")}>Drops</button>
            <button type="button" aria-pressed={filter === "spike"} onClick={() => setFilter("spike")}>Spikes</button>
          </div>
        </div>

        {!hasReport ? (
          <div className="annotation-empty">
            <EmptyStateIllustration variant="alerts" />
            <p>Your live report loads automatically after Google is connected and the matching properties are selected. Return to Overview to change those selections.</p>
          </div>
        ) : !visibleAnomalies.length ? (
          <div className="annotation-empty">
            <CheckCircleIcon />
            <p>No anomalies crossed your current thresholds for this reporting period.</p>
          </div>
        ) : (
          <div className="anomaly-list">
            {visibleAnomalies.map((item) => (
              <article className={`anomaly-card is-${item.severity}`} key={item.id}>
                <div className="anomaly-card-head">
                  <div>
                    <div className="seo-opportunity-top">
                      <span className={`anomaly-severity ${item.severity}`}>
                        {item.direction === "spike" ? <TrendingUpIcon /> : <TrendingDownIcon />}
                        <span>{item.severity === "positive" ? "Surge" : `${item.severity} drop`}</span>
                      </span>
                      <span className="seo-opportunity-kind">· {item.metricLabel}</span>
                      <span className="mono-target">· {item.date}</span>
                    </div>
                    <p className="anomaly-summary">{item.summary}</p>
                    <small className="anomaly-next">{item.nextStep}</small>
                  </div>
                  <div className="anomaly-side">
                    <b className={`anomaly-delta ${item.direction === "spike" ? "impact-positive" : "impact-negative"}`}>
                      {item.deltaPercent > 0 ? `+${item.deltaPercent}%` : `${item.deltaPercent}%`}
                    </b>
                    <button
                      type="button"
                      className="auth-secondary"
                      onClick={() => onInvestigateAnomaly(item)}
                    >
                      <CalendarIcon />
                      <span>Log check</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b>Alert sensitivity thresholds</b>
            <span>Tune how large a drop relative to the prior 7-day median triggers an alert.</span>
          </div>
          {rulesStatus && <span className="brand-terms-status">{rulesStatus}</span>}
        </div>
        <form className="annotation-form" onSubmit={handleRulesSubmit}>
          <div className="alert-rules-grid">
            <label>
              <span>Clicks drop (%)</span>
              <input
                type="number"
                min={10}
                max={90}
                value={draft.clicksDropPercent}
                onChange={(event) => setDraft((curr) => ({ ...curr, clicksDropPercent: Number(event.target.value) }))}
              />
            </label>
            <label>
              <span>Impressions drop (%)</span>
              <input
                type="number"
                min={10}
                max={90}
                value={draft.impressionsDropPercent}
                onChange={(event) => setDraft((curr) => ({ ...curr, impressionsDropPercent: Number(event.target.value) }))}
              />
            </label>
            <label>
              <span>GA4 sessions drop (%)</span>
              <input
                type="number"
                min={10}
                max={90}
                value={draft.sessionsDropPercent}
                onChange={(event) => setDraft((curr) => ({ ...curr, sessionsDropPercent: Number(event.target.value) }))}
              />
            </label>
            <label>
              <span>Min baseline clicks</span>
              <input
                type="number"
                min={1}
                max={10000}
                value={draft.minBaselineClicks}
                onChange={(event) => setDraft((curr) => ({ ...curr, minBaselineClicks: Number(event.target.value) }))}
              />
            </label>
            <label>
              <span>Min baseline impr.</span>
              <input
                type="number"
                min={10}
                max={500000}
                value={draft.minBaselineImpressions}
                onChange={(event) => setDraft((curr) => ({ ...curr, minBaselineImpressions: Number(event.target.value) }))}
              />
            </label>
          </div>
          <div className="annotation-form-actions">
            <button type="submit" className="button button-dark" disabled={savingRules}>
              <span>{savingRules ? "Saving thresholds…" : "Save alert rules"}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b>Saved snapshot history</b>
            <span>Archive live report checkpoints to track progress across weeks without repeating API calls.</span>
          </div>
          <button
            type="button"
            className="button button-dark"
            onClick={onSaveSnapshot}
            disabled={!hasReport || savingSnapshot}
          >
            <span>{savingSnapshot ? "Saving…" : hasReport ? `Save snapshot · ${healthScore}/100` : "Save snapshot"}</span>
          </button>
        </div>

        {snapshotError && (
          <p className="integration-error auth-inline-alert" role="alert">
            <AlertTriangleIcon />
            <span>{snapshotError}</span>
          </p>
        )}

        {!snapshots.length ? (
          <p className="inline-loading">No report snapshots saved yet{selectedSite ? ` for ${selectedSite}` : ""}.</p>
        ) : (
          <div className="integration-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Site &amp; period</th>
                  <th className="num">Health</th>
                  <th className="num">Clicks</th>
                  <th className="num">Impressions</th>
                  <th className="num">Sessions</th>
                  <th className="num">Conv.</th>
                  <th className="num">Alerts</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {snapshots.map((item, idx) => {
                  const prev = snapshots.slice(idx + 1).find((candidate) => candidate.siteLabel === item.siteLabel) || null;
                  const clicksDelta = formatDelta(item.clicks, prev ? prev.clicks : null);
                  const healthDelta = formatDelta(item.healthScore, prev ? prev.healthScore : null);
                  return (
                    <tr key={item.id}>
                      <td>
                        <div className="snapshot-meta-cell">
                          <b>{item.siteLabel}</b>
                          <small className="mono-target">{item.rangeStart} – {item.rangeEnd}</small>
                        </div>
                      </td>
                      <td className="num">
                        <span className="snapshot-val">{item.healthScore}</span>
                        {healthDelta && healthDelta.label !== "0" && (
                          <small className={`snapshot-delta ${healthDelta.tone}`}>{healthDelta.label}</small>
                        )}
                      </td>
                      <td className="num">
                        <span className="snapshot-val">{item.clicks.toLocaleString()}</span>
                        {clicksDelta && clicksDelta.label !== "0" && (
                          <small className={`snapshot-delta ${clicksDelta.tone}`}>{clicksDelta.label}</small>
                        )}
                      </td>
                      <td className="num">{item.impressions.toLocaleString()}</td>
                      <td className="num">{item.sessions.toLocaleString()}</td>
                      <td className="num">{item.conversions.toLocaleString()}</td>
                      <td className="num">{item.anomalyCount}</td>
                      <td>
                        <button
                          type="button"
                          className="annotation-delete-btn"
                          aria-label={`Delete snapshot from ${item.rangeStart}`}
                          onClick={() => onDeleteSnapshot(item.id)}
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

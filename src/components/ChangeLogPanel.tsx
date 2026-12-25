import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangleIcon,
  CalendarIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  TrashIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from "./Brand";
import { EmptyStateIllustration } from "./WorkspaceVisuals";
import { evaluateAnnotationImpact } from "../lib/seo-intelligence.js";
import {
  calculateSeoActionDelta,
  findSeoTargetMetrics,
  validateSeoActionAfterWindow,
} from "../lib/seo-action-log.js";

export type SeoAnnotationCategory =
  | "title_meta"
  | "content_update"
  | "internal_links"
  | "technical_fix"
  | "other";

export type SeoAnnotationStatus = "planned" | "in_progress" | "done";
export type SeoOpportunityType = "striking_distance" | "ctr_review" | "page_visibility";
export type SeoTargetKind = "query" | "page";
export type SeoActionMetrics = { clicks: number; impressions: number; ctr: number; position: number };
export type SeoActionBaseline = SeoActionMetrics & { rangeStart: string; rangeEnd: string };
export type SeoAnnotationMeasurement = {
  id: string;
  annotationId: string;
  rangeStart: string;
  rangeEnd: string;
  metrics: SeoActionMetrics;
  createdAt: string;
};
export type SeoOpportunityContext = {
  id: string;
  type: SeoOpportunityType;
  targetKind: SeoTargetKind;
  sourceProperty: string;
  baselineRange: { startDate: string; endDate: string };
  baselineMetrics: SeoActionMetrics;
};

export type SeoAnnotation = {
  id: string;
  title: string;
  target: string;
  category: SeoAnnotationCategory;
  status: SeoAnnotationStatus;
  changeDate: string;
  notes: string;
  opportunityId?: string | null;
  opportunityType?: SeoOpportunityType | null;
  targetKind?: SeoTargetKind | null;
  sourceProperty?: string | null;
  baseline?: SeoActionBaseline | null;
  createdAt: string;
  updatedAt: string;
};

const CATEGORY_LABELS: Record<SeoAnnotationCategory, string> = {
  title_meta: "Title / Meta",
  content_update: "Content update",
  internal_links: "Internal links",
  technical_fix: "Technical fix",
  other: "Other",
};

const STATUS_LABELS: Record<SeoAnnotationStatus, string> = {
  planned: "Planned",
  in_progress: "In progress",
  done: "Done",
};

export function ChangeLogPanel({
  annotations,
  dailySeries,
  saving,
  error,
  prefill,
  onClearPrefill,
  onCreate,
  onUpdateStatus,
  onDelete,
  measurements,
  currentReport,
  savingMeasurementId,
  measurementError,
  onSaveMeasurement,
}: {
  annotations: SeoAnnotation[];
  dailySeries: Array<{ date: string; clicks: number; impressions: number }>;
  saving: boolean;
  error: string;
  prefill: { title: string; target: string; category: SeoAnnotationCategory; notes: string; opportunity?: SeoOpportunityContext | null } | null;
  onClearPrefill: () => void;
  onCreate: (payload: {
    title: string;
    target: string;
    category: SeoAnnotationCategory;
    status: SeoAnnotationStatus;
    changeDate: string;
    notes: string;
    opportunityId?: string;
    opportunityType?: SeoOpportunityType;
    targetKind?: SeoTargetKind;
    sourceProperty?: string;
    baseline?: SeoActionBaseline;
  }) => Promise<boolean>;
  onUpdateStatus: (id: string, status: SeoAnnotationStatus) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  measurements: SeoAnnotationMeasurement[];
  currentReport: {
    siteUrl: string;
    range: { startDate: string; endDate: string };
    queries: Array<{ name: string; clicks: number; impressions: number; ctr: number; position: number }>;
    pages: Array<{ name: string; clicks: number; impressions: number; ctr: number; position: number }>;
  } | null;
  savingMeasurementId: string | null;
  measurementError: string;
  onSaveMeasurement: (annotationId: string, payload: {
    rangeStart: string;
    rangeEnd: string;
    sourceProperty: string;
    metrics: SeoActionMetrics;
  }) => Promise<boolean>;
}) {
  const today = new Date().toISOString().slice(0, 10);
  const [title, setTitle] = useState(prefill?.title || "");
  const [target, setTarget] = useState(prefill?.target || "");
  const [category, setCategory] = useState<SeoAnnotationCategory>(prefill?.category || "title_meta");
  const [status, setStatus] = useState<SeoAnnotationStatus>("done");
  const [changeDate, setChangeDate] = useState(today);
  const [notes, setNotes] = useState(prefill?.notes || "");
  const [opportunityContext, setOpportunityContext] = useState<SeoOpportunityContext | null>(prefill?.opportunity || null);
  const [formValidationError, setFormValidationError] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | SeoAnnotationStatus>("all");

  useEffect(() => {
    if (!prefill) return;
    setTitle(prefill.title);
    setTarget(prefill.target);
    setCategory(prefill.category);
    setNotes(prefill.notes);
    setOpportunityContext(prefill.opportunity || null);
    setChangeDate(today);
    setStatus("planned");
    setFormValidationError("");
    onClearPrefill();
  }, [prefill, onClearPrefill]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormValidationError("");
    const baseline = opportunityContext
      ? {
        rangeStart: opportunityContext.baselineRange.startDate,
        rangeEnd: opportunityContext.baselineRange.endDate,
        ...opportunityContext.baselineMetrics,
      }
      : undefined;
    if (opportunityContext && baseline && baseline.rangeEnd >= changeDate) {
      setFormValidationError("Choose a change date after the baseline report ends. The baseline must represent pre-change performance.");
      return;
    }
    const ok = await onCreate({
      title,
      target,
      category,
      status,
      changeDate,
      notes,
      ...(opportunityContext && baseline ? {
        opportunityId: opportunityContext.id,
        opportunityType: opportunityContext.type,
        targetKind: opportunityContext.targetKind,
        sourceProperty: opportunityContext.sourceProperty,
        baseline,
      } : {}),
    });
    if (ok) {
      setTitle("");
      setTarget("");
      setNotes("");
      setOpportunityContext(null);
      setStatus("done");
    }
  }

  const filtered = annotations.filter((item) =>
    statusFilter === "all" ? true : item.status === statusFilter,
  );

  const counts = {
    all: annotations.length,
    planned: annotations.filter((a) => a.status === "planned").length,
    in_progress: annotations.filter((a) => a.status === "in_progress").length,
    done: annotations.filter((a) => a.status === "done").length,
  };

  return (
    <div className="app-section-stack">
      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b><CalendarIcon /> Record an SEO change</b>
            <span>Log edits, link updates, or technical fixes to measure Before/After performance automatically once a report is loaded.</span>
          </div>
          <span>{annotations.length} logged</span>
        </div>

        <form className="annotation-form" onSubmit={handleSubmit}>
          <div className="annotation-form-grid">
            <label>
              <span>Change title</span>
              <input
                type="text"
                required
                maxLength={140}
                placeholder="e.g. Updated meta title to match search intent"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label>
              <span>Target URL or query</span>
              <input
                type="text"
                required
                maxLength={500}
                placeholder="e.g. /guides/seo-checklist or keyword"
                value={target}
                onChange={(event) => setTarget(event.target.value)}
              />
            </label>
          </div>

          <div className="annotation-form-row">
            <label>
              <span>Category</span>
              <div className="select-wrap">
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value as SeoAnnotationCategory)}
                >
                  {(Object.keys(CATEGORY_LABELS) as SeoAnnotationCategory[]).map((key) => (
                    <option key={key} value={key}>{CATEGORY_LABELS[key]}</option>
                  ))}
                </select>
                <ChevronDownIcon className="select-chevron" />
              </div>
            </label>

            <label>
              <span>Status</span>
              <div className="select-wrap">
                <select
                  value={status}
                  onChange={(event) => setStatus(event.target.value as SeoAnnotationStatus)}
                >
                  {(Object.keys(STATUS_LABELS) as SeoAnnotationStatus[]).map((key) => (
                    <option key={key} value={key}>{STATUS_LABELS[key]}</option>
                  ))}
                </select>
                <ChevronDownIcon className="select-chevron" />
              </div>
            </label>

            <label>
              <span>Change date</span>
              <input
                type="date"
                required
                value={changeDate}
                onChange={(event) => setChangeDate(event.target.value)}
              />
            </label>
          </div>

          <label>
            <span>Notes (optional)</span>
            <input
              type="text"
              maxLength={1000}
              placeholder="Hypothesis or summary of what changed…"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>

          {opportunityContext && (
            <div className="annotation-linked-baseline">
              <b>Opportunity baseline attached</b>
              <span>{opportunityContext.targetKind === "query" ? "Search query" : "Landing page"} · {opportunityContext.baselineRange.startDate} to {opportunityContext.baselineRange.endDate}</span>
              <span>{opportunityContext.baselineMetrics.clicks.toLocaleString()} clicks · {opportunityContext.baselineMetrics.impressions.toLocaleString()} impressions · {(opportunityContext.baselineMetrics.ctr * 100).toFixed(2)}% CTR · pos {opportunityContext.baselineMetrics.position.toFixed(1)}</span>
              <small>Choose a change date after this baseline period ends. Future measurements will use the same Google Search Console property.</small>
            </div>
          )}

          {formValidationError && <p className="integration-error auth-inline-alert" role="alert">{formValidationError}</p>}
          {error && (
            <p className="integration-error auth-inline-alert" role="alert">
              <AlertTriangleIcon />
              <span>{error}</span>
            </p>
          )}

          <div className="annotation-form-actions">
            <button className="button button-dark" type="submit" disabled={saving || !title.trim() || !target.trim()}>
              <CheckCircleIcon />
              <span>{saving ? "Saving…" : "Save change"}</span>
            </button>
          </div>
        </form>
      </section>

      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b>Action queue &amp; impact log</b>
            <span>Track the sitewide trend and, for linked opportunities, compare target-level Search Console snapshots.</span>
          </div>
          <div className="trend-metric-switch" role="group" aria-label="Filter changes by status">
            {(["all", "planned", "in_progress", "done"] as const).map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={statusFilter === key}
                onClick={() => setStatusFilter(key)}
              >
                {key === "all" ? `All (${counts.all})` : `${STATUS_LABELS[key]} (${counts[key]})`}
              </button>
            ))}
          </div>
        </div>

        {measurementError && <p className="integration-error auth-inline-alert" role="alert">{measurementError}</p>}
        {!filtered.length ? (
          <div className="annotation-empty">
            <EmptyStateIllustration variant="changelog" />
            <p>No changes recorded in this view yet. Log your first edit above or send an opportunity here from the Opportunities tab.</p>
          </div>
        ) : (
          <div className="annotation-list">
            {filtered.map((item) => {
              const impact = evaluateAnnotationImpact({ changeDate: item.changeDate, daily: dailySeries });
              const linkedMeasurements = measurements
                .filter((measurement) => measurement.annotationId === item.id)
                .sort((left, right) => right.rangeEnd.localeCompare(left.rangeEnd));
              const latestMeasurement = linkedMeasurements[0] || null;
              const targetMetrics = item.targetKind && currentReport
                ? findSeoTargetMetrics({
                  kind: item.targetKind,
                  target: item.target,
                  queries: currentReport.queries,
                  pages: currentReport.pages,
                })
                : null;
              const measurementEligibility = item.targetKind && item.baseline && currentReport
                ? validateSeoActionAfterWindow({
                  changeDate: item.changeDate,
                  range: currentReport.range,
                  baselineRange: { startDate: item.baseline.rangeStart, endDate: item.baseline.rangeEnd },
                  sourceProperty: item.sourceProperty || "",
                  currentProperty: currentReport.siteUrl,
                })
                : { eligible: false, reason: "no_report" };
              const actionDelta = item.baseline && latestMeasurement
                ? calculateSeoActionDelta(item.baseline, latestMeasurement.metrics)
                : null;
              return (
                <article className="annotation-card" key={item.id}>
                  <div className="annotation-card-head">
                    <div>
                      <div className="annotation-meta-line">
                        <span className="annotation-category">{CATEGORY_LABELS[item.category]}</span>
                        <span>·</span>
                        <span className="mono-target">{item.changeDate}</span>
                      </div>
                      <h3>{item.title}</h3>
                      <small className="mono-target">{item.target}</small>
                    </div>
                    <div className="annotation-card-controls">
                      <div className="select-wrap">
                        <select
                          aria-label={`Status for ${item.title}`}
                          value={item.status}
                          onChange={(event) => onUpdateStatus(item.id, event.target.value as SeoAnnotationStatus)}
                        >
                          {(Object.keys(STATUS_LABELS) as SeoAnnotationStatus[]).map((key) => (
                            <option key={key} value={key}>{STATUS_LABELS[key]}</option>
                          ))}
                        </select>
                        <ChevronDownIcon className="select-chevron" />
                      </div>
                      <button
                        type="button"
                        className="annotation-delete-btn"
                        aria-label={`Delete ${item.title}`}
                        onClick={() => onDelete(item.id)}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  </div>

                  {item.opportunityId && item.baseline && (
                    <section className="annotation-target-impact" aria-label="Target-level opportunity measurements">
                      <div className="annotation-target-impact-heading">
                        <b>Linked {item.targetKind === "query" ? "query" : "page"} opportunity</b>
                        <span>Baseline: {item.baseline.rangeStart} – {item.baseline.rangeEnd}</span>
                      </div>
                      <div className="annotation-target-metrics">
                        <div><small>Baseline clicks</small><b>{item.baseline.clicks.toLocaleString()}</b></div>
                        <div><small>Baseline impressions</small><b>{item.baseline.impressions.toLocaleString()}</b></div>
                        <div><small>Baseline CTR</small><b>{(item.baseline.ctr * 100).toFixed(2)}%</b></div>
                        <div><small>Baseline position</small><b>{item.baseline.position.toFixed(1)}</b></div>
                      </div>
                      {latestMeasurement && (
                        <>
                          <div className="annotation-target-impact-heading">
                            <b>Latest after snapshot</b>
                            <span>{latestMeasurement.rangeStart} – {latestMeasurement.rangeEnd}</span>
                          </div>
                          <div className="annotation-target-metrics">
                            <div><small>Clicks</small><b>{latestMeasurement.metrics.clicks.toLocaleString()}</b></div>
                            <div><small>Impressions</small><b>{latestMeasurement.metrics.impressions.toLocaleString()}</b></div>
                            <div><small>CTR</small><b>{(latestMeasurement.metrics.ctr * 100).toFixed(2)}%</b></div>
                            <div><small>Position</small><b>{latestMeasurement.metrics.position.toFixed(1)}</b></div>
                          </div>
                          {actionDelta && (
                            <div className="annotation-target-delta">
                              <span className={actionDelta.clicks >= 0 ? "impact-positive" : "impact-negative"}>
                                {actionDelta.clicks >= 0 ? "+" : ""}{actionDelta.clicks.toLocaleString()} clicks
                                {actionDelta.clicksPercent !== null ? ` (${actionDelta.clicksPercent >= 0 ? "+" : ""}${(actionDelta.clicksPercent * 100).toFixed(1)}%)` : ""}
                              </span>
                              <span>{actionDelta.ctrPoints >= 0 ? "+" : ""}{actionDelta.ctrPoints.toFixed(2)} CTR points</span>
                              <span>{actionDelta.position > 0 ? "+" : ""}{actionDelta.position.toFixed(1)} position (lower is better)</span>
                            </div>
                          )}
                        </>
                      )}
                      {linkedMeasurements.length > 1 && (
                        <div className="annotation-measurement-history">
                          {linkedMeasurements.slice(1).map((measurement) => (
                            <span key={measurement.id}>
                              {measurement.rangeStart} – {measurement.rangeEnd}: {measurement.metrics.clicks.toLocaleString()} clicks · {(measurement.metrics.ctr * 100).toFixed(2)}% CTR · pos {measurement.metrics.position.toFixed(1)}
                            </span>
                          ))}
                        </div>
                      )}
                      {measurementEligibility.eligible && targetMetrics ? (
                        <button
                          type="button"
                          className="auth-secondary annotation-measure-btn"
                          disabled={savingMeasurementId === item.id}
                          onClick={() => onSaveMeasurement(item.id, {
                            rangeStart: currentReport!.range.startDate,
                            rangeEnd: currentReport!.range.endDate,
                            sourceProperty: currentReport!.siteUrl,
                            metrics: targetMetrics,
                          })}
                        >
                          <CheckCircleIcon />
                          <span>{savingMeasurementId === item.id ? "Capturing…" : "Capture after snapshot"}</span>
                        </button>
                      ) : (
                        <p className="annotation-measurement-note">
                          {!currentReport
                            ? "Load a report for the same Search Console property to measure this target."
                            : measurementEligibility.reason === "different_property"
                              ? "Switch to the same Search Console property used for the baseline."
                              : measurementEligibility.reason === "after_window_not_complete"
                                ? "The selected report includes a day that is not complete yet. Choose a completed date range."
                                : !measurementEligibility.eligible
                                  ? "For an after snapshot, choose a report window of at least 3 completed days that starts strictly after the change date."
                                  : "This exact query/page is not present in the report's bounded rows. No zero-performance result is inferred."}
                        </p>
                      )}
                      <small className="annotation-measurement-disclaimer">Observed Search Console movement is not proof the logged change caused it.</small>
                    </section>
                  )}

                  {item.notes && <p className="annotation-notes">{item.notes}</p>}

                  {impact.status === "ready" && impact.before && impact.after && impact.delta ? (
                    <>
                      <div className="annotation-impact-heading">Sitewide context (not target-level attribution)</div>
                      <div className="annotation-impact-grid">
                      <div>
                        <small>Before ({impact.windowDays}d)</small>
                        <b>{impact.before.clicks.toLocaleString()} clicks</b>
                        <span>{impact.before.impressions.toLocaleString()} impr. · {(impact.before.ctr * 100).toFixed(1)}% CTR</span>
                      </div>
                      <div>
                        <small>After ({impact.windowDays}d)</small>
                        <b>{impact.after.clicks.toLocaleString()} clicks</b>
                        <span>{impact.after.impressions.toLocaleString()} impr. · {(impact.after.ctr * 100).toFixed(1)}% CTR</span>
                      </div>
                      <div>
                        <small>Measured shift</small>
                        <b className={impact.delta.clicks >= 0 ? "impact-positive" : "impact-negative"}>
                          {impact.delta.clicks >= 0 ? <TrendingUpIcon /> : <TrendingDownIcon />}
                          <span>
                            {impact.delta.clicks >= 0 ? "+" : ""}
                            {impact.delta.clicks.toLocaleString()} clicks
                            {impact.delta.clicksPercent !== null
                              ? ` (${impact.delta.clicksPercent >= 0 ? "+" : ""}${(impact.delta.clicksPercent * 100).toFixed(1)}%)`
                              : ""}
                          </span>
                        </b>
                        <span>
                          {impact.delta.ctrPoints >= 0 ? "+" : ""}
                          {impact.delta.ctrPoints.toFixed(2)} pts CTR
                        </span>
                      </div>
                      </div>
                    </>
                  ) : (
                    <div className="annotation-impact-note">
                      {impact.status === "pending_after"
                        ? "Waiting for at least 3 completed days after this change date inside the loaded report."
                        : "Load a live Search Console report covering at least 3 days before and 3 days after this date to measure impact."}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const MIN_AFTER_DAYS = 3;

function validDate(value) {
  if (typeof value !== "string" || !DATE_ONLY.test(value)) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function normalizeSeoTarget(kind, value) {
  const raw = String(value || "").trim();
  if (!raw) return "";

  if (kind === "query") {
    return raw.toLowerCase().replace(/\s+/g, " ");
  }

  if (kind !== "page") return "";

  try {
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    url.hash = "";
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString().replace(/\/$/, url.pathname === "/" ? "/" : "");
  } catch {
    return "";
  }
}

/**
 * Returns the exact query/page row for an action target.
 * Missing rows stay missing; they are never converted to zero-performance metrics.
 */
export function findSeoTargetMetrics({ kind, target, queries = [], pages = [] } = {}) {
  const normalizedTarget = normalizeSeoTarget(kind, target);
  if (!normalizedTarget) return null;

  const rows = kind === "page" ? pages : kind === "query" ? queries : [];
  const match = (Array.isArray(rows) ? rows : []).find((row) =>
    normalizeSeoTarget(kind, row?.name) === normalizedTarget,
  );
  if (!match) return null;

  const clicks = Number(match.clicks);
  const impressions = Number(match.impressions);
  const ctr = Number(match.ctr);
  const position = Number(match.position);
  if (![clicks, impressions, ctr, position].every(Number.isFinite)
    || clicks < 0 || impressions <= 0 || ctr < 0 || ctr > 1 || position < 0) {
    return null;
  }

  return { clicks, impressions, ctr, position };
}

export function validateSeoActionBaseline({ changeDate, range } = {}) {
  if (!validDate(changeDate) || !validDate(range?.startDate) || !validDate(range?.endDate)) {
    return { valid: false, reason: "invalid_date_range" };
  }
  if (range.startDate > range.endDate || range.endDate >= changeDate) {
    return { valid: false, reason: "baseline_must_end_before_change" };
  }
  const days = Math.floor((Date.parse(range.endDate + "T00:00:00Z") - Date.parse(range.startDate + "T00:00:00Z")) / DAY_MS) + 1;
  if (days < MIN_AFTER_DAYS) return { valid: false, reason: "baseline_window_too_short" };
  return { valid: true };
}

export function validateSeoActionAfterWindow({
  changeDate,
  range,
  baselineRange,
  sourceProperty,
  currentProperty,
  now = new Date(),
} = {}) {
  if (!validDate(changeDate) || !validDate(range?.startDate) || !validDate(range?.endDate)) {
    return { eligible: false, reason: "invalid_date_range" };
  }
  if (!sourceProperty || sourceProperty !== currentProperty) {
    return { eligible: false, reason: "different_property" };
  }
  if (range.startDate > range.endDate || range.startDate <= changeDate) {
    return { eligible: false, reason: "after_window_must_start_after_change" };
  }
  const days = Math.floor((Date.parse(range.endDate + "T00:00:00Z") - Date.parse(range.startDate + "T00:00:00Z")) / DAY_MS) + 1;
  if (days < MIN_AFTER_DAYS) return { eligible: false, reason: "after_window_too_short" };
  if (!validDate(baselineRange?.startDate) || !validDate(baselineRange?.endDate)
    || baselineRange.startDate > baselineRange.endDate) {
    return { eligible: false, reason: "invalid_baseline_window" };
  }
  const baselineDays = Math.floor((Date.parse(baselineRange.endDate + "T00:00:00Z") - Date.parse(baselineRange.startDate + "T00:00:00Z")) / DAY_MS) + 1;
  if (days !== baselineDays) return { eligible: false, reason: "measurement_window_length_mismatch" };

  const today = new Date(now);
  if (!Number.isFinite(today.getTime())) return { eligible: false, reason: "invalid_current_date" };
  today.setUTCHours(0, 0, 0, 0);
  const latestCompletedDay = new Date(today.getTime() - DAY_MS).toISOString().slice(0, 10);
  if (range.endDate > latestCompletedDay) {
    return { eligible: false, reason: "after_window_not_complete" };
  }

  return { eligible: true, days };
}

export function calculateSeoActionDelta(baseline, after) {
  if (!baseline || !after) return null;
  const keys = ["clicks", "impressions", "ctr", "position"];
  if (!keys.every((key) => Number.isFinite(Number(baseline[key])) && Number.isFinite(Number(after[key])))) {
    return null;
  }
  const clicksDelta = Number(after.clicks) - Number(baseline.clicks);
  const impressionsDelta = Number(after.impressions) - Number(baseline.impressions);
  const ctrDelta = Number(after.ctr) - Number(baseline.ctr);
  const positionDelta = Number(after.position) - Number(baseline.position);
  return {
    clicks: clicksDelta,
    clicksPercent: Number(baseline.clicks) > 0 ? clicksDelta / Number(baseline.clicks) : null,
    impressions: impressionsDelta,
    impressionsPercent: Number(baseline.impressions) > 0 ? impressionsDelta / Number(baseline.impressions) : null,
    ctrPoints: ctrDelta * 100,
    position: positionDelta,
  };
}

const DATE_ONLY = /^\\d{4}-\\d{2}-\\d{2}$/;
const COMPACT_DATE = /^(\\d{4})(\\d{2})(\\d{2})$/;

function normalizeDate(value) {
  const raw = String(value || "");
  const compact = raw.match(COMPACT_DATE);
  const date = compact ? `${compact[1]}-${compact[2]}-${compact[3]}` : raw;
  if (!DATE_ONLY.test(date)) return null;
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) return null;
  return date;
}

function addRows(target, rows, field) {
  for (const row of Array.isArray(rows) ? rows : []) {
    const date = normalizeDate(row?.date);
    const value = Number(row?.[field]);
    if (!date || !Number.isFinite(value) || value < 0) continue;
    target.set(date, (target.get(date) || 0) + value);
  }
}

/**
 * Creates a complete, chronological daily series from Google date-dimension rows.
 * Missing dates are represented as zero because the source returned no row for them.
 */
export function buildDailyTrend({ range, searchConsoleDaily = [], analyticsDaily = [], metric = "clicks" } = {}) {
  const startDate = normalizeDate(range?.startDate);
  const endDate = normalizeDate(range?.endDate);
  if (!startDate || !endDate || startDate > endDate) return [];
  if (!["clicks", "impressions", "sessions"].includes(metric)) return [];

  const values = new Map();
  if (metric === "sessions") addRows(values, analyticsDaily, "sessions");
  else addRows(values, searchConsoleDaily, metric);

  const result = [];
  const cursor = Date.parse(`${startDate}T00:00:00Z`);
  const end = Date.parse(`${endDate}T00:00:00Z`);
  for (let day = cursor; day <= end; day += 86_400_000) {
    const date = new Date(day).toISOString().slice(0, 10);
    result.push({ date, value: values.get(date) || 0 });
  }
  return result;
}

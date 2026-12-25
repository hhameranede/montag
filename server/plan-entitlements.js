const PLAN_DEFINITIONS = {
  free: {
    key: "free",
    name: "Free",
    maxReportDays: 487,
    queryRows: 25,
    pageRows: 100,
    queryPageRows: 0,
    reportsPerMonth: 30,
    urlInspectionsPerMonth: 0,
    sitemapAuditsPerMonth: 0,
    features: {
      seoOpportunities: true,
      keywordCannibalization: false,
      contentDecay: false,
      queryDecay: false,
      csvExport: false,
      urlInspection: false,
      bulkUrlInspection: false,
      searchIntent: false,
      countryDeviceBreakdown: false,
      technicalSeoAudit: false,
    },
  },
  developer: {
    key: "developer",
    name: "Developer",
    maxReportDays: 487,
    queryRows: 1000,
    pageRows: 1000,
    queryPageRows: 5000,
    reportsPerMonth: 300,
    urlInspectionsPerMonth: 25,
    sitemapAuditsPerMonth: 5,
    features: {
      seoOpportunities: true,
      keywordCannibalization: true,
      contentDecay: true,
      queryDecay: true,
      csvExport: true,
      urlInspection: true,
      bulkUrlInspection: false,
      searchIntent: false,
      countryDeviceBreakdown: false,
      technicalSeoAudit: true,
    },
  },
  pro: {
    key: "pro",
    name: "Pro",
    maxReportDays: 487,
    queryRows: 25000,
    pageRows: 25000,
    queryPageRows: 25000,
    reportsPerMonth: 2000,
    urlInspectionsPerMonth: 500,
    sitemapAuditsPerMonth: 30,
    features: {
      seoOpportunities: true,
      keywordCannibalization: true,
      contentDecay: true,
      queryDecay: true,
      csvExport: true,
      urlInspection: true,
      bulkUrlInspection: true,
      searchIntent: true,
      countryDeviceBreakdown: true,
      technicalSeoAudit: true,
    },
  },
};

export function getPlanEntitlements(value) {
  const key = typeof value === "string" && Object.hasOwn(PLAN_DEFINITIONS, value) ? value : "free";
  const definition = PLAN_DEFINITIONS[key];
  return {
    key: definition.key,
    name: definition.name,
    maxReportDays: definition.maxReportDays,
    limits: {
      queryRows: definition.queryRows,
      pageRows: definition.pageRows,
      queryPageRows: definition.queryPageRows,
      reportsPerMonth: definition.reportsPerMonth,
      urlInspectionsPerMonth: definition.urlInspectionsPerMonth,
      sitemapAuditsPerMonth: definition.sitemapAuditsPerMonth,
    },
    features: { ...definition.features },
  };
}

export function utcMonthStart(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString().slice(0, 10);
}

export function utcNextMonth(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1)).toISOString();
}

export async function consumeMonthlyQuota(db, subjectHash, feature, limit, now = new Date()) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error("feature_not_in_plan");
  const timestamp = (now instanceof Date ? now : new Date(now)).toISOString();
  const periodStart = utcMonthStart(timestamp);
  const row = await db.prepare(
    `INSERT INTO plan_usage (subject_hash, feature, period_start, usage_count, updated_at, retention_expires_at)
     VALUES (?, ?, ?, 1, ?, NULL)
     ON CONFLICT(subject_hash, feature, period_start) DO UPDATE SET
       usage_count = plan_usage.usage_count + 1,
       updated_at = excluded.updated_at
     WHERE plan_usage.usage_count < ?
     RETURNING usage_count`,
  ).bind(subjectHash, feature, periodStart, timestamp, limit).first();
  if (!row) throw new Error("monthly_quota_exceeded");
  return {
    used: Number(row.usage_count),
    limit,
    remaining: Math.max(0, limit - Number(row.usage_count)),
    periodStart,
    resetsAt: utcNextMonth(timestamp),
  };
}

export async function readMonthlyQuota(db, subjectHash, feature, limit, now = new Date()) {
  const timestamp = (now instanceof Date ? now : new Date(now)).toISOString();
  const periodStart = utcMonthStart(timestamp);
  const row = await db.prepare(
    "SELECT usage_count FROM plan_usage WHERE subject_hash = ? AND feature = ? AND period_start = ? LIMIT 1",
  ).bind(subjectHash, feature, periodStart).first();
  const used = Number(row?.usage_count || 0);
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
    periodStart,
    resetsAt: utcNextMonth(timestamp),
  };
}

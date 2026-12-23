import { normalizeLandingPath } from "./page-attribution.js";
import { estimateOpportunityImpact } from "./seo-intelligence.js";

function safeNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

/**
 * Evaluates a tracked query or page target against the currently loaded Search Console rows.
 */
export function evaluateWatchlistTarget(entry, { queries = [], pages = [] } = {}) {
  const kind = entry?.kind === "page" ? "page" : "query";
  const rawTarget = String(entry?.target || "").trim();
  const targetPosition = Number.isFinite(Number(entry?.targetPosition)) && Number(entry?.targetPosition) >= 1
    ? Number(entry.targetPosition)
    : null;

  let match = null;
  if (kind === "page") {
    const normalized = normalizeLandingPath(rawTarget);
    match = (Array.isArray(pages) ? pages : []).find((row) => normalizeLandingPath(row?.name) === normalized) || null;
  } else {
    const needle = rawTarget.toLowerCase();
    match = (Array.isArray(queries) ? queries : []).find((row) => String(row?.name || "").trim().toLowerCase() === needle) || null;
  }

  if (!match) {
    return {
      matched: false,
      status: queries.length || pages.length ? "missing" : "no_report",
      clicks: null,
      impressions: null,
      ctr: null,
      position: null,
      positionGap: null,
    };
  }

  const position = safeNumber(match.position);
  const positionGap = targetPosition !== null ? Math.round((position - targetPosition) * 10) / 10 : null;
  let status = "tracking";
  if (targetPosition !== null) {
    if (position <= targetPosition) status = "goal_met";
    else if (position - targetPosition <= 3) status = "close";
    else status = "needs_push";
  }

  return {
    matched: true,
    status,
    clicks: safeNumber(match.clicks),
    impressions: safeNumber(match.impressions),
    ctr: safeNumber(match.ctr),
    position,
    positionGap,
  };
}

/**
 * Synthesizes a single ranked, deduplicated SEO action queue from all loaded signals.
 */
export function buildPrioritizedActionPlan({
  opportunities = [],
  pageAttribution = null,
  contentDecay = [],
  cannibalization = [],
  anomalies = [],
  propertyCtr = 0,
} = {}) {
  const items = [];
  const seenKeys = new Set();

  const pushUnique = (item) => {
    const key = `${item.source}:${item.target.toLowerCase()}`;
    if (!item.target || seenKeys.has(key)) return;
    seenKeys.add(key);
    items.push(item);
  };

  for (const anomaly of Array.isArray(anomalies) ? anomalies : []) {
    if (anomaly?.direction !== "drop") continue;
    const isCritical = anomaly.severity === "critical";
    pushUnique({
      id: `act-anom-${anomaly.id}`,
      source: "anomaly",
      sourceLabel: "Daily alert",
      priority: isCritical ? "high" : "medium",
      score: isCritical ? 95 : 72,
      title: `Investigate ${anomaly.metricLabel} drop (${anomaly.date})`,
      target: String(anomaly.metricLabel || ""),
      watchKind: "query",
      watchable: false,
      category: "technical_fix",
      reason: String(anomaly.summary || ""),
      nextStep: String(anomaly.nextStep || ""),
      estimatedExtraClicks: 0,
    });
  }

  for (const finding of Array.isArray(contentDecay) ? contentDecay : []) {
    const lostImpr = Math.max(0, safeNumber(finding?.previous?.impressions) - safeNumber(finding?.current?.impressions));
    const isStronger = finding?.signal === "stronger";
    pushUnique({
      id: `act-decay-${finding.id || finding.url}`,
      source: "decay",
      sourceLabel: "Content decay",
      priority: isStronger ? "high" : "medium",
      score: isStronger ? 88 : 66,
      title: "Recover declining landing page",
      target: String(finding.url || ""),
      watchKind: "page",
      watchable: true,
      category: "content_update",
      reason: String(finding.reason || `Lost ${lostImpr.toLocaleString()} impressions vs previous window.`),
      nextStep: String(finding.recommendation || "Refresh content depth, internal links, and title relevance."),
      estimatedExtraClicks: Math.max(0, Math.round((safeNumber(finding?.previous?.clicks) - safeNumber(finding?.current?.clicks)) * 0.6)),
    });
  }

  for (const row of Array.isArray(pageAttribution?.rows) ? pageAttribution.rows : []) {
    if (row?.signal !== "high_traffic_low_conv") continue;
    pushUnique({
      id: `act-attr-${row.path || row.url}`,
      source: "attribution",
      sourceLabel: "Conversion gap",
      priority: safeNumber(row.sessions) >= 100 ? "high" : "medium",
      score: safeNumber(row.sessions) >= 100 ? 84 : 68,
      title: "Improve landing page conversion rate",
      target: String(row.url || ""),
      watchKind: "page",
      watchable: true,
      category: "content_update",
      reason: `${safeNumber(row.sessions).toLocaleString()} organic sessions generated ${safeNumber(row.conversions)} conversions.`,
      nextStep: "Align page CTA, offer clarity, and above-the-fold intent with top driving queries.",
      estimatedExtraClicks: 0,
    });
  }

  for (const finding of Array.isArray(cannibalization) ? cannibalization : []) {
    const isStronger = finding?.signal === "stronger";
    pushUnique({
      id: `act-cannib-${finding.id || finding.query}`,
      source: "cannibalization",
      sourceLabel: "Keyword overlap",
      priority: isStronger ? "high" : "medium",
      score: isStronger ? 79 : 60,
      title: "Consolidate overlapping pages",
      target: String(finding.query || ""),
      watchKind: "query",
      watchable: true,
      category: "internal_links",
      reason: String(finding.reason || `${safeNumber(finding.pageCount)} pages competing for the same query.`),
      nextStep: String(finding.recommendation || "Clarify canonical target page and align internal link anchor text."),
      estimatedExtraClicks: 0,
    });
  }

  for (const opp of Array.isArray(opportunities) ? opportunities : []) {
    const impact = estimateOpportunityImpact(opp, propertyCtr);
    const baseScore = opp?.priority === "high" ? 75 : 52;
    const liftBonus = Math.min(20, Math.round(impact.estimatedExtraClicks / 10));
    pushUnique({
      id: `act-opp-${opp.id || opp.target}`,
      source: "opportunity",
      sourceLabel: String(opp.type || "opportunity").replaceAll("_", " "),
      priority: opp?.priority === "high" ? "high" : "medium",
      score: Math.min(99, baseScore + liftBonus),
      title: opp?.type === "ctr_review"
        ? "Rewrite title & meta description"
        : opp?.type === "striking_distance"
          ? "Push query onto page one"
          : "Expand page search visibility",
      target: String(opp.target || ""),
      watchKind: opp?.type === "page_visibility" ? "page" : "query",
      watchable: true,
      category: opp?.type === "ctr_review" ? "title_meta" : "content_update",
      reason: String(opp.reason || ""),
      nextStep: String(opp.nextStep || ""),
      estimatedExtraClicks: impact.estimatedExtraClicks,
    });
  }

  return items.sort((a, b) => b.score - a.score || b.estimatedExtraClicks - a.estimatedExtraClicks).slice(0, 30);
}

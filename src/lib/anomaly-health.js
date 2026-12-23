export const DEFAULT_ALERT_RULES = {
  clicksDropPercent: 25,
  impressionsDropPercent: 25,
  sessionsDropPercent: 30,
  minBaselineClicks: 10,
  minBaselineImpressions: 100,
};

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function safeNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function normalizeAlertRules(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  return {
    clicksDropPercent: clampInt(input.clicksDropPercent ?? input.clicks_drop_pct, 10, 90, DEFAULT_ALERT_RULES.clicksDropPercent),
    impressionsDropPercent: clampInt(input.impressionsDropPercent ?? input.impressions_drop_pct, 10, 90, DEFAULT_ALERT_RULES.impressionsDropPercent),
    sessionsDropPercent: clampInt(input.sessionsDropPercent ?? input.sessions_drop_pct, 10, 90, DEFAULT_ALERT_RULES.sessionsDropPercent),
    minBaselineClicks: clampInt(input.minBaselineClicks ?? input.min_baseline_clicks, 1, 10000, DEFAULT_ALERT_RULES.minBaselineClicks),
    minBaselineImpressions: clampInt(input.minBaselineImpressions ?? input.min_baseline_impressions, 10, 500000, DEFAULT_ALERT_RULES.minBaselineImpressions),
  };
}

function evaluateMetricSeries({ rows, metricKey, label, dropThresholdPct, minBaseline, nextStepDrop, nextStepSpike }) {
  const sorted = [...(Array.isArray(rows) ? rows : [])]
    .filter((row) => row && typeof row.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(row.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  const findings = [];
  if (sorted.length < 5) return { findings, evaluatedDays: 0 };

  let evaluatedDays = 0;
  const spikeThresholdRatio = Math.max(0.45, (dropThresholdPct / 100) * 1.4);
  const dropThresholdRatio = dropThresholdPct / 100;

  for (let i = 3; i < sorted.length; i += 1) {
    const windowRows = sorted.slice(Math.max(0, i - 7), i);
    const baseline = median(windowRows.map((row) => safeNumber(row[metricKey])));
    if (baseline < minBaseline) continue;

    evaluatedDays += 1;
    const current = safeNumber(sorted[i][metricKey]);
    const deltaRatio = (current - baseline) / baseline;

    if (deltaRatio <= -dropThresholdRatio) {
      const severity = deltaRatio <= -Math.min(0.85, dropThresholdRatio * 1.6) ? "critical" : "warning";
      findings.push({
        id: `${metricKey}-${sorted[i].date}-drop`,
        date: sorted[i].date,
        metric: metricKey,
        metricLabel: label,
        direction: "drop",
        severity,
        baseline: Math.round(baseline * 10) / 10,
        actual: current,
        deltaPercent: Math.round(deltaRatio * 1000) / 10,
        summary: `${label} dropped ${Math.abs(Math.round(deltaRatio * 100))}% below the prior rolling median (${Math.round(baseline).toLocaleString()} → ${current.toLocaleString()}).`,
        nextStep: nextStepDrop,
      });
    } else if (deltaRatio >= spikeThresholdRatio && current - baseline >= Math.max(5, minBaseline * 0.5)) {
      findings.push({
        id: `${metricKey}-${sorted[i].date}-spike`,
        date: sorted[i].date,
        metric: metricKey,
        metricLabel: label,
        direction: "spike",
        severity: "positive",
        baseline: Math.round(baseline * 10) / 10,
        actual: current,
        deltaPercent: Math.round(deltaRatio * 1000) / 10,
        summary: `${label} surged ${Math.round(deltaRatio * 100)}% above the prior rolling median (${Math.round(baseline).toLocaleString()} → ${current.toLocaleString()}).`,
        nextStep: nextStepSpike,
      });
    }
  }

  return { findings, evaluatedDays };
}

/**
 * Detects statistically meaningful daily drops and spikes using a rolling median baseline.
 */
export function detectDailyAnomalies({ searchConsoleDaily = [], analyticsDaily = [], rules } = {}) {
  const normalized = normalizeAlertRules(rules);

  const clicksEval = evaluateMetricSeries({
    rows: searchConsoleDaily,
    metricKey: "clicks",
    label: "Organic clicks",
    dropThresholdPct: normalized.clicksDropPercent,
    minBaseline: normalized.minBaselineClicks,
    nextStepDrop: "Check top query/page declines, recent deployments in Change log, and run a Technical SEO Audit.",
    nextStepSpike: "Identify the winning query or landing page and reinforce internal links to sustain momentum.",
  });

  const impressionsEval = evaluateMetricSeries({
    rows: searchConsoleDaily,
    metricKey: "impressions",
    label: "Search impressions",
    dropThresholdPct: normalized.impressionsDropPercent,
    minBaseline: normalized.minBaselineImpressions,
    nextStepDrop: "Review indexing status, sitemap warnings, and potential ranking shifts across core pages.",
    nextStepSpike: "Verify snippet CTR on the newly surging queries to capture more clicks from the added visibility.",
  });

  const sessionsEval = evaluateMetricSeries({
    rows: analyticsDaily,
    metricKey: "sessions",
    label: "GA4 sessions",
    dropThresholdPct: normalized.sessionsDropPercent,
    minBaseline: Math.max(10, normalized.minBaselineClicks),
    nextStepDrop: "Confirm GA4 tracking tags are firing cleanly and compare against Search Console clicks for the same date.",
    nextStepSpike: "Check landing page conversion rates to make sure the extra traffic is converting properly.",
  });

  const severityRank = { critical: 0, warning: 1, positive: 2 };
  const anomalies = [
    ...clicksEval.findings,
    ...impressionsEval.findings,
    ...sessionsEval.findings,
  ]
    .sort((a, b) => b.date.localeCompare(a.date) || severityRank[a.severity] - severityRank[b.severity])
    .slice(0, 30);

  return {
    anomalies,
    summary: {
      criticalCount: anomalies.filter((item) => item.severity === "critical").length,
      warningCount: anomalies.filter((item) => item.severity === "warning").length,
      positiveCount: anomalies.filter((item) => item.severity === "positive").length,
      evaluatedDays: Math.max(clicksEval.evaluatedDays, impressionsEval.evaluatedDays, sessionsEval.evaluatedDays),
    },
  };
}

/**
 * Computes a transparent, deterministic Organic Health Score (0-100) from real report signals.
 */
export function computeOrganicHealthScore({
  searchConsole = {},
  analytics = {},
  opportunities = [],
  pageAttribution = null,
  contentDecayCount = 0,
  queryDecayCount = 0,
  cannibalizationCount = 0,
  anomalySummary = null,
  nonBrandedClickShare = null,
} = {}) {
  const clicks = safeNumber(searchConsole.clicks);
  const impressions = safeNumber(searchConsole.impressions);
  const ctr = safeNumber(searchConsole.ctr);
  const engagementRate = safeNumber(analytics.engagementRate);

  // 1. Click-through efficiency (0-25)
  const ctrTarget = 0.04;
  const ctrScore = impressions === 0
    ? 12
    : Math.round(Math.min(25, (ctr / ctrTarget) * 20 + (clicks > 0 ? 5 : 0)));

  // 2. Stability & anomaly health (0-25)
  const criticalDrops = safeNumber(anomalySummary?.criticalCount);
  const warningDrops = safeNumber(anomalySummary?.warningCount);
  const totalDecay = safeNumber(contentDecayCount) + safeNumber(queryDecayCount);
  const stabilityPenalty = criticalDrops * 7 + warningDrops * 3 + Math.min(10, totalDecay * 2);
  const stabilityScore = Math.max(0, 25 - stabilityPenalty);

  // 3. Growth & opportunity cleanliness (0-20)
  const highOpps = Array.isArray(opportunities) ? opportunities.filter((item) => item?.priority === "high").length : 0;
  const cannibPenalty = Math.min(6, safeNumber(cannibalizationCount) * 2);
  const hygieneScore = Math.max(0, 20 - Math.min(12, highOpps * 2) - cannibPenalty);

  // 4. Engagement & conversion attribution (0-15)
  const matchedPages = safeNumber(pageAttribution?.summary?.matchedPages);
  const totalConversions = safeNumber(pageAttribution?.summary?.totalConversions);
  const engPoints = Math.min(9, Math.round(engagementRate * 14));
  const attrPoints = matchedPages > 0 ? (totalConversions > 0 ? 6 : 3) : 2;
  const conversionScore = Math.min(15, engPoints + attrPoints);

  // 5. Discovery / Non-branded mix (0-15)
  const discoveryScore = nonBrandedClickShare === null || nonBrandedClickShare === undefined
    ? 10
    : Math.round(Math.min(15, Math.max(3, safeNumber(nonBrandedClickShare) * 15)));

  const score = Math.max(0, Math.min(100, ctrScore + stabilityScore + hygieneScore + conversionScore + discoveryScore));
  const grade = score >= 82 ? "Strong" : score >= 65 ? "Healthy" : score >= 45 ? "Needs attention" : "At risk";

  return {
    score,
    grade,
    factors: [
      {
        key: "ctr_efficiency",
        label: "CTR efficiency",
        score: ctrScore,
        maxScore: 25,
        detail: `${(ctr * 100).toFixed(1)}% average CTR across ${impressions.toLocaleString()} impressions.`,
      },
      {
        key: "stability",
        label: "Traffic stability",
        score: stabilityScore,
        maxScore: 25,
        detail: `${criticalDrops} critical alerts, ${warningDrops} warnings, ${totalDecay} decay signals.`,
      },
      {
        key: "hygiene",
        label: "Opportunity hygiene",
        score: hygieneScore,
        maxScore: 20,
        detail: `${highOpps} high-priority opportunities and ${safeNumber(cannibalizationCount)} overlap flags.`,
      },
      {
        key: "conversion",
        label: "Engagement & attribution",
        score: conversionScore,
        maxScore: 15,
        detail: `${(engagementRate * 100).toFixed(0)}% engagement · ${matchedPages} matched landing pages.`,
      },
      {
        key: "discovery",
        label: "Non-branded discovery",
        score: discoveryScore,
        maxScore: 15,
        detail: nonBrandedClickShare === null || nonBrandedClickShare === undefined
          ? "Add brand terms in Queries to score non-branded reach."
          : `${Math.round(safeNumber(nonBrandedClickShare) * 100)}% of clicks from non-branded searches.`,
      },
    ],
  };
}

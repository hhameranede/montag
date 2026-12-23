const MIN_BASELINE_IMPRESSIONS = 100;
const MIN_BASELINE_CLICKS = 10;
const MAX_RESULTS = 10;

function metric(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function rowsByQuery(rows) {
  const queries = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const query = String(row?.keys?.[0] || row?.name || "").trim();
    if (!query) continue;
    const previous = queries.get(query) || { clicks: 0, impressions: 0, positionWeighted: 0 };
    const impressions = metric(row?.impressions);
    previous.clicks += metric(row?.clicks);
    previous.impressions += impressions;
    previous.positionWeighted += metric(row?.position) * impressions;
    queries.set(query, previous);
  }
  return queries;
}

/**
 * Flags material query-level declines between equal-length reporting periods.
 * Only queries present in both bounded top-query datasets are compared.
 */
export function detectSearchQueryDeclines(currentRows, previousRows) {
  const current = rowsByQuery(currentRows);
  const previous = rowsByQuery(previousRows);
  const findings = [];

  for (const [query, baseline] of previous) {
    const latest = current.get(query);
    if (!latest || baseline.impressions < MIN_BASELINE_IMPRESSIONS) continue;

    const impressionDrop = baseline.impressions - latest.impressions;
    const impressionDropRate = impressionDrop / baseline.impressions;
    const clickDrop = baseline.clicks - latest.clicks;
    const clickDropRate = baseline.clicks ? clickDrop / baseline.clicks : 0;
    const baselinePosition = baseline.impressions ? baseline.positionWeighted / baseline.impressions : 0;
    const currentPosition = latest.impressions ? latest.positionWeighted / latest.impressions : 0;
    const positionWorsening = latest.impressions > 0 ? currentPosition - baselinePosition : 0;

    const impressionsDeclined = impressionDrop >= 50 && impressionDropRate >= 0.3;
    const clicksDeclined = baseline.clicks >= MIN_BASELINE_CLICKS && clickDrop >= 5 && clickDropRate >= 0.3;
    const positionDeclined = latest.impressions >= 50 && positionWorsening >= 3;
    if (!impressionsDeclined && !clicksDeclined && !positionDeclined) continue;

    findings.push({
      id: `query-decline:${query}`,
      query,
      signal: impressionsDeclined && clicksDeclined ? "stronger" : "review",
      previous: { clicks: baseline.clicks, impressions: baseline.impressions, position: baselinePosition },
      current: { clicks: latest.clicks, impressions: latest.impressions, position: currentPosition },
      changes: {
        clicksPercent: baseline.clicks ? (latest.clicks - baseline.clicks) / baseline.clicks : null,
        impressionsPercent: (latest.impressions - baseline.impressions) / baseline.impressions,
        positionDelta: latest.impressions > 0 ? positionWorsening : null,
      },
      reason: [
        impressionsDeclined ? "Impressions fell by at least 30% and 50 impressions." : null,
        clicksDeclined ? "Clicks fell by at least 30% and 5 clicks." : null,
        positionDeclined ? "Average position worsened by at least 3 places." : null,
      ].filter(Boolean).join(" "),
      recommendation: "Review the page currently serving this query, search intent, SERP changes and seasonality before changing content.",
    });
  }

  return findings
    .sort((a, b) => (a.signal === "stronger" ? 0 : 1) - (b.signal === "stronger" ? 0 : 1)
      || (a.changes.impressionsPercent ?? 0) - (b.changes.impressionsPercent ?? 0)
      || a.query.localeCompare(b.query))
    .slice(0, MAX_RESULTS);
}

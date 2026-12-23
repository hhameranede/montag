const MIN_QUERY_IMPRESSIONS = 100;
const MIN_PAGE_IMPRESSIONS = 250;
const MAX_OPPORTUNITIES = 12;

function metric(row, key) {
  const value = Number(row?.[key]);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function normalizeRows(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => ({
      name: String(row?.name || "").trim(),
      clicks: metric(row, "clicks"),
      impressions: metric(row, "impressions"),
      ctr: metric(row, "ctr"),
      position: metric(row, "position"),
    }))
    .filter((row) => row.name && row.impressions > 0);
}

function priorityFor(impressions, position) {
  return impressions >= 1000 && position <= 10 ? "high" : "medium";
}

/**
 * Generates explainable opportunities from the connected property's own GSC data.
 * Thresholds are product heuristics, not industry benchmarks or traffic forecasts.
 */
export function generateSeoOpportunities({ queries, pages, overallCtr = 0 }) {
  const safeOverallCtr = Number.isFinite(Number(overallCtr)) && Number(overallCtr) > 0
    ? Number(overallCtr)
    : 0;
  const opportunities = [];

  for (const row of normalizeRows(queries)) {
    if (row.impressions >= MIN_QUERY_IMPRESSIONS && row.position >= 4 && row.position <= 20) {
      opportunities.push({
        id: `query-position:${row.name}`,
        type: "striking_distance",
        priority: priorityFor(row.impressions, row.position),
        target: row.name,
        evidence: { clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position },
        reason: "This query already receives impressions and has an average position between 4 and 20.",
        nextStep: "Review the page serving this query and improve its relevance, depth, and internal links.",
      });
    }

    if (
      safeOverallCtr > 0 &&
      row.impressions >= MIN_QUERY_IMPRESSIONS &&
      row.position >= 1 &&
      row.position <= 10 &&
      row.ctr < safeOverallCtr * 0.7
    ) {
      opportunities.push({
        id: `query-ctr:${row.name}`,
        type: "ctr_review",
        priority: priorityFor(row.impressions, row.position),
        target: row.name,
        evidence: {
          clicks: row.clicks,
          impressions: row.impressions,
          ctr: row.ctr,
          position: row.position,
          propertyCtr: safeOverallCtr,
        },
        reason: "This query's CTR is at least 30% below the connected property's overall CTR.",
        nextStep: "Inspect the matching result title and description, and confirm they reflect the search intent.",
      });
    }
  }

  for (const row of normalizeRows(pages)) {
    if (row.impressions >= MIN_PAGE_IMPRESSIONS && row.position >= 4 && row.position <= 20) {
      opportunities.push({
        id: `page-position:${row.name}`,
        type: "page_visibility",
        priority: priorityFor(row.impressions, row.position),
        target: row.name,
        evidence: { clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position },
        reason: "This page has meaningful search visibility but its average position is between 4 and 20.",
        nextStep: "Review the page's primary topic, on-page coverage, and internal links before editing.",
      });
    }
  }

  const priorityRank = { high: 0, medium: 1 };
  return opportunities
    .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority]
      || b.evidence.impressions - a.evidence.impressions
      || a.target.localeCompare(b.target))
    .slice(0, MAX_OPPORTUNITIES);
}

const MIN_QUERY_IMPRESSIONS = 100;
const MIN_PAGE_IMPRESSIONS = 20;
const MAX_RESULTS = 10;

function finiteMetric(value) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
}

function cleanPageUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  try {
    const url = new URL(raw);
    url.hash = "";
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, "");
    return url.toString();
  } catch {
    return raw;
  }
}

/**
 * Flags potential query cannibalization when GSC reports multiple landing pages
 * for the same query. This is a review signal, not proof of a ranking conflict.
 */
export function detectKeywordCannibalization(rows) {
  const grouped = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const query = String(row?.keys?.[0] || row?.query || "").trim();
    const page = cleanPageUrl(row?.keys?.[1] || row?.page || "");
    const impressions = finiteMetric(row?.impressions);
    if (!query || !page || impressions < MIN_PAGE_IMPRESSIONS) continue;
    const current = grouped.get(query) || new Map();
    const previous = current.get(page) || { clicks: 0, impressions: 0, positionWeighted: 0 };
    previous.clicks += finiteMetric(row?.clicks);
    previous.impressions += impressions;
    previous.positionWeighted += finiteMetric(row?.position) * impressions;
    current.set(page, previous);
    grouped.set(query, current);
  }

  const results = [];
  for (const [query, pages] of grouped) {
    const pageRows = [...pages.entries()].map(([url, metrics]) => ({
      url,
      clicks: metrics.clicks,
      impressions: metrics.impressions,
      ctr: metrics.impressions ? metrics.clicks / metrics.impressions : 0,
      position: metrics.impressions ? metrics.positionWeighted / metrics.impressions : 0,
    })).sort((a, b) => b.impressions - a.impressions || a.url.localeCompare(b.url));
    const totalImpressions = pageRows.reduce((sum, page) => sum + page.impressions, 0);
    if (pageRows.length < 2 || totalImpressions < MIN_QUERY_IMPRESSIONS) continue;

    const topShare = pageRows[0].impressions / totalImpressions;
    const secondShare = pageRows[1].impressions / totalImpressions;
    const splitSignal = secondShare >= 0.2;
    results.push({
      id: `cannibalization:${query}`,
      query,
      totalImpressions,
      totalClicks: pageRows.reduce((sum, page) => sum + page.clicks, 0),
      pageCount: pageRows.length,
      signal: splitSignal ? "stronger" : "review",
      reason: splitSignal
        ? "Multiple landing pages each receive a meaningful share of impressions for this query."
        : "More than one landing page appears for this query, but one page receives most impressions.",
      pages: pageRows.slice(0, 5),
      distribution: { leadingPageShare: topShare, secondPageShare: secondShare },
      recommendation: "Review search intent and page purpose. Consolidate only if the pages genuinely duplicate the same intent; otherwise differentiate their topics and internal links.",
    });
  }

  const rank = { stronger: 0, review: 1 };
  return results
    .sort((a, b) => rank[a.signal] - rank[b.signal]
      || b.totalImpressions - a.totalImpressions
      || a.query.localeCompare(b.query))
    .slice(0, MAX_RESULTS);
}

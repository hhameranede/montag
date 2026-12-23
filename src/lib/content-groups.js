import { normalizeLandingPath } from "./page-attribution.js";

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "your", "you", "are", "was", "were",
  "what", "when", "where", "which", "who", "how", "why", "can", "will", "into", "about",
  "more", "than", "then", "also", "have", "has", "had", "not", "but", "our", "out", "all",
  "best", "top", "new", "free", "online", "near", "guide", "tips", "tool", "tools", "app",
  "use", "using", "get", "make", "ways", "list", "vs", "or", "in", "on", "at", "to", "of",
]);

function safeNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

/**
 * Extracts a clean top-level directory group from a URL or path.
 */
export function extractContentGroup(raw) {
  const pathname = normalizeLandingPath(raw);
  if (!pathname || pathname === "/") return "/";
  const firstSegment = pathname.split("/").filter(Boolean)[0];
  return firstSegment ? `/${firstSegment}/` : "/";
}

/**
 * Aggregates Search Console pages + optional GA4 attribution by top-level directory.
 */
export function buildContentGroups({ pages = [], pageAttribution = null } = {}) {
  const attrMap = new Map();
  if (Array.isArray(pageAttribution?.rows)) {
    for (const row of pageAttribution.rows) {
      if (row?.url) attrMap.set(row.url, row);
    }
  }

  const groups = new Map();
  for (const page of Array.isArray(pages) ? pages : []) {
    const url = String(page?.name || "").trim();
    if (!url) continue;
    const key = extractContentGroup(url);
    const clicks = safeNumber(page?.clicks);
    const impressions = safeNumber(page?.impressions);
    const position = safeNumber(page?.position);
    const attr = attrMap.get(url);

    const prev = groups.get(key) || {
      group: key,
      pageCount: 0,
      clicks: 0,
      impressions: 0,
      positionWeight: 0,
      sessions: 0,
      conversions: 0,
      matchedPages: 0,
    };

    prev.pageCount += 1;
    prev.clicks += clicks;
    prev.impressions += impressions;
    prev.positionWeight += position * Math.max(1, impressions);
    if (attr && attr.matched) {
      prev.matchedPages += 1;
      prev.sessions += safeNumber(attr.sessions);
      prev.conversions += safeNumber(attr.conversions);
    }
    groups.set(key, prev);
  }

  return [...groups.values()]
    .map((entry) => ({
      group: entry.group,
      pageCount: entry.pageCount,
      clicks: entry.clicks,
      impressions: entry.impressions,
      ctr: entry.impressions > 0 ? entry.clicks / entry.impressions : 0,
      averagePosition: entry.positionWeight / Math.max(1, entry.impressions || entry.pageCount),
      sessions: entry.matchedPages > 0 ? entry.sessions : null,
      conversions: entry.matchedPages > 0 ? entry.conversions : null,
      conversionRate: entry.matchedPages > 0 && entry.sessions > 0 ? entry.conversions / entry.sessions : null,
    }))
    .sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);
}

function tokenizeQuery(query) {
  return String(query || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, " ")
    .split(/\s+/)
    .map((token) => token.replace(/^-+|-+$/g, ""))
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

/**
 * Clusters queries deterministically by their most prevalent meaningful topic token.
 */
export function buildKeywordClusters({ queries = [], maxClusters = 12 } = {}) {
  const cleanQueries = (Array.isArray(queries) ? queries : [])
    .filter((row) => row && typeof row.name === "string" && row.name.trim())
    .map((row) => ({
      name: row.name.trim(),
      clicks: safeNumber(row.clicks),
      impressions: safeNumber(row.impressions),
      ctr: safeNumber(row.ctr),
      position: safeNumber(row.position),
      tokens: tokenizeQuery(row.name),
    }));

  const tokenFreq = new Map();
  for (const q of cleanQueries) {
    for (const token of new Set(q.tokens)) {
      tokenFreq.set(token, (tokenFreq.get(token) || 0) + 1);
    }
  }

  const buckets = new Map();
  for (const q of cleanQueries) {
    let bestToken = "other";
    let bestScore = 0;
    for (const token of new Set(q.tokens)) {
      const freq = tokenFreq.get(token) || 0;
      if (freq > bestScore || (freq === bestScore && token.length > bestToken.length)) {
        bestToken = token;
        bestScore = freq;
      }
    }
    if (bestScore < 2) bestToken = q.tokens[0] || "general";

    const prev = buckets.get(bestToken) || {
      topic: bestToken,
      queries: [],
      clicks: 0,
      impressions: 0,
      positionWeight: 0,
    };
    prev.queries.push(q);
    prev.clicks += q.clicks;
    prev.impressions += q.impressions;
    prev.positionWeight += q.position * Math.max(1, q.impressions);
    buckets.set(bestToken, prev);
  }

  return [...buckets.values()]
    .map((entry) => ({
      topic: entry.topic,
      queryCount: entry.queries.length,
      clicks: entry.clicks,
      impressions: entry.impressions,
      ctr: entry.impressions > 0 ? entry.clicks / entry.impressions : 0,
      averagePosition: entry.positionWeight / Math.max(1, entry.impressions || entry.queries.length),
      examples: entry.queries
        .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks)
        .slice(0, 3)
        .map((q) => q.name),
    }))
    .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks)
    .slice(0, Math.max(1, Math.min(30, maxClusters)));
}

/**
 * Compares two equal-order halves of a daily series (or explicit current vs previous arrays)
 * to compute totals, deltas, and aligned overlay points.
 */
export function buildPeriodComparison({ current = [], previous = [], metric = "clicks" } = {}) {
  const sumMetric = (rows) => rows.reduce((sum, row) => sum + safeNumber(row?.[metric]), 0);
  const currentTotal = sumMetric(current);
  const previousTotal = sumMetric(previous);
  const delta = currentTotal - previousTotal;
  const deltaPercent = previousTotal > 0 ? delta / previousTotal : null;
  const length = Math.max(current.length, previous.length);

  const aligned = [];
  for (let i = 0; i < length; i += 1) {
    aligned.push({
      index: i,
      date: current[i]?.date || previous[i]?.date || "",
      current: current[i] ? safeNumber(current[i][metric]) : 0,
      previous: previous[i] ? safeNumber(previous[i][metric]) : 0,
    });
  }

  return {
    metric,
    currentTotal,
    previousTotal,
    delta,
    deltaPercent,
    aligned,
  };
}

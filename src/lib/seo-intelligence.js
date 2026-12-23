const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_BRAND_TERMS = 50;
const MAX_BRAND_TERM_LENGTH = 80;
const DEFAULT_IMPACT_MAX_WINDOW = 28;
const MIN_WINDOW_DAYS = 3;

function safeNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

function normalizeDate(value) {
  const raw = String(value || "").trim();
  if (!DATE_ONLY.test(raw)) return null;
  const ts = Date.parse(`${raw}T00:00:00Z`);
  if (!Number.isFinite(ts) || new Date(ts).toISOString().slice(0, 10) !== raw) return null;
  return raw;
}

function normalizeText(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Parses comma- or newline-separated brand terms into a deduplicated, bounded list.
 */
export function parseBrandTerms(input) {
  const rawItems = Array.isArray(input)
    ? input
    : String(input || "").split(/[\n,;]+/);
  const seen = new Set();
  const terms = [];

  for (const item of rawItems) {
    const normalized = normalizeText(item).slice(0, MAX_BRAND_TERM_LENGTH);
    if (!normalized || normalized.length < 2 || seen.has(normalized)) continue;
    seen.add(normalized);
    terms.push(normalized);
    if (terms.length >= MAX_BRAND_TERMS) break;
  }

  return terms;
}

/**
 * Checks whether a query matches any configured brand term without using dynamic RegExp.
 */
export function isBrandedQuery(query, brandTerms = []) {
  const normalizedQuery = normalizeText(query);
  if (!normalizedQuery) return false;
  const terms = parseBrandTerms(brandTerms);
  if (terms.length === 0) return false;

  const paddedQuery = ` ${normalizedQuery} `;
  return terms.some((term) => {
    if (term.includes(" ")) {
      return paddedQuery.includes(` ${term} `) || normalizedQuery === term;
    }
    if (term.length <= 3) {
      return paddedQuery.includes(` ${term} `);
    }
    return normalizedQuery.includes(term);
  });
}

/**
 * Splits query rows into Branded and Non-Branded segments with share summaries.
 */
export function segmentQueriesByBrand(queries = [], brandTerms = []) {
  const terms = parseBrandTerms(brandTerms);
  const branded = [];
  const nonBranded = [];

  let brandedClicks = 0;
  let brandedImpressions = 0;
  let nonBrandedClicks = 0;
  let nonBrandedImpressions = 0;

  for (const row of Array.isArray(queries) ? queries : []) {
    const name = String(row?.name || "").trim();
    if (!name) continue;
    const clicks = safeNumber(row?.clicks);
    const impressions = safeNumber(row?.impressions);
    const isBrand = terms.length > 0 && isBrandedQuery(name, terms);

    if (isBrand) {
      branded.push(row);
      brandedClicks += clicks;
      brandedImpressions += impressions;
    } else {
      nonBranded.push(row);
      nonBrandedClicks += clicks;
      nonBrandedImpressions += impressions;
    }
  }

  const totalClicks = brandedClicks + nonBrandedClicks;
  const totalImpressions = brandedImpressions + nonBrandedImpressions;

  return {
    brandTerms: terms,
    branded,
    nonBranded,
    summary: {
      totalQueries: branded.length + nonBranded.length,
      brandedQueries: branded.length,
      nonBrandedQueries: nonBranded.length,
      totalClicks,
      totalImpressions,
      brandedClicks,
      brandedImpressions,
      nonBrandedClicks,
      nonBrandedImpressions,
      brandedClickShare: totalClicks > 0 ? brandedClicks / totalClicks : 0,
      nonBrandedClickShare: totalClicks > 0 ? nonBrandedClicks / totalClicks : 0,
      brandedImpressionShare: totalImpressions > 0 ? brandedImpressions / totalImpressions : 0,
      nonBrandedImpressionShare: totalImpressions > 0 ? nonBrandedImpressions / totalImpressions : 0,
    },
  };
}

/**
 * Conservative, transparent click-lift estimate grounded in the connected property's own CTR.
 * Never fabricates external benchmarks or guarantees future traffic.
 */
export function estimateOpportunityImpact(opportunity, propertyCtr = 0) {
  const impressions = safeNumber(opportunity?.evidence?.impressions);
  const currentClicks = safeNumber(opportunity?.evidence?.clicks);
  const currentCtr = safeNumber(opportunity?.evidence?.ctr);
  const position = safeNumber(opportunity?.evidence?.position);
  const safePropertyCtr = Math.max(
    safeNumber(opportunity?.evidence?.propertyCtr),
    safeNumber(propertyCtr),
  );

  if (impressions <= 0 || safePropertyCtr <= 0) {
    return {
      estimatedExtraClicks: 0,
      targetCtr: currentCtr,
      basis: "Requires a positive property CTR baseline to calculate a conservative estimate.",
      isEstimate: true,
    };
  }

  // Cap target CTR realistically based on opportunity type and current average position.
  let targetCtr = safePropertyCtr;
  let basis = "Assumes reaching your connected property's overall average CTR.";

  if (opportunity?.type === "ctr_review") {
    targetCtr = safePropertyCtr;
    basis = "If CTR closes the gap to your property's own average CTR.";
  } else if (opportunity?.type === "striking_distance" || opportunity?.type === "page_visibility") {
    const positionFactor = position > 0 && position <= 10 ? 0.95 : 0.75;
    targetCtr = Math.max(currentCtr, safePropertyCtr * positionFactor);
    basis = position <= 10
      ? "Conservative estimate at 95% of your property's average CTR."
      : "Conservative estimate at 75% of your property's average CTR after moving closer to page one.";
  }

  // Apply a 20% conservatism haircut and cap at 2x property CTR to avoid inflated numbers.
  const boundedTarget = Math.min(targetCtr, safePropertyCtr * 2);
  if (boundedTarget <= currentCtr) {
    return {
      estimatedExtraClicks: 0,
      targetCtr: currentCtr,
      basis: "Current CTR already meets or exceeds the conservative baseline.",
      isEstimate: true,
    };
  }

  const rawGapClicks = impressions * (boundedTarget - currentCtr);
  const conservativeLift = Math.max(0, Math.round(rawGapClicks * 0.8));

  return {
    estimatedExtraClicks: conservativeLift,
    targetCtr: boundedTarget,
    currentClicks,
    basis,
    isEstimate: true,
  };
}

/**
 * Evaluates a recorded SEO change annotation against daily Search Console metrics
 * using equal-length before/after windows inside the available dataset.
 */
export function evaluateAnnotationImpact({
  changeDate,
  daily = [],
  maxWindowDays = DEFAULT_IMPACT_MAX_WINDOW,
} = {}) {
  const normalizedChange = normalizeDate(changeDate);
  if (!normalizedChange) {
    return { status: "invalid_date", windowDays: 0, before: null, after: null, delta: null };
  }

  const changeMs = Date.parse(`${normalizedChange}T00:00:00Z`);
  const byDate = new Map();
  let minMs = Infinity;
  let maxMs = -Infinity;

  for (const row of Array.isArray(daily) ? daily : []) {
    const date = normalizeDate(row?.date);
    if (!date) continue;
    const ms = Date.parse(`${date}T00:00:00Z`);
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
    byDate.set(date, {
      clicks: (byDate.get(date)?.clicks || 0) + safeNumber(row?.clicks),
      impressions: (byDate.get(date)?.impressions || 0) + safeNumber(row?.impressions),
    });
  }

  if (!Number.isFinite(minMs) || !Number.isFinite(maxMs)) {
    return { status: "insufficient_data", windowDays: 0, before: null, after: null, delta: null };
  }

  const dayMs = 86_400_000;
  const availableBefore = Math.floor((changeMs - minMs) / dayMs);
  const availableAfter = Math.floor((maxMs - changeMs) / dayMs) + 1;

  if (availableAfter < MIN_WINDOW_DAYS) {
    return { status: "pending_after", windowDays: 0, before: null, after: null, delta: null };
  }

  const windowDays = Math.min(maxWindowDays, availableBefore, availableAfter);
  if (windowDays < MIN_WINDOW_DAYS) {
    return { status: "insufficient_data", windowDays: 0, before: null, after: null, delta: null };
  }

  let beforeClicks = 0;
  let beforeImpressions = 0;
  let afterClicks = 0;
  let afterImpressions = 0;

  for (let i = 1; i <= windowDays; i += 1) {
    const beforeKey = new Date(changeMs - i * dayMs).toISOString().slice(0, 10);
    const beforeRow = byDate.get(beforeKey);
    if (beforeRow) {
      beforeClicks += beforeRow.clicks;
      beforeImpressions += beforeRow.impressions;
    }

    const afterKey = new Date(changeMs + (i - 1) * dayMs).toISOString().slice(0, 10);
    const afterRow = byDate.get(afterKey);
    if (afterRow) {
      afterClicks += afterRow.clicks;
      afterImpressions += afterRow.impressions;
    }
  }

  const beforeCtr = beforeImpressions > 0 ? beforeClicks / beforeImpressions : 0;
  const afterCtr = afterImpressions > 0 ? afterClicks / afterImpressions : 0;

  const beforeStart = new Date(changeMs - windowDays * dayMs).toISOString().slice(0, 10);
  const beforeEnd = new Date(changeMs - dayMs).toISOString().slice(0, 10);
  const afterStart = normalizedChange;
  const afterEnd = new Date(changeMs + (windowDays - 1) * dayMs).toISOString().slice(0, 10);

  return {
    status: "ready",
    windowDays,
    before: {
      startDate: beforeStart,
      endDate: beforeEnd,
      clicks: beforeClicks,
      impressions: beforeImpressions,
      ctr: beforeCtr,
    },
    after: {
      startDate: afterStart,
      endDate: afterEnd,
      clicks: afterClicks,
      impressions: afterImpressions,
      ctr: afterCtr,
    },
    delta: {
      clicks: afterClicks - beforeClicks,
      clicksPercent: beforeClicks > 0 ? (afterClicks - beforeClicks) / beforeClicks : null,
      impressions: afterImpressions - beforeImpressions,
      impressionsPercent: beforeImpressions > 0 ? (afterImpressions - beforeImpressions) / beforeImpressions : null,
      ctrPoints: (afterCtr - beforeCtr) * 100,
    },
  };
}

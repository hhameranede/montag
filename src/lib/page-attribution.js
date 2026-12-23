function safeNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : 0;
}

/**
 * Normalizes a GSC full URL or GA4 landingPage path into a consistent pathname key.
 */
export function normalizeLandingPath(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";

  let pathname = value;
  if (/^https?:\/\//i.test(value)) {
    try {
      pathname = new URL(value).pathname || "/";
    } catch {
      return "";
    }
  } else {
    pathname = value.split("?")[0].split("#")[0] || "/";
    if (!pathname.startsWith("/")) pathname = `/${pathname}`;
  }

  pathname = pathname.toLowerCase().replace(/\/{2,}/g, "/");
  if (pathname.length > 1 && pathname.endsWith("/")) {
    pathname = pathname.slice(0, -1);
  }
  return pathname;
}

/**
 * Joins Google Search Console page metrics with GA4 organic landing-page metrics
 * and flags explainable conversion and engagement opportunities.
 */
export function joinGscWithGa4LandingPages({ gscPages = [], ga4LandingPages = [] } = {}) {
  const ga4Map = new Map();

  for (const row of Array.isArray(ga4LandingPages) ? ga4LandingPages : []) {
    const key = normalizeLandingPath(row?.path || row?.name);
    if (!key) continue;
    const prev = ga4Map.get(key) || { sessions: 0, users: 0, engagementWeighted: 0, conversions: 0 };
    const sessions = safeNumber(row?.sessions);
    const users = safeNumber(row?.users);
    const engagementRate = safeNumber(row?.engagementRate);
    const conversions = safeNumber(row?.conversions);

    ga4Map.set(key, {
      sessions: prev.sessions + sessions,
      users: prev.users + users,
      engagementWeighted: prev.engagementWeighted + engagementRate * sessions,
      conversions: prev.conversions + conversions,
    });
  }

  const rawRows = [];
  let matchedPages = 0;
  let gscOnlyPages = 0;
  let totalSessions = 0;
  let totalConversions = 0;

  for (const page of Array.isArray(gscPages) ? gscPages : []) {
    const url = String(page?.name || "").trim();
    if (!url) continue;
    const pathKey = normalizeLandingPath(url);
    const ga4 = pathKey ? ga4Map.get(pathKey) : null;

    if (ga4) {
      matchedPages += 1;
      const sessions = ga4.sessions;
      const conversions = ga4.conversions;
      const engagementRate = sessions > 0 ? ga4.engagementWeighted / sessions : 0;
      const conversionRate = sessions > 0 ? conversions / sessions : 0;
      totalSessions += sessions;
      totalConversions += conversions;

      rawRows.push({
        url,
        path: pathKey,
        clicks: safeNumber(page?.clicks),
        impressions: safeNumber(page?.impressions),
        ctr: safeNumber(page?.ctr),
        position: safeNumber(page?.position),
        sessions,
        users: ga4.users,
        engagementRate,
        conversions,
        conversionRate,
        matched: true,
        signal: "matched",
      });
    } else {
      gscOnlyPages += 1;
      rawRows.push({
        url,
        path: pathKey || url,
        clicks: safeNumber(page?.clicks),
        impressions: safeNumber(page?.impressions),
        ctr: safeNumber(page?.ctr),
        position: safeNumber(page?.position),
        sessions: null,
        users: null,
        engagementRate: null,
        conversions: null,
        conversionRate: null,
        matched: false,
        signal: "gsc_only",
      });
    }
  }

  const averageConversionRate = totalSessions > 0 ? totalConversions / totalSessions : 0;
  let highTrafficLowConvCount = 0;
  let highConvertingCount = 0;
  let lowEngagementCount = 0;

  const rows = rawRows.map((row) => {
    if (!row.matched) return row;
    let signal = "matched";

    const hasTraffic = row.sessions >= 30 || row.clicks >= 25;
    if (
      hasTraffic &&
      ((averageConversionRate > 0 && row.conversionRate <= averageConversionRate * 0.25) ||
        (averageConversionRate === 0 && row.conversions === 0 && row.engagementRate < 0.45))
    ) {
      signal = "high_traffic_low_conv";
      highTrafficLowConvCount += 1;
    } else if (
      row.conversions >= 2 &&
      averageConversionRate > 0 &&
      row.conversionRate >= averageConversionRate * 1.4
    ) {
      signal = "high_converting";
      highConvertingCount += 1;
    } else if (row.sessions >= 30 && row.engagementRate < 0.35) {
      signal = "low_engagement";
      lowEngagementCount += 1;
    }

    return { ...row, signal };
  });

  rows.sort((a, b) => (b.conversions ?? -1) - (a.conversions ?? -1) || b.clicks - a.clicks || b.impressions - a.impressions);

  return {
    rows,
    summary: {
      matchedPages,
      gscOnlyPages,
      totalSessions,
      totalConversions,
      averageConversionRate,
      highTrafficLowConvCount,
      highConvertingCount,
      lowEngagementCount,
    },
  };
}

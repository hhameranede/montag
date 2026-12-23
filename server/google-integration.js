import { generateSeoOpportunities } from "./seo-opportunities.js";
import { detectKeywordCannibalization } from "./keyword-cannibalization.js";
import { detectSearchPerformanceDeclines } from "./search-performance-decline.js";
import { detectSearchQueryDeclines } from "./search-query-decline.js";
import { classifySearchIntent } from "./search-intent.js";
import { joinGscWithGa4LandingPages } from "../src/lib/page-attribution.js";
import { buildTechnicalSeoAudit } from "./technical-seo-audit.js";
import { consumeMonthlyQuota, getPlanEntitlements, readMonthlyQuota } from "./plan-entitlements.js";

const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const GSC_SITES_ENDPOINT = "https://www.googleapis.com/webmasters/v3/sites";
const GA4_ACCOUNTS_ENDPOINT = "https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200";
const REQUIRED_SCOPES = [
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/analytics.readonly",
];
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function base64UrlEncode(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

export function parseGoogleScopes(value) {
  return new Set(typeof value === "string" ? value.split(/\s+/).filter(Boolean) : []);
}

export function hasRequiredGoogleScopes(value) {
  const scopes = parseGoogleScopes(value);
  return REQUIRED_SCOPES.every((scope) => scopes.has(scope));
}

export function decodeTokenEncryptionKey(value) {
  if (typeof value !== "string" || !value) throw new Error("google_token_encryption_not_configured");
  const key = base64UrlDecode(value);
  if (key.byteLength !== 32) throw new Error("invalid_google_token_encryption_key");
  return key;
}

async function importEncryptionKey(value) {
  return crypto.subtle.importKey("raw", decodeTokenEncryptionKey(value), "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptGoogleToken(value, encryptionKey) {
  if (typeof value !== "string" || !value) throw new Error("invalid_google_token");
  const key = await importEncryptionKey(encryptionKey);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(value));
  return `v1.${base64UrlEncode(iv)}.${base64UrlEncode(new Uint8Array(ciphertext))}`;
}

export async function decryptGoogleToken(value, encryptionKey) {
  if (typeof value !== "string") throw new Error("invalid_encrypted_google_token");
  const [version, encodedIv, encodedCiphertext] = value.split(".");
  if (version !== "v1" || !encodedIv || !encodedCiphertext) throw new Error("unsupported_encrypted_google_token");
  const key = await importEncryptionKey(encryptionKey);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: base64UrlDecode(encodedIv) },
    key,
    base64UrlDecode(encodedCiphertext),
  );
  return decoder.decode(plaintext);
}

function json(data, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

async function readConnection(env, userId) {
  return env.DB.prepare(
    `SELECT user_id, access_token_ciphertext, refresh_token_ciphertext, expires_at, scope, connected_at, updated_at
       FROM google_oauth_connections WHERE user_id = ? LIMIT 1`,
  ).bind(userId).first();
}

async function getAccessToken(env, userId) {
  const connection = await readConnection(env, userId);
  if (!connection) throw new Error("google_connection_missing");
  if (!env.GOOGLE_TOKEN_ENCRYPTION_KEY) throw new Error("google_token_encryption_not_configured");

  if (connection.expires_at > Date.now() + 60_000) {
    return decryptGoogleToken(connection.access_token_ciphertext, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
  }

  const refreshToken = await decryptGoogleToken(connection.refresh_token_ciphertext, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) throw new Error("google_token_refresh_failed");
  const payload = await response.json();
  if (typeof payload.access_token !== "string" || !payload.access_token) throw new Error("google_access_token_missing");

  const encryptedAccessToken = await encryptGoogleToken(payload.access_token, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
  await env.DB.prepare(
    "UPDATE google_oauth_connections SET access_token_ciphertext = ?, expires_at = ?, scope = ?, updated_at = ? WHERE user_id = ?",
  ).bind(
    encryptedAccessToken,
    Date.now() + Math.max(60, Number(payload.expires_in) || 3600) * 1000,
    typeof payload.scope === "string" ? payload.scope : connection.scope,
    new Date().toISOString(),
    userId,
  ).run();
  return payload.access_token;
}

export async function saveGoogleOAuthConnection(env, userId, tokenPayload) {
  if (!env.GOOGLE_TOKEN_ENCRYPTION_KEY) throw new Error("google_token_encryption_not_configured");
  if (!hasRequiredGoogleScopes(tokenPayload.scope)) throw new Error("google_required_scopes_missing");
  if (typeof tokenPayload.access_token !== "string" || !tokenPayload.access_token) throw new Error("google_access_token_missing");

  const previous = await readConnection(env, userId);
  const refreshToken = typeof tokenPayload.refresh_token === "string" && tokenPayload.refresh_token
    ? tokenPayload.refresh_token
    : previous
      ? await decryptGoogleToken(previous.refresh_token_ciphertext, env.GOOGLE_TOKEN_ENCRYPTION_KEY)
      : null;
  if (!refreshToken) throw new Error("google_refresh_token_missing");

  const now = new Date().toISOString();
  const accessCiphertext = await encryptGoogleToken(tokenPayload.access_token, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
  const refreshCiphertext = await encryptGoogleToken(refreshToken, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
  await env.DB.prepare(
    `INSERT INTO google_oauth_connections
       (user_id, access_token_ciphertext, refresh_token_ciphertext, expires_at, scope, connected_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       access_token_ciphertext = excluded.access_token_ciphertext,
       refresh_token_ciphertext = excluded.refresh_token_ciphertext,
       expires_at = excluded.expires_at,
       scope = excluded.scope,
       updated_at = excluded.updated_at`,
  ).bind(
    userId,
    accessCiphertext,
    refreshCiphertext,
    Date.now() + Math.max(60, Number(tokenPayload.expires_in) || 3600) * 1000,
    tokenPayload.scope,
    previous?.connected_at || now,
    now,
  ).run();
}

async function fetchGoogleJson(url, accessToken, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${accessToken}`, ...(options.headers || {}) },
  });
  if (!response.ok) {
    if (response.status === 401) throw new Error("google_access_denied");
    throw new Error("google_property_discovery_failed");
  }
  return response.json();
}

export async function discoverGoogleProperties(env, userId) {
  const accessToken = await getAccessToken(env, userId);
  const [gsc, analytics] = await Promise.all([
    fetchGoogleJson(GSC_SITES_ENDPOINT, accessToken),
    fetchGoogleJson(GA4_ACCOUNTS_ENDPOINT, accessToken),
  ]);

  const searchConsoleProperties = (gsc.siteEntry || []).map((site) => ({
    provider: "search_console",
    propertyId: String(site.siteUrl || ""),
    displayName: String(site.siteUrl || ""),
    permissionLevel: String(site.permissionLevel || "unknown"),
  })).filter((site) => site.propertyId);

  const analyticsProperties = (analytics.accountSummaries || []).flatMap((account) =>
    (account.propertySummaries || []).map((property) => ({
      provider: "analytics",
      propertyId: String(property.property || "").replace(/^properties\//, ""),
      displayName: String(property.displayName || property.property || ""),
      permissionLevel: "read",
      accountName: String(account.displayName || ""),
    })),
  ).filter((property) => property.propertyId);

  const now = new Date().toISOString();
  const statements = [env.DB.prepare("DELETE FROM google_properties WHERE user_id = ?").bind(userId), ...[...searchConsoleProperties, ...analyticsProperties].map((property) =>
    env.DB.prepare(
      `INSERT INTO google_properties
         (user_id, provider, external_id, display_name, permission_level, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, provider, external_id) DO UPDATE SET
         display_name = excluded.display_name,
         permission_level = excluded.permission_level,
         metadata_json = excluded.metadata_json,
         updated_at = excluded.updated_at`,
    ).bind(
      userId,
      property.provider,
      property.propertyId,
      property.displayName,
      property.permissionLevel,
      JSON.stringify(property),
      now,
      now,
    ),
  )];
  await env.DB.batch(statements);

  return { searchConsoleProperties, analyticsProperties, discoveredAt: now };
}

export async function validateGoogleInspectionRequest(env, userId, params = {}) {
  const { siteUrl, inspectionUrl } = params && typeof params === "object" ? params : {};
  if (typeof siteUrl !== "string" || !siteUrl || typeof inspectionUrl !== "string" || inspectionUrl.length > 2048) {
    throw new Error("invalid_inspection_request");
  }

  const authorizedProperty = await env.DB.prepare(
    "SELECT external_id FROM google_properties WHERE user_id = ? AND provider = 'search_console' AND external_id = ? LIMIT 1",
  ).bind(userId, siteUrl).first();
  if (!authorizedProperty) throw new Error("google_property_not_authorized");

  let target;
  try {
    target = new URL(inspectionUrl);
  } catch {
    throw new Error("invalid_inspection_url");
  }
  if (!["http:", "https:"].includes(target.protocol) || target.username || target.password || !target.hostname) {
    throw new Error("invalid_inspection_url");
  }
  target.hash = "";

  if (siteUrl.startsWith("sc-domain:")) {
    const domain = siteUrl.slice("sc-domain:".length).toLowerCase();
    const hostname = target.hostname.toLowerCase();
    if (!domain || !(hostname === domain || hostname.endsWith(`.${domain}`))) {
      throw new Error("inspection_url_outside_property");
    }
  } else {
    let propertyUrl;
    try {
      propertyUrl = new URL(siteUrl);
    } catch {
      throw new Error("invalid_search_console_property");
    }
    if (!["http:", "https:"].includes(propertyUrl.protocol)
      || target.origin !== propertyUrl.origin
      || !target.href.startsWith(propertyUrl.href)) {
      throw new Error("inspection_url_outside_property");
    }
  }

  return { siteUrl, target };
}

export async function inspectGoogleUrl(env, userId, params = {}, options = {}) {
  const { siteUrl, target } = await validateGoogleInspectionRequest(env, userId, params);
  const accessToken = await getAccessToken(env, userId);
  await options.beforeGoogleRequest?.();
  const payload = await fetchGoogleJson("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", accessToken, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ inspectionUrl: target.toString(), siteUrl, languageCode: "en-US" }),
  });
  const result = payload.inspectionResult || {};
  const status = result.indexStatusResult || {};
  return {
    inspectionUrl: target.toString(),
    inspectionResultLink: result.inspectionResultLink || null,
    indexStatus: {
      verdict: status.verdict || "UNKNOWN",
      coverageState: status.coverageState || null,
      robotsTxtState: status.robotsTxtState || null,
      indexingState: status.indexingState || null,
      pageFetchState: status.pageFetchState || null,
      googleCanonical: status.googleCanonical || null,
      userCanonical: status.userCanonical || null,
      lastCrawlTime: status.lastCrawlTime || null,
    },
    richResultsVerdict: result.richResultsResult?.verdict || null,
  };
}

export async function getGoogleSitemaps(env, userId, siteUrl, options = {}) {
  if (typeof siteUrl !== "string" || !siteUrl || siteUrl.length > 2048) {
    throw new Error("invalid_sitemap_audit_request");
  }
  const property = await env.DB.prepare(
    "SELECT external_id FROM google_properties WHERE user_id = ? AND provider = 'search_console' AND external_id = ? LIMIT 1",
  ).bind(userId, siteUrl).first();
  if (!property) throw new Error("google_property_not_authorized");

  const accessToken = await getAccessToken(env, userId);
  await options.beforeGoogleRequest?.();
  const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/sitemaps`;
  const payload = await fetchGoogleJson(endpoint, accessToken);
  return (Array.isArray(payload.sitemap) ? payload.sitemap : []).slice(0, 100).map((item) => ({
    path: String(item.path || "").slice(0, 2048),
    lastSubmitted: item.lastSubmitted || null,
    lastDownloaded: item.lastDownloaded || null,
    isPending: Boolean(item.isPending),
    isSitemapsIndex: Boolean(item.isSitemapsIndex),
    warnings: Number(item.warnings || 0),
    errors: Number(item.errors || 0),
    contents: (Array.isArray(item.contents) ? item.contents : []).slice(0, 20).map((content) => ({
      type: String(content.type || "").slice(0, 80),
      submitted: Number(content.submitted || 0),
      indexed: Number(content.indexed || 0),
    })),
  }));
}

export async function getGoogleAnalyticsReport(env, userId, { siteUrl, ga4PropertyId, startDate, endDate, plan = "free", beforeGoogleRequest = null }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || startDate > endDate
    || !Number.isFinite(Date.parse(`${startDate}T00:00:00Z`)) || !Number.isFinite(Date.parse(`${endDate}T00:00:00Z`))) {
    throw new Error("invalid_report_date_range");
  }
  const [site, property] = await Promise.all([
    env.DB.prepare("SELECT external_id FROM google_properties WHERE user_id = ? AND provider = 'search_console' AND external_id = ? LIMIT 1")
      .bind(userId, siteUrl).first(),
    env.DB.prepare("SELECT external_id FROM google_properties WHERE user_id = ? AND provider = 'analytics' AND external_id = ? LIMIT 1")
      .bind(userId, ga4PropertyId).first(),
  ]);
  if (!site || !property) throw new Error("google_property_not_authorized");

  const entitlements = getPlanEntitlements(plan);
  const periodDays = Math.round((Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000) + 1;
  if (!Number.isInteger(periodDays) || periodDays < 1) throw new Error("invalid_report_date_range");
  if (periodDays > entitlements.maxReportDays) throw new Error("plan_report_range_exceeded");
  const accessToken = await getAccessToken(env, userId);
  const usage = await beforeGoogleRequest?.();
  const searchEndpoint = `${GSC_SITES_ENDPOINT}/${encodeURIComponent(siteUrl)}/searchAnalytics/query`;
  const previousEnd = new Date(Date.parse(`${startDate}T00:00:00Z`) - 86_400_000);
  const previousStart = new Date(previousEnd);
  previousStart.setUTCDate(previousStart.getUTCDate() - periodDays + 1);
  const previousRange = {
    startDate: previousStart.toISOString().slice(0, 10),
    endDate: previousEnd.toISOString().slice(0, 10),
  };
  const earliestHistoryDate = new Date(Date.now() - 487 * 86_400_000).toISOString().slice(0, 10);
  const comparisonAvailable = previousRange.startDate >= earliestHistoryDate;
  const emptyReport = { rows: [] };
  const [searchConsole, queryReport, previousQueryReport, pageReport, previousPageReport, queryPageReport, analytics, analyticsLandingReport, countryReport, deviceReport] = await Promise.all([
    fetchGoogleJson(searchEndpoint, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDate, endDate, dimensions: ["date"], rowLimit: 25000 }),
    }),
    fetchGoogleJson(searchEndpoint, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDate, endDate, dimensions: ["query"], rowLimit: entitlements.limits.queryRows }),
    }),
    entitlements.features.queryDecay && comparisonAvailable ? fetchGoogleJson(searchEndpoint, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...previousRange, dimensions: ["query"], rowLimit: entitlements.limits.queryRows }),
    }) : Promise.resolve(emptyReport),
    fetchGoogleJson(searchEndpoint, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDate, endDate, dimensions: ["page"], rowLimit: entitlements.limits.pageRows }),
    }),
    entitlements.features.contentDecay && comparisonAvailable ? fetchGoogleJson(searchEndpoint, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...previousRange, dimensions: ["page"], rowLimit: entitlements.limits.pageRows }),
    }) : Promise.resolve(emptyReport),
    entitlements.features.keywordCannibalization ? fetchGoogleJson(searchEndpoint, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDate, endDate, dimensions: ["query", "page"], rowLimit: entitlements.limits.queryPageRows }),
    }) : Promise.resolve(emptyReport),
    fetchGoogleJson(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(ga4PropertyId)}:runReport`, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dateRanges: [{ startDate, endDate }],
        dimensions: [{ name: "date" }],
        metrics: [{ name: "sessions" }, { name: "totalUsers" }, { name: "engagementRate" }, { name: "conversions" }],
        limit: "10000",
        metricAggregations: ["TOTAL"],
      }),
    }),
    fetchGoogleJson(`https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(ga4PropertyId)}:runReport`, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        dateRanges: [{ startDate, endDate }],
        dimensions: [{ name: "landingPage" }],
        metrics: [{ name: "sessions" }, { name: "totalUsers" }, { name: "engagementRate" }, { name: "conversions" }],
        dimensionFilter: {
          filter: {
            fieldName: "sessionDefaultChannelGroup",
            stringFilter: { matchType: "EXACT", value: "Organic Search" },
          },
        },
        limit: String(Math.min(250, entitlements.limits.pageRows || 100)),
      }),
    }).catch(() => emptyReport),
    entitlements.features.countryDeviceBreakdown ? fetchGoogleJson(searchEndpoint, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDate, endDate, dimensions: ["country"], rowLimit: 250 }),
    }) : Promise.resolve(emptyReport),
    entitlements.features.countryDeviceBreakdown ? fetchGoogleJson(searchEndpoint, accessToken, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startDate, endDate, dimensions: ["device"], rowLimit: 10 }),
    }) : Promise.resolve(emptyReport),
  ]);

  const searchRows = searchConsole.rows || [];
  const toSearchBreakdown = (rows) => (rows || []).map((row) => ({
    name: String(row.keys?.[0] || ""),
    clicks: Number(row.clicks || 0),
    impressions: Number(row.impressions || 0),
    ctr: Number(row.ctr || 0),
    position: Number(row.position || 0),
  }));
  const clicks = searchRows.reduce((total, row) => total + Number(row.clicks || 0), 0);
  const impressions = searchRows.reduce((total, row) => total + Number(row.impressions || 0), 0);
  const weightedPosition = searchRows.reduce((total, row) => total + Number(row.position || 0) * Number(row.impressions || 0), 0);
  const analyticsRows = analytics.rows || [];
  const analyticsTotals = analytics.totals?.[0]?.metricValues || [];
  const metricValue = (index) => analyticsTotals.length
    ? Number(analyticsTotals[index]?.value || 0)
    : analyticsRows.reduce((total, row) => total + Number(row.metricValues?.[index]?.value || 0), 0);

  return {
    range: { startDate, endDate },
    searchConsole: {
      clicks,
      impressions,
      ctr: impressions ? clicks / impressions : 0,
      averagePosition: impressions ? weightedPosition / impressions : 0,
      queries: toSearchBreakdown(queryReport.rows),
      pages: toSearchBreakdown(pageReport.rows),
      countryBreakdown: (countryReport.rows || []).map((row) => ({ name: row.keys?.[0] || "", clicks: Number(row.clicks || 0), impressions: Number(row.impressions || 0), ctr: Number(row.ctr || 0), position: Number(row.position || 0) })),
      deviceBreakdown: (deviceReport.rows || []).map((row) => ({ name: row.keys?.[0] || "", clicks: Number(row.clicks || 0), impressions: Number(row.impressions || 0), ctr: Number(row.ctr || 0), position: Number(row.position || 0) })),
      daily: searchRows.map((row) => ({
        date: row.keys?.[0] || "",
        clicks: Number(row.clicks || 0),
        impressions: Number(row.impressions || 0),
        ctr: Number(row.ctr || 0),
        position: Number(row.position || 0),
      })),
    },
    analytics: {
      sessions: metricValue(0),
      users: metricValue(1),
      engagementRate: metricValue(2),
      conversions: metricValue(3),
      daily: analyticsRows.map((row) => ({
        date: row.dimensionValues?.[0]?.value || "",
        sessions: Number(row.metricValues?.[0]?.value || 0),
        users: Number(row.metricValues?.[1]?.value || 0),
        engagementRate: Number(row.metricValues?.[2]?.value || 0),
        conversions: Number(row.metricValues?.[3]?.value || 0),
      })),
      landingPages: (analyticsLandingReport?.rows || []).map((row) => ({
        path: String(row.dimensionValues?.[0]?.value || ""),
        sessions: Number(row.metricValues?.[0]?.value || 0),
        users: Number(row.metricValues?.[1]?.value || 0),
        engagementRate: Number(row.metricValues?.[2]?.value || 0),
        conversions: Number(row.metricValues?.[3]?.value || 0),
      })),
    },
    pageAttribution: joinGscWithGa4LandingPages({
      gscPages: toSearchBreakdown(pageReport.rows),
      ga4LandingPages: (analyticsLandingReport?.rows || []).map((row) => ({
        path: String(row.dimensionValues?.[0]?.value || ""),
        sessions: Number(row.metricValues?.[0]?.value || 0),
        users: Number(row.metricValues?.[1]?.value || 0),
        engagementRate: Number(row.metricValues?.[2]?.value || 0),
        conversions: Number(row.metricValues?.[3]?.value || 0),
      })),
    }),
    plan: entitlements,
    usage: { reports: usage || null },
    comparisonAvailable,
    opportunities: generateSeoOpportunities({
      queries: toSearchBreakdown(queryReport.rows),
      pages: toSearchBreakdown(pageReport.rows),
      overallCtr: impressions ? clicks / impressions : 0,
    }),
    cannibalization: entitlements.features.keywordCannibalization ? detectKeywordCannibalization(queryPageReport.rows) : [],
    contentDecay: {
      previousRange,
      findings: entitlements.features.contentDecay ? detectSearchPerformanceDeclines(pageReport.rows, previousPageReport.rows) : [],
      coverageNote: comparisonAvailable ? "Only URLs present in both returned Search Console page datasets are compared; this is not a complete site-wide audit." : "The preceding comparison window is outside Google’s approximately 16-month Search Console history; no content-decay findings were calculated.",
    },
    queryDecay: {
      previousRange,
      findings: entitlements.features.queryDecay ? detectSearchQueryDeclines(queryReport.rows, previousQueryReport.rows) : [],
      coverageNote: comparisonAvailable ? "Only queries present in both bounded top-query datasets are compared; this is not a complete query inventory." : "The preceding comparison window is outside Google’s approximately 16-month Search Console history; no query-decline findings were calculated.",
    },
    intentGroups: entitlements.features.searchIntent ? classifySearchIntent(toSearchBreakdown(queryReport.rows)) : [],
  };
}

export async function handleGoogleIntegrationRequest(request, env, session) {
  const url = new URL(request.url);
  const plan = getPlanEntitlements(session.user.plan?.key);
  if (url.pathname === "/api/google/usage" && request.method === "GET") {
    const [reports, urlInspections, sitemapAudits] = await Promise.all([
      readMonthlyQuota(env.DB, session.quotaIdentityHash || session.user.id, "reports", plan.limits.reportsPerMonth),
      readMonthlyQuota(env.DB, session.quotaIdentityHash || session.user.id, "url_inspections", plan.limits.urlInspectionsPerMonth),
      readMonthlyQuota(env.DB, session.quotaIdentityHash || session.user.id, "sitemap_audits", plan.limits.sitemapAuditsPerMonth),
    ]);
    return json({ plan, usage: { reports, urlInspections, sitemapAudits } });
  }

  if (url.pathname === "/api/google/status" && request.method === "GET") {
    const connection = await readConnection(env, session.user.id);
    if (!connection) return json({ connected: false, searchConsoleProperties: [], analyticsProperties: [] });
    const rows = await env.DB.prepare(
      "SELECT provider, external_id, display_name, permission_level, updated_at FROM google_properties WHERE user_id = ? ORDER BY provider, display_name",
    ).bind(session.user.id).all();
    const properties = rows.results || [];
    return json({
      connected: true,
      connectedAt: connection.connected_at,
      scopes: connection.scope,
      searchConsoleProperties: properties.filter((item) => item.provider === "search_console"),
      analyticsProperties: properties.filter((item) => item.provider === "analytics"),
    });
  }

  if (url.pathname === "/api/google/discover" && request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return json({ error: "invalid_origin" }, 403);
    try {
      return json({ connected: true, ...(await discoverGoogleProperties(env, session.user.id)) });
    } catch (error) {
      const code = error instanceof Error ? error.message : "google_property_discovery_failed";
      return json({ error: code }, code === "google_connection_missing" ? 409 : 502);
    }
  }

  if (url.pathname === "/api/google/technical-audit" && request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return json({ error: "invalid_origin" }, 403);
    if (!plan.features.technicalSeoAudit) return json({ error: "feature_not_in_plan", requiredPlan: "developer" }, 403);
    let body;
    try {
      const rawBody = await request.text();
      if (rawBody.length > 50_000) return json({ error: "technical_audit_request_too_large" }, 413);
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "invalid_technical_audit_request" }, 400);
    }
    const siteUrl = body && typeof body.siteUrl === "string" ? body.siteUrl : "";
    const requested = body && Array.isArray(body.inspectionUrls) ? [...new Set(body.inspectionUrls)] : [];
    const maxUrls = plan.key === "pro" ? 20 : 10;
    if (!siteUrl || siteUrl.length > 2048 || requested.length < 1 || requested.length > maxUrls
      || requested.some((item) => typeof item !== "string" || !item || item.length > 2048)) {
      return json({ error: "invalid_technical_audit_request", maxUrls }, 400);
    }

    try {
      // Preflight every sampled URL before consuming the audit quota or calling Google.
      for (const inspectionUrl of requested) {
        await validateGoogleInspectionRequest(env, session.user.id, { siteUrl, inspectionUrl });
      }
      const sitemaps = await getGoogleSitemaps(env, session.user.id, siteUrl, {
        beforeGoogleRequest: () => consumeMonthlyQuota(
          env.DB, session.quotaIdentityHash || session.user.id, "sitemap_audits", plan.limits.sitemapAuditsPerMonth,
        ),
      });
      const inspections = [];
      for (let index = 0; index < requested.length; index += 1) {
        const inspectionUrl = requested[index];
        try {
          const result = await inspectGoogleUrl(env, session.user.id, { siteUrl, inspectionUrl }, {
            beforeGoogleRequest: () => consumeMonthlyQuota(
              env.DB, session.quotaIdentityHash || session.user.id, "url_inspections", plan.limits.urlInspectionsPerMonth,
            ),
          });
          inspections.push({ inspectionUrl, success: true, result });
        } catch (error) {
          const code = error instanceof Error ? error.message : "google_url_inspection_failed";
          inspections.push({ inspectionUrl, success: false, error: code });
          if (code === "monthly_quota_exceeded") {
            for (const remainingUrl of requested.slice(index + 1)) {
              inspections.push({ inspectionUrl: remainingUrl, success: false, error: "monthly_quota_exceeded" });
            }
            break;
          }
        }
      }
      const [sitemapUsage, inspectionUsage] = await Promise.all([
        readMonthlyQuota(env.DB, session.quotaIdentityHash || session.user.id, "sitemap_audits", plan.limits.sitemapAuditsPerMonth),
        readMonthlyQuota(env.DB, session.quotaIdentityHash || session.user.id, "url_inspections", plan.limits.urlInspectionsPerMonth),
      ]);
      return json({
        audit: buildTechnicalSeoAudit({ siteUrl, sitemaps, inspections }),
        usage: { sitemapAudits: sitemapUsage, urlInspections: inspectionUsage },
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "technical_seo_audit_failed";
      const status = code === "invalid_sitemap_audit_request" || code === "invalid_inspection_request"
        || code === "invalid_inspection_url" || code === "invalid_search_console_property"
        || code === "inspection_url_outside_property" ? 400
        : code === "google_property_not_authorized" ? 403
          : code === "monthly_quota_exceeded" ? 429 : 502;
      return json({ error: code, ...(code === "monthly_quota_exceeded" ? { limit: plan.limits.sitemapAuditsPerMonth } : {}) }, status);
    }
  }

  if (url.pathname === "/api/google/inspect-urls" && request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return json({ error: "invalid_origin" }, 403);
    if (!plan.features.bulkUrlInspection) return json({ error: "feature_not_in_plan", requiredPlan: "pro" }, 403);
    let body;
    try {
      const rawBody = await request.text();
      if (rawBody.length > 50_000) return json({ error: "bulk_inspection_request_too_large" }, 413);
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "invalid_bulk_inspection_request" }, 400);
    }
    const siteUrl = body && typeof body.siteUrl === "string" && body.siteUrl.length <= 2048 ? body.siteUrl : "";
    const requested = body && Array.isArray(body.inspectionUrls) ? [...new Set(body.inspectionUrls)] : [];
    if (!siteUrl || requested.length < 1 || requested.length > 20
      || requested.some((item) => typeof item !== "string" || !item || item.length > 2048)) {
      return json({ error: "invalid_bulk_inspection_request", maxBatchSize: 20 }, 400);
    }

    const results = [];
    for (let index = 0; index < requested.length; index += 1) {
      const inspectionUrl = requested[index];
      try {
        const result = await inspectGoogleUrl(env, session.user.id, { siteUrl, inspectionUrl }, {
          beforeGoogleRequest: () => consumeMonthlyQuota(env.DB, session.quotaIdentityHash || session.user.id, "url_inspections", plan.limits.urlInspectionsPerMonth),
        });
        results.push({ inspectionUrl, success: true, result });
      } catch (error) {
        const code = error instanceof Error ? error.message : "google_url_inspection_failed";
        results.push({ inspectionUrl, success: false, error: code });
        if (code === "monthly_quota_exceeded") {
          for (const remainingUrl of requested.slice(index + 1)) {
            results.push({ inspectionUrl: remainingUrl, success: false, error: "monthly_quota_exceeded" });
          }
          break;
        }
      }
    }
    const usage = await readMonthlyQuota(env.DB, session.quotaIdentityHash || session.user.id, "url_inspections", plan.limits.urlInspectionsPerMonth);
    return json({ results, usage });
  }

  if (url.pathname === "/api/google/inspect-url" && request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return json({ error: "invalid_origin" }, 403);
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: "invalid_inspection_request" }, 400);
    }
    if (!plan.features.urlInspection) return json({ error: "feature_not_in_plan", requiredPlan: "developer" }, 403);
    try {
      let usage;
      const result = await inspectGoogleUrl(env, session.user.id, body, {
        beforeGoogleRequest: async () => {
          usage = await consumeMonthlyQuota(env.DB, session.quotaIdentityHash || session.user.id, "url_inspections", plan.limits.urlInspectionsPerMonth);
        },
      });
      return json({ ...result, usage });
    } catch (error) {
      const code = error instanceof Error ? error.message : "google_url_inspection_failed";
      const status = code === "invalid_inspection_request" || code === "invalid_inspection_url"
        || code === "invalid_search_console_property" || code === "inspection_url_outside_property" ? 400
        : code === "google_property_not_authorized" || code === "feature_not_in_plan" ? 403
          : code === "monthly_quota_exceeded" ? 429
            : code === "google_access_denied" ? 401 : 502;
      return json({ error: code, ...(code === "monthly_quota_exceeded" ? { limit: plan.limits.urlInspectionsPerMonth } : {}) }, status);
    }
  }

  if (url.pathname === "/api/google/report" && request.method === "GET") {
    const defaultEndDate = new Date();
    defaultEndDate.setUTCDate(defaultEndDate.getUTCDate() - 1);
    const defaultStartDate = new Date(defaultEndDate);
    defaultStartDate.setUTCDate(defaultStartDate.getUTCDate() - 27);
    const endDate = url.searchParams.get("endDate") || defaultEndDate.toISOString().slice(0, 10);
    const startDate = url.searchParams.get("startDate") || defaultStartDate.toISOString().slice(0, 10);
    const siteUrl = url.searchParams.get("site");
    const ga4PropertyId = url.searchParams.get("property");
    if (!siteUrl || !ga4PropertyId) return json({ error: "google_property_required" }, 400);
    try {
      return json(await getGoogleAnalyticsReport(env, session.user.id, {
        siteUrl, ga4PropertyId, startDate, endDate, plan: plan.key,
        beforeGoogleRequest: () => consumeMonthlyQuota(env.DB, session.quotaIdentityHash || session.user.id, "reports", plan.limits.reportsPerMonth),
      }));
    } catch (error) {
      const code = error instanceof Error ? error.message : "google_report_failed";
      const status = code === "invalid_report_date_range" ? 400
        : code === "google_property_not_authorized" || code === "plan_report_range_exceeded" ? 403
          : code === "monthly_quota_exceeded" ? 429 : 502;
      return json({ error: code, ...(code === "plan_report_range_exceeded" ? { maxReportDays: plan.maxReportDays } : {}) }, status);
    }
  }

  if (url.pathname === "/api/google/disconnect" && request.method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return json({ error: "invalid_origin" }, 403);
    const connection = await readConnection(env, session.user.id);
    if (connection && env.GOOGLE_TOKEN_ENCRYPTION_KEY) {
      try {
        const refreshToken = await decryptGoogleToken(connection.refresh_token_ciphertext, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
        await fetch(GOOGLE_REVOKE_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: refreshToken }),
        });
      } catch {
        // Local credentials are still deleted if Google's revocation endpoint is unavailable.
      }
    }
    await env.DB.batch([
      env.DB.prepare("DELETE FROM google_oauth_connections WHERE user_id = ?").bind(session.user.id),
      env.DB.prepare("DELETE FROM google_properties WHERE user_id = ?").bind(session.user.id),
    ]);
    return json({ connected: false });
  }

  return null;
}

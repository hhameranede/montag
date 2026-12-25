import { parseBrandTerms } from "../src/lib/seo-intelligence.js";
import { DEFAULT_ALERT_RULES, normalizeAlertRules } from "../src/lib/anomaly-health.js";
import { sanitizeBranding } from "./agency-suite.js";
import { validateSeoActionAfterWindow, validateSeoActionBaseline } from "../src/lib/seo-action-log.js";

const SESSION_COOKIE = "__Host-orgarank_session";
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_CATEGORIES = new Set(["title_meta", "content_update", "internal_links", "technical_fix", "other"]);
const ALLOWED_STATUSES = new Set(["planned", "in_progress", "done"]);
const MAX_BODY_BYTES = 128 * 1024;
const MAX_ANNOTATIONS_PER_WORKSPACE = 200;
const MAX_ACTION_MEASUREMENTS_PER_ANNOTATION = 24;
const ALLOWED_OPPORTUNITY_TYPES = new Set(["striking_distance", "ctr_review", "page_visibility"]);
const MAX_SHARES_PER_WORKSPACE = 50;
const MAX_SNAPSHOTS_PER_WORKSPACE = 100;
const MAX_WATCHLIST_PER_WORKSPACE = 100;
const ALLOWED_SHARE_DAYS = new Set([7, 30, 90]);
const encoder = new TextEncoder();

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function generateShareToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function sanitizeSnapshot(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const safeNum = (v) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : 0);
  const safeText = (v, max = 300) => String(v || "").trim().slice(0, max);

  const queries = (Array.isArray(input.queries) ? input.queries : []).slice(0, 25).map((row) => ({
    name: safeText(row?.name, 200),
    clicks: safeNum(row?.clicks),
    impressions: safeNum(row?.impressions),
    ctr: safeNum(row?.ctr),
    position: safeNum(row?.position),
  })).filter((r) => r.name);

  const pages = (Array.isArray(input.pages) ? input.pages : []).slice(0, 25).map((row) => ({
    url: safeText(row?.url || row?.name, 400),
    clicks: safeNum(row?.clicks),
    impressions: safeNum(row?.impressions),
    ctr: safeNum(row?.ctr),
    position: safeNum(row?.position),
    sessions: row?.sessions === null || row?.sessions === undefined ? null : safeNum(row.sessions),
    engagementRate: row?.engagementRate === null || row?.engagementRate === undefined ? null : safeNum(row.engagementRate),
    conversions: row?.conversions === null || row?.conversions === undefined ? null : safeNum(row.conversions),
    conversionRate: row?.conversionRate === null || row?.conversionRate === undefined ? null : safeNum(row.conversionRate),
    signal: safeText(row?.signal || "gsc_only", 40),
  })).filter((r) => r.url);

  const opportunities = (Array.isArray(input.opportunities) ? input.opportunities : []).slice(0, 12).map((row) => ({
    priority: row?.priority === "high" ? "high" : "medium",
    type: safeText(row?.type, 40),
    target: safeText(row?.target, 300),
    impressions: safeNum(row?.impressions),
    clicks: safeNum(row?.clicks),
    ctr: safeNum(row?.ctr),
    position: safeNum(row?.position),
    estimatedExtraClicks: safeNum(row?.estimatedExtraClicks),
    nextStep: safeText(row?.nextStep, 300),
  })).filter((r) => r.target);

  return {
    range: {
      startDate: validDate(input.range?.startDate) || "",
      endDate: validDate(input.range?.endDate) || "",
    },
    searchConsole: {
      clicks: safeNum(input.searchConsole?.clicks),
      impressions: safeNum(input.searchConsole?.impressions),
      ctr: safeNum(input.searchConsole?.ctr),
      averagePosition: safeNum(input.searchConsole?.averagePosition),
    },
    analytics: {
      sessions: safeNum(input.analytics?.sessions),
      users: safeNum(input.analytics?.users),
      engagementRate: safeNum(input.analytics?.engagementRate),
      conversions: safeNum(input.analytics?.conversions),
    },
    queries,
    pages,
    opportunities,
  };
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

function parseCookie(header = "", name) {
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 1 || part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    try { return decodeURIComponent(value); } catch { return value; }
  }
  return null;
}

function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function validDate(value) {
  const raw = String(value || "").trim();
  if (!DATE_ONLY.test(raw)) return null;
  const ts = Date.parse(`${raw}T00:00:00Z`);
  if (!Number.isFinite(ts) || new Date(ts).toISOString().slice(0, 10) !== raw) return null;
  return raw;
}

async function readJsonBody(request) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return { error: json({ error: "unsupported_media_type" }, 415) };
  }
  let text;
  try { text = await request.text(); } catch { return { error: json({ error: "invalid_request" }, 400) }; }
  if (text.length > MAX_BODY_BYTES) return { error: json({ error: "request_too_large" }, 413) };
  try {
    return { data: JSON.parse(text) };
  } catch {
    return { error: json({ error: "invalid_json" }, 400) };
  }
}

async function authenticateWorkspace(request, env) {
  if (!env.DB) return { error: json({ error: "service_unavailable" }, 503) };
  const token = parseCookie(request.headers.get("Cookie") || "", SESSION_COOKIE);
  if (!token) return { error: json({ error: "unauthorized" }, 401) };

  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");

  const session = await env.DB.prepare(
    `SELECT u.id AS user_id, wm.workspace_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN workspace_memberships wm ON wm.user_id = u.id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
      ORDER BY wm.created_at ASC
      LIMIT 1`,
  ).bind(tokenHash, Date.now()).first();

  if (!session) return { error: json({ error: "unauthorized" }, 401) };
  return { userId: session.user_id, workspaceId: session.workspace_id };
}

function parseStoredJson(value, fallback = null) {
  try { return typeof value === "string" ? JSON.parse(value) : fallback; } catch { return fallback; }
}

function sanitizeActionMetrics(value) {
  const metrics = {
    clicks: Number(value?.clicks),
    impressions: Number(value?.impressions),
    ctr: Number(value?.ctr),
    position: Number(value?.position),
  };
  if (!Object.values(metrics).every(Number.isFinite)
    || metrics.clicks < 0 || metrics.impressions <= 0
    || metrics.ctr < 0 || metrics.ctr > 1 || metrics.position < 0) return null;
  return metrics;
}

function serializeAnnotation(row) {
  return {
    id: row.id,
    title: row.title,
    target: row.target,
    category: row.category,
    status: row.status,
    changeDate: row.change_date,
    notes: row.notes || "",
    opportunityId: row.opportunity_id || null,
    opportunityType: row.opportunity_type || null,
    targetKind: row.target_kind || null,
    sourceProperty: row.source_property || null,
    baseline: parseStoredJson(row.baseline_json, null),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function serializeActionMeasurement(row) {
  return {
    id: row.id,
    annotationId: row.annotation_id,
    rangeStart: row.range_start,
    rangeEnd: row.range_end,
    metrics: {
      clicks: Number(row.clicks),
      impressions: Number(row.impressions),
      ctr: Number(row.ctr),
      position: Number(row.avg_position),
    },
    createdAt: row.created_at,
  };
}

function serializeSnapshot(row) {
  return {
    id: row.id,
    siteLabel: row.site_label,
    rangeStart: row.range_start,
    rangeEnd: row.range_end,
    clicks: Number(row.clicks || 0),
    impressions: Number(row.impressions || 0),
    ctr: Number(row.ctr || 0),
    avgPosition: Number(row.avg_position || 0),
    sessions: Number(row.sessions || 0),
    conversions: Number(row.conversions || 0),
    opportunityCount: Number(row.opportunity_count || 0),
    anomalyCount: Number(row.anomaly_count || 0),
    healthScore: Number(row.health_score || 0),
    createdAt: row.created_at,
  };
}

function serializeWatchlistItem(row) {
  return {
    id: row.id,
    kind: row.kind === "page" ? "page" : "query",
    target: row.target,
    targetPosition: row.target_position === null || row.target_position === undefined ? null : Number(row.target_position),
    note: row.note || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function handleWorkspaceToolsRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  // Public read-only shared report route (no session cookie required; token-hash authenticated)
  const publicReportMatch = path.match(/^\/api\/public\/reports\/([a-f0-9]{48})$/);
  if (publicReportMatch) {
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
    if (!env.DB) return json({ error: "service_unavailable" }, 503);
    const tokenHash = await sha256Hex(publicReportMatch[1]);
    const nowIso = new Date().toISOString();
    const row = await env.DB.prepare(
      `SELECT title, site_label, date_range_label, snapshot_json, created_at, expires_at
         FROM shared_reports
        WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?
        LIMIT 1`,
    ).bind(tokenHash, nowIso).first();
    if (!row) {
      return json(
        { error: "report_not_found", message: "This shared report link is invalid, expired, or revoked." },
        404,
        { "X-Robots-Tag": "noindex, nofollow" },
      );
    }
    let snapshot = null;
    try { snapshot = JSON.parse(row.snapshot_json); } catch { return json({ error: "report_corrupted" }, 500); }
    const branding = snapshot?.branding ? sanitizeBranding(snapshot.branding) : undefined;
    return json(
      {
        report: {
          title: row.title,
          siteLabel: row.site_label,
          dateRangeLabel: row.date_range_label,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
          ...(branding ? { branding } : {}),
          snapshot,
        },
      },
      200,
      { "X-Robots-Tag": "noindex, nofollow" },
    );
  }

  const isBrandTerms = path === "/api/workspace/brand-terms";
  const isAnnotationsRoot = path === "/api/workspace/annotations";
  const isAnnotationMeasurements = path === "/api/workspace/annotation-measurements";
  const annotationMatch = path.match(/^\/api\/workspace\/annotations\/([a-zA-Z0-9_-]{8,64})$/);
  const isSharesRoot = path === "/api/workspace/shares";
  const shareMatch = path.match(/^\/api\/workspace\/shares\/([a-zA-Z0-9_-]{8,64})$/);
  const isAlertRules = path === "/api/workspace/alert-rules";
  const isSnapshotsRoot = path === "/api/workspace/snapshots";
  const snapshotMatch = path.match(/^\/api\/workspace\/snapshots\/([a-zA-Z0-9_-]{8,64})$/);
  const isWatchlistRoot = path === "/api/workspace/watchlist";
  const watchlistMatch = path.match(/^\/api\/workspace\/watchlist\/([a-zA-Z0-9_-]{8,64})$/);

  if (!isBrandTerms && !isAnnotationsRoot && !annotationMatch && !isAnnotationMeasurements && !isSharesRoot && !shareMatch && !isAlertRules && !isSnapshotsRoot && !snapshotMatch && !isWatchlistRoot && !watchlistMatch) return null;

  const isMutation = request.method !== "GET" && request.method !== "HEAD";
  if (isMutation && !sameOrigin(request)) return json({ error: "invalid_origin" }, 403);

  const auth = await authenticateWorkspace(request, env);
  if (auth.error) return auth.error;

  const { userId, workspaceId } = auth;

  if (isWatchlistRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, kind, target, target_position, note, created_at, updated_at
           FROM tracked_targets
          WHERE workspace_id = ?
          ORDER BY updated_at DESC, created_at DESC
          LIMIT ?`,
      ).bind(workspaceId, MAX_WATCHLIST_PER_WORKSPACE).all();
      return json({ items: (results || []).map(serializeWatchlistItem) });
    }

    if (request.method === "POST") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;

      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM tracked_targets WHERE workspace_id = ?",
      ).bind(workspaceId).first();
      if (Number(countRow?.total || 0) >= MAX_WATCHLIST_PER_WORKSPACE) {
        return json({ error: "watchlist_limit_reached", message: "Maximum 100 tracked targets per workspace." }, 409);
      }

      const kind = parsed.data?.kind === "page" ? "page" : "query";
      const target = String(parsed.data?.target || "").trim().slice(0, 500);
      const rawPos = parsed.data?.targetPosition;
      const targetPosition = rawPos === null || rawPos === undefined || rawPos === ""
        ? null
        : (Number.isFinite(Number(rawPos)) && Number(rawPos) >= 1 && Number(rawPos) <= 100 ? Math.round(Number(rawPos) * 10) / 10 : null);
      const note = String(parsed.data?.note || "").trim().slice(0, 500);

      if (!target) return json({ error: "target_required" }, 400);

      const existing = await env.DB.prepare(
        "SELECT id FROM tracked_targets WHERE workspace_id = ? AND kind = ? AND lower(target) = lower(?) LIMIT 1",
      ).bind(workspaceId, kind, target).first();
      if (existing) {
        return json({ error: "target_already_tracked", message: "This target is already in your watchlist." }, 409);
      }

      const id = `wtk_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO tracked_targets
           (id, workspace_id, kind, target, target_position, note, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(id, workspaceId, kind, target, targetPosition, note, userId, nowIso, nowIso).run();

      return json({
        item: serializeWatchlistItem({
          id,
          kind,
          target,
          target_position: targetPosition,
          note,
          created_at: nowIso,
          updated_at: nowIso,
        }),
      }, 201);
    }

    return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
  }

  if (watchlistMatch) {
    const itemId = watchlistMatch[1];
    if (request.method === "PATCH") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;

      const existing = await env.DB.prepare(
        `SELECT id, kind, target, target_position, note, created_at, updated_at
           FROM tracked_targets
          WHERE id = ? AND workspace_id = ?
          LIMIT 1`,
      ).bind(itemId, workspaceId).first();
      if (!existing) return json({ error: "not_found" }, 404);

      const rawPos = parsed.data?.targetPosition;
      const nextPos = rawPos === undefined
        ? existing.target_position
        : (rawPos === null || rawPos === ""
          ? null
          : (Number.isFinite(Number(rawPos)) && Number(rawPos) >= 1 && Number(rawPos) <= 100 ? Math.round(Number(rawPos) * 10) / 10 : existing.target_position));
      const nextNote = parsed.data?.note !== undefined
        ? String(parsed.data.note).trim().slice(0, 500)
        : existing.note;
      const nowIso = new Date().toISOString();

      await env.DB.prepare(
        "UPDATE tracked_targets SET target_position = ?, note = ?, updated_at = ? WHERE id = ? AND workspace_id = ?",
      ).bind(nextPos, nextNote, nowIso, itemId, workspaceId).run();

      return json({
        item: serializeWatchlistItem({
          ...existing,
          target_position: nextPos,
          note: nextNote,
          updated_at: nowIso,
        }),
      });
    }

    if (request.method === "DELETE") {
      const info = await env.DB.prepare(
        "DELETE FROM tracked_targets WHERE id = ? AND workspace_id = ?",
      ).bind(itemId, workspaceId).run();
      if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
      return json({ deleted: true, id: itemId });
    }

    return json({ error: "method_not_allowed" }, 405, { Allow: "PATCH, DELETE" });
  }

  if (isAlertRules) {
    if (request.method === "GET") {
      const row = await env.DB.prepare(
        `SELECT clicks_drop_pct, impressions_drop_pct, sessions_drop_pct, min_baseline_clicks, min_baseline_impressions, updated_at
           FROM workspace_alert_rules
          WHERE workspace_id = ?
          LIMIT 1`,
      ).bind(workspaceId).first();
      const rules = row ? normalizeAlertRules(row) : { ...DEFAULT_ALERT_RULES };
      return json({ rules, updatedAt: row?.updated_at || null });
    }

    if (request.method === "PUT") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const rules = normalizeAlertRules(parsed.data?.rules ?? parsed.data);
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO workspace_alert_rules
           (workspace_id, clicks_drop_pct, impressions_drop_pct, sessions_drop_pct, min_baseline_clicks, min_baseline_impressions, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           clicks_drop_pct = excluded.clicks_drop_pct,
           impressions_drop_pct = excluded.impressions_drop_pct,
           sessions_drop_pct = excluded.sessions_drop_pct,
           min_baseline_clicks = excluded.min_baseline_clicks,
           min_baseline_impressions = excluded.min_baseline_impressions,
           updated_at = excluded.updated_at`,
      ).bind(
        workspaceId,
        rules.clicksDropPercent,
        rules.impressionsDropPercent,
        rules.sessionsDropPercent,
        rules.minBaselineClicks,
        rules.minBaselineImpressions,
        nowIso,
      ).run();
      return json({ rules, updatedAt: nowIso });
    }

    return json({ error: "method_not_allowed" }, 405, { Allow: "GET, PUT" });
  }

  if (isSnapshotsRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, site_label, range_start, range_end, clicks, impressions, ctr, avg_position,
                sessions, conversions, opportunity_count, anomaly_count, health_score, created_at
           FROM report_snapshots
          WHERE workspace_id = ?
          ORDER BY created_at DESC
          LIMIT ?`,
      ).bind(workspaceId, MAX_SNAPSHOTS_PER_WORKSPACE).all();
      return json({ snapshots: (results || []).map(serializeSnapshot) });
    }

    if (request.method === "POST") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;

      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM report_snapshots WHERE workspace_id = ?",
      ).bind(workspaceId).first();
      if (Number(countRow?.total || 0) >= MAX_SNAPSHOTS_PER_WORKSPACE) {
        return json({ error: "snapshot_limit_reached", message: "Delete older snapshots before saving more (limit: 100)." }, 409);
      }

      const siteLabel = String(parsed.data?.siteLabel || "").trim().slice(0, 200);
      const rangeStart = validDate(parsed.data?.rangeStart);
      const rangeEnd = validDate(parsed.data?.rangeEnd);
      if (!siteLabel) return json({ error: "site_label_required" }, 400);
      if (!rangeStart || !rangeEnd) return json({ error: "invalid_date_range" }, 400);

      const safeInt = (value) => Math.max(0, Math.round(Number.isFinite(Number(value)) ? Number(value) : 0));
      const safeFloat = (value) => Math.max(0, Number.isFinite(Number(value)) ? Number(value) : 0);

      const id = `snp_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const clicks = safeInt(parsed.data?.clicks);
      const impressions = safeInt(parsed.data?.impressions);
      const ctr = Math.min(1, safeFloat(parsed.data?.ctr));
      const avgPosition = safeFloat(parsed.data?.avgPosition);
      const sessions = safeInt(parsed.data?.sessions);
      const conversions = safeFloat(parsed.data?.conversions);
      const opportunityCount = safeInt(parsed.data?.opportunityCount);
      const anomalyCount = safeInt(parsed.data?.anomalyCount);
      const healthScore = Math.min(100, safeInt(parsed.data?.healthScore));
      const createdAt = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO report_snapshots
           (id, workspace_id, site_label, range_start, range_end, clicks, impressions, ctr, avg_position,
            sessions, conversions, opportunity_count, anomaly_count, health_score, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        id,
        workspaceId,
        siteLabel,
        rangeStart,
        rangeEnd,
        clicks,
        impressions,
        ctr,
        avgPosition,
        sessions,
        conversions,
        opportunityCount,
        anomalyCount,
        healthScore,
        userId,
        createdAt,
      ).run();

      return json({
        snapshot: serializeSnapshot({
          id,
          site_label: siteLabel,
          range_start: rangeStart,
          range_end: rangeEnd,
          clicks,
          impressions,
          ctr,
          avg_position: avgPosition,
          sessions,
          conversions,
          opportunity_count: opportunityCount,
          anomaly_count: anomalyCount,
          health_score: healthScore,
          created_at: createdAt,
        }),
      }, 201);
    }

    return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
  }

  if (snapshotMatch) {
    if (request.method !== "DELETE") return json({ error: "method_not_allowed" }, 405, { Allow: "DELETE" });
    const snapshotId = snapshotMatch[1];
    const info = await env.DB.prepare(
      "DELETE FROM report_snapshots WHERE id = ? AND workspace_id = ?",
    ).bind(snapshotId, workspaceId).run();
    if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
    return json({ deleted: true, id: snapshotId });
  }

  if (isSharesRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, title, site_label, date_range_label, created_at, expires_at
           FROM shared_reports
          WHERE workspace_id = ? AND revoked_at IS NULL AND expires_at > ?
          ORDER BY created_at DESC
          LIMIT ?`,
      ).bind(workspaceId, new Date().toISOString(), MAX_SHARES_PER_WORKSPACE).all();
      return json({
        shares: (results || []).map((row) => ({
          id: row.id,
          title: row.title,
          siteLabel: row.site_label,
          dateRangeLabel: row.date_range_label,
          createdAt: row.created_at,
          expiresAt: row.expires_at,
        })),
      });
    }

    if (request.method === "POST") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;

      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM shared_reports WHERE workspace_id = ? AND revoked_at IS NULL AND expires_at > ?",
      ).bind(workspaceId, new Date().toISOString()).first();
      if (Number(countRow?.total || 0) >= MAX_SHARES_PER_WORKSPACE) {
        return json({ error: "share_limit_reached", message: "Revoke an older share link before creating another." }, 409);
      }

      const title = String(parsed.data?.title || "Organic Search Report").trim().slice(0, 140);
      const siteLabel = String(parsed.data?.siteLabel || "").trim().slice(0, 200);
      const dateRangeLabel = String(parsed.data?.dateRangeLabel || "").trim().slice(0, 80);
      const expiresDays = ALLOWED_SHARE_DAYS.has(Number(parsed.data?.expiresDays)) ? Number(parsed.data.expiresDays) : 30;
      const snapshot = sanitizeSnapshot(parsed.data?.snapshot);
      try {
        const brandRow = await env.DB.prepare(
          "SELECT agency_name, logo_url, accent_color, hide_orgarank_brand, footer_note FROM workspace_branding WHERE workspace_id = ? LIMIT 1",
        ).bind(workspaceId).first();
        if (brandRow) snapshot.branding = sanitizeBranding(brandRow);
      } catch {
        // Optional branding table may not be initialized in isolated legacy tests.
      }

      if (!title) return json({ error: "title_required" }, 400);
      if (!siteLabel) return json({ error: "site_label_required" }, 400);

      const id = `shr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const rawToken = generateShareToken();
      const tokenHash = await sha256Hex(rawToken);
      const now = new Date();
      const createdAt = now.toISOString();
      const expiresAt = new Date(now.getTime() + expiresDays * 86_400_000).toISOString();

      await env.DB.prepare(
        `INSERT INTO shared_reports
           (id, token_hash, workspace_id, title, site_label, date_range_label, snapshot_json, created_by, created_at, expires_at, revoked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
      ).bind(id, tokenHash, workspaceId, title, siteLabel, dateRangeLabel, JSON.stringify(snapshot), userId, createdAt, expiresAt).run();

      return json({
        share: {
          id,
          title,
          siteLabel,
          dateRangeLabel,
          createdAt,
          expiresAt,
          shareUrl: `${url.origin}/report/${rawToken}`,
        },
      }, 201);
    }

    return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
  }

  if (shareMatch) {
    if (request.method !== "DELETE") return json({ error: "method_not_allowed" }, 405, { Allow: "DELETE" });
    const shareId = shareMatch[1];
    const info = await env.DB.prepare(
      "UPDATE shared_reports SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND revoked_at IS NULL",
    ).bind(new Date().toISOString(), shareId, workspaceId).run();
    if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
    return json({ revoked: true, id: shareId });
  }

  if (isBrandTerms) {
    if (request.method === "GET") {
      const row = await env.DB.prepare(
        "SELECT terms_json, updated_at FROM workspace_brand_terms WHERE workspace_id = ? LIMIT 1",
      ).bind(workspaceId).first();
      let terms = [];
      if (row?.terms_json) {
        try { terms = parseBrandTerms(JSON.parse(row.terms_json)); } catch { terms = []; }
      }
      return json({ terms, updatedAt: row?.updated_at || null });
    }

    if (request.method === "PUT") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const terms = parseBrandTerms(parsed.data?.terms ?? "");
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO workspace_brand_terms (workspace_id, terms_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           terms_json = excluded.terms_json,
           updated_at = excluded.updated_at`,
      ).bind(workspaceId, JSON.stringify(terms), nowIso).run();
      return json({ terms, updatedAt: nowIso });
    }

    return json({ error: "method_not_allowed" }, 405, { Allow: "GET, PUT" });
  }

  if (isAnnotationMeasurements) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, annotation_id, range_start, range_end, clicks, impressions, ctr, avg_position, created_at
           FROM seo_annotation_measurements
          WHERE workspace_id = ?
          ORDER BY range_end DESC, created_at DESC
          LIMIT 1000`,
      ).bind(workspaceId).all();
      return json({ measurements: (results || []).map(serializeActionMeasurement) });
    }

    if (request.method === "POST") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;

      const annotationId = String(parsed.data?.annotationId || "").trim().slice(0, 64);
      const rangeStart = validDate(parsed.data?.rangeStart);
      const rangeEnd = validDate(parsed.data?.rangeEnd);
      const sourceProperty = String(parsed.data?.sourceProperty || "").trim().slice(0, 2048);
      const metrics = sanitizeActionMetrics(parsed.data?.metrics);

      if (!/^ann_[a-f0-9]{16}$/.test(annotationId) || !rangeStart || !rangeEnd || rangeStart > rangeEnd || !metrics || !sourceProperty) {
        return json({ error: "invalid_action_measurement" }, 400);
      }

      const annotation = await env.DB.prepare(
`SELECT id, change_date, target_kind, source_property, baseline_json
           FROM seo_annotations
          WHERE id = ? AND workspace_id = ?
          LIMIT 1`,
      ).bind(annotationId, workspaceId).first();
      if (!annotation) return json({ error: "not_found" }, 404);
      if (!annotation.target_kind || !annotation.source_property) {
        return json({ error: "annotation_not_linked_to_opportunity" }, 409);
      }
      if (sourceProperty !== annotation.source_property) {
        return json({ error: "measurement_property_mismatch" }, 403);
      }
      const baseline = parseStoredJson(annotation.baseline_json, {});
      const eligibility = validateSeoActionAfterWindow({
        changeDate: annotation.change_date,
        range: { startDate: rangeStart, endDate: rangeEnd },
        baselineRange: { startDate: baseline.rangeStart, endDate: baseline.rangeEnd },
        sourceProperty: annotation.source_property,
        currentProperty: sourceProperty,
      });
      if (!eligibility.eligible) {
        const code = eligibility.reason === "different_property"
          ? "measurement_property_mismatch"
          : eligibility.reason === "after_window_must_start_after_change"
            ? "measurement_must_start_after_change"
            : eligibility.reason === "measurement_window_length_mismatch"
              ? "measurement_window_length_mismatch"
              : "measurement_window_not_complete";
        return json({ error: code }, code === "measurement_property_mismatch" ? 403 : 400);
      }

      const existing = await env.DB.prepare(
        `SELECT id FROM seo_annotation_measurements
          WHERE annotation_id = ? AND range_start = ? AND range_end = ?
          LIMIT 1`,
      ).bind(annotationId, rangeStart, rangeEnd).first();
      if (existing) return json({ error: "measurement_already_captured" }, 409);

      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM seo_annotation_measurements WHERE annotation_id = ? AND workspace_id = ?",
      ).bind(annotationId, workspaceId).first();
      if (Number(countRow?.total || 0) >= MAX_ACTION_MEASUREMENTS_PER_ANNOTATION) {
        return json({ error: "measurement_limit_reached" }, 409);
      }

      const id = `asm_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO seo_annotation_measurements
           (id, workspace_id, annotation_id, range_start, range_end, clicks, impressions, ctr, avg_position, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        id, workspaceId, annotationId, rangeStart, rangeEnd,
        metrics.clicks, metrics.impressions, metrics.ctr, metrics.position, userId, nowIso,
      ).run();

      return json({
        measurement: serializeActionMeasurement({
          id,
          annotation_id: annotationId,
          range_start: rangeStart,
          range_end: rangeEnd,
          ...{
            clicks: metrics.clicks,
            impressions: metrics.impressions,
            ctr: metrics.ctr,
            avg_position: metrics.position,
          },
          created_at: nowIso,
        }),
      }, 201);
    }

    return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
  }

  if (isAnnotationsRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, title, target, category, status, change_date, notes, opportunity_id, opportunity_type, target_kind, source_property, baseline_json, created_at, updated_at
           FROM seo_annotations
          WHERE workspace_id = ?
          ORDER BY change_date DESC, created_at DESC
          LIMIT ?`,
      ).bind(workspaceId, MAX_ANNOTATIONS_PER_WORKSPACE).all();
      return json({ annotations: (results || []).map(serializeAnnotation) });
    }

    if (request.method === "POST") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;

      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM seo_annotations WHERE workspace_id = ?",
      ).bind(workspaceId).first();
      if (Number(countRow?.total || 0) >= MAX_ANNOTATIONS_PER_WORKSPACE) {
        return json({ error: "annotation_limit_reached", message: "Maximum 200 annotations per workspace." }, 409);
      }

      const title = String(parsed.data?.title || "").trim().slice(0, 140);
      const target = String(parsed.data?.target || "").trim().slice(0, 500);
      const category = ALLOWED_CATEGORIES.has(parsed.data?.category) ? parsed.data.category : "other";
      const status = ALLOWED_STATUSES.has(parsed.data?.status) ? parsed.data.status : "done";
      const changeDate = validDate(parsed.data?.changeDate);
      const notes = String(parsed.data?.notes || "").trim().slice(0, 1000);

      if (!title) return json({ error: "title_required" }, 400);
      if (!target) return json({ error: "target_required" }, 400);
      if (!changeDate) return json({ error: "invalid_change_date" }, 400);

      const rawOpportunityId = parsed.data?.opportunityId;
      let opportunityId = null;
      let opportunityType = null;
      let targetKind = null;
      let sourceProperty = null;
      let baseline = null;

      if (rawOpportunityId !== undefined && rawOpportunityId !== null && rawOpportunityId !== "") {
        opportunityId = String(rawOpportunityId).trim().slice(0, 1200);
        opportunityType = ALLOWED_OPPORTUNITY_TYPES.has(parsed.data?.opportunityType) ? parsed.data.opportunityType : null;
        targetKind = parsed.data?.targetKind === "query" || parsed.data?.targetKind === "page" ? parsed.data.targetKind : null;
        sourceProperty = String(parsed.data?.sourceProperty || "").trim().slice(0, 2048);
        const baselineInput = parsed.data?.baseline;
        const baselineRange = {
          startDate: validDate(baselineInput?.rangeStart),
          endDate: validDate(baselineInput?.rangeEnd),
        };
        const baselineMetrics = sanitizeActionMetrics(baselineInput);
        const expectedKind = opportunityType === "page_visibility" ? "page" : "query";
        const idPrefix = opportunityType === "page_visibility"
          ? "page-position:"
          : opportunityType === "ctr_review" ? "query-ctr:" : "query-position:";
        const baselineWindow = validateSeoActionBaseline({ changeDate, range: baselineRange });

        if (!opportunityId || !opportunityType || !targetKind || targetKind !== expectedKind
          || !sourceProperty || !baselineMetrics || !baselineWindow.valid
          || opportunityId !== `${idPrefix}${target}`) {
          return json({ error: "invalid_opportunity_action_context" }, 400);
        }
        baseline = {
          rangeStart: baselineRange.startDate,
          rangeEnd: baselineRange.endDate,
          ...baselineMetrics,
        };
      }

      const id = `ann_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO seo_annotations
           (id, workspace_id, title, target, category, status, change_date, notes, opportunity_id, opportunity_type, target_kind, source_property, baseline_json, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        id, workspaceId, title, target, category, status, changeDate, notes,
        opportunityId, opportunityType, targetKind, sourceProperty, JSON.stringify(baseline || {}),
        userId, nowIso, nowIso,
      ).run();

      return json({
        annotation: serializeAnnotation({
          id,
          title,
          target,
          category,
          status,
          change_date: changeDate,
          notes,
          opportunity_id: opportunityId,
          opportunity_type: opportunityType,
          target_kind: targetKind,
          source_property: sourceProperty,
          baseline_json: JSON.stringify(baseline || {}),
          created_at: nowIso,
          updated_at: nowIso,
        }),
      }, 201);
    }

    return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
  }

  const annotationId = annotationMatch[1];
  if (request.method === "PATCH") {
    const parsed = await readJsonBody(request);
    if (parsed.error) return parsed.error;

    const existing = await env.DB.prepare(
      `SELECT id, title, target, category, status, change_date, notes, opportunity_id, opportunity_type, target_kind, source_property, baseline_json, created_at, updated_at
         FROM seo_annotations
        WHERE id = ? AND workspace_id = ?
        LIMIT 1`,
    ).bind(annotationId, workspaceId).first();
    if (!existing) return json({ error: "not_found" }, 404);

    const nextTitle = parsed.data?.title !== undefined
      ? String(parsed.data.title).trim().slice(0, 140)
      : existing.title;
    const nextTarget = parsed.data?.target !== undefined
      ? String(parsed.data.target).trim().slice(0, 500)
      : existing.target;
    const nextCategory = parsed.data?.category !== undefined && ALLOWED_CATEGORIES.has(parsed.data.category)
      ? parsed.data.category
      : existing.category;
    const nextStatus = parsed.data?.status !== undefined && ALLOWED_STATUSES.has(parsed.data.status)
      ? parsed.data.status
      : existing.status;
    const nextChangeDate = parsed.data?.changeDate !== undefined
      ? validDate(parsed.data.changeDate)
      : existing.change_date;
    const nextNotes = parsed.data?.notes !== undefined
      ? String(parsed.data.notes).trim().slice(0, 1000)
      : existing.notes;

    if (!nextTitle) return json({ error: "title_required" }, 400);
    if (!nextTarget) return json({ error: "target_required" }, 400);
    if (!nextChangeDate) return json({ error: "invalid_change_date" }, 400);
    if (existing.opportunity_id && nextTarget !== existing.target) {
      return json({ error: "linked_opportunity_target_locked" }, 409);
    }
    if (existing.opportunity_id && nextChangeDate !== existing.change_date) {
      const baseline = parseStoredJson(existing.baseline_json, {});
      const baselineWindow = validateSeoActionBaseline({
        changeDate: nextChangeDate,
        range: { startDate: baseline.rangeStart, endDate: baseline.rangeEnd },
      });
      if (!baselineWindow.valid) return json({ error: "change_date_invalidates_baseline" }, 400);
      const conflictingMeasurement = await env.DB.prepare(
        `SELECT id FROM seo_annotation_measurements
          WHERE annotation_id = ? AND range_start <= ?
          LIMIT 1`,
      ).bind(annotationId, nextChangeDate).first();
      if (conflictingMeasurement) return json({ error: "change_date_invalidates_measurements" }, 409);
    }

    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE seo_annotations
          SET title = ?, target = ?, category = ?, status = ?, change_date = ?, notes = ?, updated_at = ?
        WHERE id = ? AND workspace_id = ?`,
    ).bind(nextTitle, nextTarget, nextCategory, nextStatus, nextChangeDate, nextNotes, nowIso, annotationId, workspaceId).run();

    return json({
      annotation: serializeAnnotation({
        ...existing,
        title: nextTitle,
        target: nextTarget,
        category: nextCategory,
        status: nextStatus,
        change_date: nextChangeDate,
        notes: nextNotes,
        updated_at: nowIso,
      }),
    });
  }

  if (request.method === "DELETE") {
    const info = await env.DB.prepare(
      "DELETE FROM seo_annotations WHERE id = ? AND workspace_id = ?",
    ).bind(annotationId, workspaceId).run();
    if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
    return json({ deleted: true, id: annotationId });
  }

  return json({ error: "method_not_allowed" }, 405, { Allow: "PATCH, DELETE" });
}

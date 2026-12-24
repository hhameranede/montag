/**
 * Phase 8 Enterprise Suite Backend Routes (Cloudflare Workers + Node.js compatible):
 * - Password-Protected Client Portals (/api/workspace/portals, public /api/portal/:slug, /unlock)
 * - Quarterly/YoY OKR Goals (/api/workspace/goals)
 * - Sitemap Mini-Crawler (/api/workspace/crawl, /api/workspace/crawl/history) with SSRF guard
 * - Indexation Watchdog (/api/workspace/watchdog, /:id/check) with SSRF guard
 * - Google Sheets Sync Config (/api/workspace/sheets-sync)
 * - 3-Step Onboarding State (/api/workspace/onboarding)
 */

import { validateSafePublicHttpsUrl } from "./phase6-lab.js";

const SESSION_COOKIE = "__Host-orgarank_session";
const MAX_BODY_BYTES = 128 * 1024;
const MAX_FETCH_BYTES = 256 * 1024;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const DOMAIN_RE = /^(?=.{4,120}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i;
const ALLOWED_METRICS = new Set(["clicks", "impressions", "ctr", "position", "conversions"]);
const ALLOWED_SYNC_FREQ = new Set(["manual", "daily", "weekly"]);
const encoder = new TextEncoder();
const rateBuckets = new Map();

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function parseCookie(header = "", name) {
  for (const part of header.split(";")) {
    const sep = part.indexOf("=");
    if (sep < 1 || part.slice(0, sep).trim() !== name) continue;
    const val = part.slice(sep + 1).trim();
    try { return decodeURIComponent(val); } catch { return val; }
  }
  return null;
}

function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function checkRateLimit(key, max = 10, windowMs = 60_000) {
  const now = Date.now();
  const prev = rateBuckets.get(key);
  if (!prev || now - prev.start > windowMs) {
    rateBuckets.set(key, { start: now, count: 1 });
    return true;
  }
  if (prev.count >= max) return false;
  prev.count += 1;
  return true;
}

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex) {
  const clean = String(hex || "");
  if (clean.length % 2 !== 0) return new Uint8Array(0);
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function timingSafeEqualBytes(a, b) {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

export async function hashPortalPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    key,
    256,
  );
  return { salt: toHex(salt), hash: toHex(new Uint8Array(bits)) };
}

export async function verifyPortalPassword(password, saltHex, hashHex) {
  const salt = fromHex(saltHex);
  const expected = fromHex(hashHex);
  if (salt.length === 0 || expected.length === 0) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(String(password || "")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    key,
    256,
  );
  return timingSafeEqualBytes(new Uint8Array(bits), expected);
}

async function readJsonBody(request) {
  const ct = request.headers.get("Content-Type") || "";
  if (!ct.toLowerCase().includes("application/json")) return { error: json({ error: "unsupported_media_type" }, 415) };
  let text;
  try { text = await request.text(); } catch { return { error: json({ error: "invalid_request" }, 400) }; }
  if (text.length > MAX_BODY_BYTES) return { error: json({ error: "request_too_large" }, 413) };
  try { return { data: JSON.parse(text) }; } catch { return { error: json({ error: "invalid_json" }, 400) }; }
}

async function readBoundedText(response, maxBytes = MAX_FETCH_BYTES) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    try { await reader.cancel(); } catch { /* noop */ }
  }
  const merged = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const chunk of chunks) {
    const slice = chunk.subarray(0, Math.max(0, merged.byteLength - offset));
    merged.set(slice, offset);
    offset += slice.byteLength;
    if (offset >= merged.byteLength) break;
  }
  return new TextDecoder().decode(merged);
}

async function authenticateWorkspace(request, env) {
  if (!env.DB) return { error: json({ error: "service_unavailable" }, 503) };
  const token = parseCookie(request.headers.get("Cookie") || "", SESSION_COOKIE);
  if (!token) return { error: json({ error: "unauthorized" }, 401) };
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  const tokenHash = toHex(new Uint8Array(digest));
  const session = await env.DB.prepare(
    `SELECT u.id AS user_id, u.email AS user_email, wm.workspace_id, wm.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN workspace_memberships wm ON wm.user_id = u.id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
      ORDER BY wm.created_at ASC LIMIT 1`,
  ).bind(tokenHash, Date.now()).first();
  if (!session) return { error: json({ error: "unauthorized" }, 401) };
  return { userId: session.user_id, userEmail: session.user_email, workspaceId: session.workspace_id, role: session.role };
}

async function recordAudit(env, workspaceId, actorUserId, actorEmail, action, targetType, targetId, metadata = {}) {
  try {
    await env.DB.prepare(
      `INSERT INTO workspace_audit_logs
         (id, workspace_id, actor_user_id, actor_email, action, target_type, target_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      `aud_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
      workspaceId,
      actorUserId || null,
      String(actorEmail || "").slice(0, 200),
      String(action).slice(0, 80),
      String(targetType).slice(0, 40),
      String(targetId || "").slice(0, 80),
      JSON.stringify(metadata).slice(0, 1000),
      new Date().toISOString(),
    ).run();
  } catch { /* non-blocking */ }
}

function safeJsonParse(raw, fallback) {
  try { return JSON.parse(raw || ""); } catch { return fallback; }
}

export function extractHtmlSeoSignals(html = "", robotsHeader = "") {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim().slice(0, 200) : "";
  const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i);
  const description = descMatch ? descMatch[1].replace(/\s+/g, " ").trim().slice(0, 320) : "";
  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']*)["']/i)
    || html.match(/<link[^>]+href=["']([^"']*)["'][^>]*rel=["']canonical["']/i);
  const canonicalUrl = canonicalMatch ? canonicalMatch[1].trim().slice(0, 400) : "";
  const robotsMatch = html.match(/<meta[^>]+name=["']robots["'][^>]*content=["']([^"']*)["']/i);
  const robotsMeta = [robotsMatch ? robotsMatch[1].trim() : "", String(robotsHeader || "").trim()].filter(Boolean).join(" | ").slice(0, 120);
  const hasNoindex = /noindex/i.test(robotsMeta);
  return { title, description, canonicalUrl, robotsMeta, hasNoindex };
}

export function parseSitemapUrls(xml = "", maxUrls = 15) {
  const urls = [];
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let match;
  while ((match = re.exec(xml)) !== null && urls.length < maxUrls) {
    const candidate = match[1].trim();
    const check = validateSafePublicHttpsUrl(candidate);
    if (check.ok && !urls.includes(check.url)) urls.push(check.url);
  }
  return urls;
}

function generateSlug() {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

export async function handleEnterpriseSuiteRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  // ── 1. Public Client Portal Endpoints (no session cookie required) ─────────
  const publicPortalUnlockMatch = path.match(/^\/api\/portal\/([a-z0-9-]{6,48})\/unlock$/i);
  const publicPortalMatch = path.match(/^\/api\/portal\/([a-z0-9-]{6,48})$/i);

  if (publicPortalMatch || publicPortalUnlockMatch) {
    if (!env.DB) return json({ error: "service_unavailable" }, 503);
    const slug = (publicPortalUnlockMatch ? publicPortalUnlockMatch[1] : publicPortalMatch[1]).toLowerCase();
    const row = await env.DB.prepare(
      `SELECT id, slug, title, site_label, password_hash, password_salt, custom_domain, brand_name,
              accent_color, snapshot_json, show_tasks, expires_at, revoked_at, view_count, created_at
         FROM client_portals WHERE slug = ? LIMIT 1`,
    ).bind(slug).first();

    if (!row || row.revoked_at) return json({ error: "not_found", message: "This client portal link is inactive." }, 404);
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
      return json({ error: "expired", message: "This client portal link has expired." }, 410);
    }

    const requiresPassword = Boolean(row.password_hash && row.password_salt);

    if (publicPortalMatch) {
      if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
      if (requiresPassword) {
        return json({
          slug: row.slug,
          title: row.title,
          siteLabel: row.site_label,
          brandName: row.brand_name,
          accentColor: row.accent_color,
          requiresPassword: true,
          unlocked: false,
          expiresAt: row.expires_at,
        });
      }
      await env.DB.prepare(
        "UPDATE client_portals SET view_count = view_count + 1, last_viewed_at = ? WHERE id = ?",
      ).bind(new Date().toISOString(), row.id).run();
      return json({
        slug: row.slug,
        title: row.title,
        siteLabel: row.site_label,
        brandName: row.brand_name,
        accentColor: row.accent_color,
        requiresPassword: false,
        unlocked: true,
        snapshot: safeJsonParse(row.snapshot_json, {}),
        expiresAt: row.expires_at,
        createdAt: row.created_at,
      });
    }

    if (publicPortalUnlockMatch) {
      if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
      if (!sameOrigin(request)) return json({ error: "invalid_origin" }, 403);
      const clientIp = request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "local";
      if (!checkRateLimit(`portal_unlock:${slug}:${clientIp}`, 10, 60_000)) {
        return json({ error: "rate_limited", message: "Too many password attempts. Please wait a minute." }, 429);
      }
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const password = String(parsed.data?.password || "");
      const ok = !requiresPassword || (await verifyPortalPassword(password, row.password_salt, row.password_hash));
      if (!ok) return json({ error: "invalid_password", message: "Incorrect portal password." }, 403);

      await env.DB.prepare(
        "UPDATE client_portals SET view_count = view_count + 1, last_viewed_at = ? WHERE id = ?",
      ).bind(new Date().toISOString(), row.id).run();

      return json({
        slug: row.slug,
        title: row.title,
        siteLabel: row.site_label,
        brandName: row.brand_name,
        accentColor: row.accent_color,
        requiresPassword,
        unlocked: true,
        snapshot: safeJsonParse(row.snapshot_json, {}),
        expiresAt: row.expires_at,
        createdAt: row.created_at,
      });
    }
  }

  // ── 2. Authenticated Workspace Enterprise Routes ───────────────────────────
  const isPortalsRoot = path === "/api/workspace/portals";
  const portalMatch = path.match(/^\/api\/workspace\/portals\/([a-zA-Z0-9_-]{8,64})$/);
  const isGoalsRoot = path === "/api/workspace/goals";
  const goalMatch = path.match(/^\/api\/workspace\/goals\/([a-zA-Z0-9_-]{8,64})$/);
  const isCrawlRun = path === "/api/workspace/crawl";
  const isCrawlHistory = path === "/api/workspace/crawl/history";
  const isWatchdogRoot = path === "/api/workspace/watchdog";
  const watchdogCheckMatch = path.match(/^\/api\/workspace\/watchdog\/([a-zA-Z0-9_-]{8,64})\/check$/);
  const watchdogMatch = path.match(/^\/api\/workspace\/watchdog\/([a-zA-Z0-9_-]{8,64})$/);
  const isSheetsSync = path === "/api/workspace/sheets-sync";
  const isOnboarding = path === "/api/workspace/onboarding";

  if (
    !isPortalsRoot && !portalMatch &&
    !isGoalsRoot && !goalMatch &&
    !isCrawlRun && !isCrawlHistory &&
    !isWatchdogRoot && !watchdogCheckMatch && !watchdogMatch &&
    !isSheetsSync && !isOnboarding
  ) {
    return null;
  }

  const isMutation = request.method !== "GET" && request.method !== "HEAD";
  if (isMutation && !sameOrigin(request)) return json({ error: "invalid_origin" }, 403);

  const auth = await authenticateWorkspace(request, env);
  if (auth.error) return auth.error;
  const { userId, userEmail, workspaceId, role } = auth;
  const isPrivileged = role === "owner" || role === "admin";

  // A) Client Portals Management
  if (isPortalsRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, slug, title, site_label, custom_domain, brand_name, accent_color,
                (password_hash IS NOT NULL) AS has_password, expires_at, revoked_at, view_count, last_viewed_at, created_at
           FROM client_portals WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 30`,
      ).bind(workspaceId).all();
      return json({
        portals: (results || []).map((r) => ({
          id: r.id,
          slug: r.slug,
          url: `${url.origin}/portal/${r.slug}`,
          title: r.title,
          siteLabel: r.site_label,
          customDomain: r.custom_domain,
          brandName: r.brand_name,
          accentColor: r.accent_color,
          hasPassword: Boolean(r.has_password),
          expiresAt: r.expires_at,
          revokedAt: r.revoked_at,
          viewCount: Number(r.view_count || 0),
          lastViewedAt: r.last_viewed_at,
          createdAt: r.created_at,
        })),
      });
    }

    if (request.method === "POST") {
      if (!isPrivileged) return json({ error: "forbidden" }, 403);
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const title = String(parsed.data?.title || "").trim().slice(0, 100);
      if (!title) return json({ error: "title_required" }, 400);
      const siteLabel = String(parsed.data?.siteLabel || "").trim().slice(0, 120);
      const rawDomain = String(parsed.data?.customDomain || "").trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
      const customDomain = rawDomain && DOMAIN_RE.test(rawDomain) && !rawDomain.includes("localhost") ? rawDomain : "";
      const brandName = String(parsed.data?.brandName || "").trim().slice(0, 80);
      const rawColor = String(parsed.data?.accentColor || "#1c3026").trim();
      const accentColor = HEX_COLOR.test(rawColor) ? rawColor : "#1c3026";
      const password = String(parsed.data?.password || "");
      let passwordHash = null;
      let passwordSalt = null;
      if (password) {
        if (password.length < 6 || password.length > 128) {
          return json({ error: "weak_password", message: "Portal password must be 6–128 characters." }, 400);
        }
        const hashed = await hashPortalPassword(password);
        passwordHash = hashed.hash;
        passwordSalt = hashed.salt;
      }
      const expiresDays = Number(parsed.data?.expiresDays);
      const expiresAt = Number.isFinite(expiresDays) && expiresDays > 0 && expiresDays <= 365
        ? new Date(Date.now() + expiresDays * 86_400_000).toISOString()
        : null;
      const snapshot = parsed.data?.snapshot && typeof parsed.data.snapshot === "object" ? parsed.data.snapshot : {};
      const id = `prt_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const slug = generateSlug();
      const createdAt = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO client_portals
           (id, workspace_id, slug, title, site_label, password_hash, password_salt, custom_domain,
            brand_name, accent_color, snapshot_json, expires_at, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        id, workspaceId, slug, title, siteLabel, passwordHash, passwordSalt, customDomain,
        brandName, accentColor, JSON.stringify(snapshot).slice(0, 48_000), expiresAt, userId, createdAt,
      ).run();

      await recordAudit(env, workspaceId, userId, userEmail, "portal.created", "portal", id, { title, hasPassword: Boolean(passwordHash) });
      return json({
        portal: {
          id, slug, url: `${url.origin}/portal/${slug}`, title, siteLabel, customDomain,
          brandName, accentColor, hasPassword: Boolean(passwordHash), expiresAt, revokedAt: null, viewCount: 0, createdAt,
        },
      }, 201);
    }

    return json({ error: "method_not_allowed" }, 405);
  }

  if (portalMatch && request.method === "DELETE") {
    if (!isPrivileged) return json({ error: "forbidden" }, 403);
    const nowIso = new Date().toISOString();
    const info = await env.DB.prepare(
      "UPDATE client_portals SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND revoked_at IS NULL",
    ).bind(nowIso, portalMatch[1], workspaceId).run();
    if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
    await recordAudit(env, workspaceId, userId, userEmail, "portal.revoked", "portal", portalMatch[1]);
    return json({ revoked: true, id: portalMatch[1] });
  }

  // B) Quarterly / YoY OKR Goals
  if (isGoalsRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, label, metric, target_value, current_value, baseline_value, period_label, yoy_delta_pct, due_date, updated_at
           FROM workspace_goals WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT 30`,
      ).bind(workspaceId).all();
      return json({
        goals: (results || []).map((r) => ({
          id: r.id,
          label: r.label,
          metric: r.metric,
          targetValue: Number(r.target_value),
          currentValue: Number(r.current_value),
          baselineValue: Number(r.baseline_value),
          periodLabel: r.period_label,
          yoyDeltaPct: r.yoy_delta_pct === null ? null : Number(r.yoy_delta_pct),
          dueDate: r.due_date,
          updatedAt: r.updated_at,
        })),
      });
    }

    if (request.method === "POST") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const label = String(parsed.data?.label || "").trim().slice(0, 100);
      const metric = ALLOWED_METRICS.has(parsed.data?.metric) ? parsed.data.metric : "clicks";
      const targetValue = Number(parsed.data?.targetValue);
      if (!label || !Number.isFinite(targetValue) || targetValue <= 0) {
        return json({ error: "invalid_goal" }, 400);
      }
      const currentValue = Number.isFinite(Number(parsed.data?.currentValue)) ? Math.max(0, Number(parsed.data.currentValue)) : 0;
      const baselineValue = Number.isFinite(Number(parsed.data?.baselineValue)) ? Math.max(0, Number(parsed.data.baselineValue)) : 0;
      const periodLabel = String(parsed.data?.periodLabel || "Q1 2027").trim().slice(0, 32);
      const yoyDeltaPct = parsed.data?.yoyDeltaPct !== undefined && parsed.data?.yoyDeltaPct !== "" && Number.isFinite(Number(parsed.data?.yoyDeltaPct))
        ? Number(parsed.data.yoyDeltaPct)
        : null;
      const dueDate = parsed.data?.dueDate ? String(parsed.data.dueDate).slice(0, 20) : null;
      const id = `okr_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const nowIso = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO workspace_goals
           (id, workspace_id, label, metric, target_value, current_value, baseline_value, period_label, yoy_delta_pct, due_date, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(id, workspaceId, label, metric, targetValue, currentValue, baselineValue, periodLabel, yoyDeltaPct, dueDate, userId, nowIso, nowIso).run();

      await recordAudit(env, workspaceId, userId, userEmail, "goal.created", "goal", id, { label, metric });
      return json({ goal: { id, label, metric, targetValue, currentValue, baselineValue, periodLabel, yoyDeltaPct, dueDate, updatedAt: nowIso } }, 201);
    }
    return json({ error: "method_not_allowed" }, 405);
  }

  if (goalMatch) {
    if (request.method === "PATCH") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const existing = await env.DB.prepare("SELECT id, current_value, target_value FROM workspace_goals WHERE id = ? AND workspace_id = ? LIMIT 1")
        .bind(goalMatch[1], workspaceId).first();
      if (!existing) return json({ error: "not_found" }, 404);
      const currentValue = Number.isFinite(Number(parsed.data?.currentValue)) ? Math.max(0, Number(parsed.data.currentValue)) : Number(existing.current_value);
      const targetValue = Number.isFinite(Number(parsed.data?.targetValue)) && Number(parsed.data.targetValue) > 0 ? Number(parsed.data.targetValue) : Number(existing.target_value);
      const nowIso = new Date().toISOString();
      await env.DB.prepare("UPDATE workspace_goals SET current_value = ?, target_value = ?, updated_at = ? WHERE id = ? AND workspace_id = ?")
        .bind(currentValue, targetValue, nowIso, goalMatch[1], workspaceId).run();
      return json({ updated: true, id: goalMatch[1], currentValue, targetValue, updatedAt: nowIso });
    }
    if (request.method === "DELETE") {
      const info = await env.DB.prepare("DELETE FROM workspace_goals WHERE id = ? AND workspace_id = ?").bind(goalMatch[1], workspaceId).run();
      if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
      return json({ deleted: true, id: goalMatch[1] });
    }
    return json({ error: "method_not_allowed" }, 405);
  }

  // C) Sitemap Mini-Crawler (SSRF-hardened)
  if (isCrawlHistory && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, sitemap_url, pages_scanned, issues_count, summary_json, created_at FROM crawl_runs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 10",
    ).bind(workspaceId).all();
    return json({
      runs: (results || []).map((r) => ({
        id: r.id,
        sitemapUrl: r.sitemap_url,
        pagesScanned: Number(r.pages_scanned),
        issuesCount: Number(r.issues_count),
        summary: safeJsonParse(r.summary_json, {}),
        createdAt: r.created_at,
      })),
    });
  }

  if (isCrawlRun && request.method === "POST") {
    if (!checkRateLimit(`crawl:${workspaceId}`, 4, 60_000)) {
      return json({ error: "rate_limited", message: "Please wait before running another sitemap crawl." }, 429);
    }
    const parsed = await readJsonBody(request);
    if (parsed.error) return parsed.error;
    const sitemapCheck = validateSafePublicHttpsUrl(parsed.data?.sitemapUrl);
    if (!sitemapCheck.ok) return json({ error: sitemapCheck.error, message: "Enter a valid public HTTPS sitemap.xml URL." }, 400);

    let urls = [];
    try {
      const smRes = await fetch(sitemapCheck.url, {
        redirect: "manual",
        signal: AbortSignal.timeout(6000),
        headers: { "User-Agent": "OrgaRank-MiniCrawler/1.0" },
      });
      if (!smRes.ok) {
        return json({ error: "sitemap_fetch_failed", status: smRes.status, message: `Sitemap returned HTTP ${smRes.status}.` }, 502);
      }
      const xml = await readBoundedText(smRes, MAX_FETCH_BYTES);
      urls = parseSitemapUrls(xml, 10);
      if (urls.length === 0) {
        return json({ error: "no_urls_found", message: "No valid public HTTPS <loc> URLs found in sitemap." }, 400);
      }
    } catch {
      return json({ error: "sitemap_unreachable", message: "Could not fetch sitemap URL." }, 502);
    }

    const pages = [];
    const seenTitles = new Map();
    let issuesCount = 0;

    for (const targetUrl of urls) {
      const started = Date.now();
      try {
        const res = await fetch(targetUrl, {
          redirect: "manual",
          signal: AbortSignal.timeout(5000),
          headers: { "User-Agent": "OrgaRank-MiniCrawler/1.0" },
        });
        const ct = res.headers.get("content-type") || "";
        const html = ct.includes("text/html") ? await readBoundedText(res, 128 * 1024) : "";
        const seo = extractHtmlSeoSignals(html, res.headers.get("x-robots-tag") || "");
        const issues = [];
        if (res.status >= 400) issues.push(`HTTP ${res.status}`);
        if (!seo.title) issues.push("Missing <title>");
        if (!seo.description) issues.push("Missing meta description");
        if (!seo.canonicalUrl) issues.push("Missing canonical");
        if (seo.hasNoindex) issues.push("Noindex directive");
        if (seo.title) {
          const prevCount = seenTitles.get(seo.title.toLowerCase()) || 0;
          if (prevCount >= 1) issues.push("Duplicate <title>");
          seenTitles.set(seo.title.toLowerCase(), prevCount + 1);
        }
        issuesCount += issues.length;
        pages.push({ url: targetUrl, status: res.status, ms: Date.now() - started, ...seo, issues });
      } catch {
        issuesCount += 1;
        pages.push({ url: targetUrl, status: 0, ms: Date.now() - started, title: "", description: "", canonicalUrl: "", robotsMeta: "", hasNoindex: false, issues: ["Unreachable"] });
      }
    }

    const id = `crw_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const createdAt = new Date().toISOString();
    const summary = { pages };
    await env.DB.prepare(
      "INSERT INTO crawl_runs (id, workspace_id, sitemap_url, pages_scanned, issues_count, summary_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(id, workspaceId, sitemapCheck.url, pages.length, issuesCount, JSON.stringify(summary).slice(0, 48_000), userId, createdAt).run();
    await recordAudit(env, workspaceId, userId, userEmail, "crawl.completed", "crawl", id, { pages: pages.length, issues: issuesCount });
    return json({ run: { id, sitemapUrl: sitemapCheck.url, pagesScanned: pages.length, issuesCount, summary, createdAt } }, 201);
  }

  // D) Indexation Watchdog
  if (isWatchdogRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, url, label, last_status, is_indexed, has_noindex, canonical_url, robots_meta, title_tag, alert_on_noindex, last_checked_at, created_at
           FROM indexation_checks WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 40`,
      ).bind(workspaceId).all();
      return json({
        items: (results || []).map((r) => ({
          id: r.id,
          url: r.url,
          label: r.label,
          lastStatus: r.last_status,
          isIndexed: r.is_indexed === null ? null : Boolean(r.is_indexed),
          hasNoindex: Boolean(r.has_noindex),
          canonicalUrl: r.canonical_url,
          robotsMeta: r.robots_meta,
          titleTag: r.title_tag,
          alertOnNoindex: Boolean(r.alert_on_noindex),
          lastCheckedAt: r.last_checked_at,
          createdAt: r.created_at,
        })),
      });
    }
    if (request.method === "POST") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const check = validateSafePublicHttpsUrl(parsed.data?.url);
      if (!check.ok) return json({ error: check.error, message: "Enter a valid public HTTPS URL." }, 400);
      const label = String(parsed.data?.label || "").trim().slice(0, 80);
      const id = `idx_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const createdAt = new Date().toISOString();
      await env.DB.prepare(
        "INSERT INTO indexation_checks (id, workspace_id, url, label, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      ).bind(id, workspaceId, check.url, label, userId, createdAt).run();
      await recordAudit(env, workspaceId, userId, userEmail, "watchdog.added", "watchdog", id, { url: check.url });
      return json({ item: { id, url: check.url, label, lastStatus: null, isIndexed: null, hasNoindex: false, canonicalUrl: "", robotsMeta: "", titleTag: "", alertOnNoindex: true, lastCheckedAt: null, createdAt } }, 201);
    }
    return json({ error: "method_not_allowed" }, 405);
  }

  if (watchdogCheckMatch && request.method === "POST") {
    if (!checkRateLimit(`watchdog:${workspaceId}`, 12, 60_000)) return json({ error: "rate_limited" }, 429);
    const row = await env.DB.prepare("SELECT id, url FROM indexation_checks WHERE id = ? AND workspace_id = ? LIMIT 1")
      .bind(watchdogCheckMatch[1], workspaceId).first();
    if (!row) return json({ error: "not_found" }, 404);
    const check = validateSafePublicHttpsUrl(row.url);
    if (!check.ok) return json({ error: check.error }, 400);

    try {
      const res = await fetch(check.url, {
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
        headers: { "User-Agent": "OrgaRank-Watchdog/1.0" },
      });
      const ct = res.headers.get("content-type") || "";
      const html = ct.includes("text/html") ? await readBoundedText(res, 128 * 1024) : "";
      const seo = extractHtmlSeoSignals(html, res.headers.get("x-robots-tag") || "");
      const isIndexed = res.status >= 200 && res.status < 400 && !seo.hasNoindex ? 1 : 0;
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `UPDATE indexation_checks
            SET last_status = ?, is_indexed = ?, has_noindex = ?, canonical_url = ?, robots_meta = ?, title_tag = ?, last_checked_at = ?
          WHERE id = ? AND workspace_id = ?`,
      ).bind(res.status, isIndexed, seo.hasNoindex ? 1 : 0, seo.canonicalUrl, seo.robotsMeta, seo.title, nowIso, row.id, workspaceId).run();
      return json({
        id: row.id,
        url: row.url,
        lastStatus: res.status,
        isIndexed: Boolean(isIndexed),
        hasNoindex: seo.hasNoindex,
        canonicalUrl: seo.canonicalUrl,
        robotsMeta: seo.robotsMeta,
        titleTag: seo.title,
        lastCheckedAt: nowIso,
      });
    } catch {
      return json({ error: "unreachable", message: "Could not reach URL during indexation check." }, 502);
    }
  }

  if (watchdogMatch && request.method === "DELETE") {
    const info = await env.DB.prepare("DELETE FROM indexation_checks WHERE id = ? AND workspace_id = ?").bind(watchdogMatch[1], workspaceId).run();
    if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
    return json({ deleted: true, id: watchdogMatch[1] });
  }

  // E) Google Sheets Sync Config
  if (isSheetsSync) {
    if (request.method === "GET") {
      const row = await env.DB.prepare(
        "SELECT spreadsheet_url, sheet_tab, sync_frequency, include_sections_json, last_exported_at, updated_at FROM sheets_sync_configs WHERE workspace_id = ?",
      ).bind(workspaceId).first();
      return json({
        config: row
          ? {
              spreadsheetUrl: row.spreadsheet_url,
              sheetTab: row.sheet_tab,
              syncFrequency: row.sync_frequency,
              includeSections: safeJsonParse(row.include_sections_json, ["overview", "queries"]),
              lastExportedAt: row.last_exported_at,
              updatedAt: row.updated_at,
            }
          : { spreadsheetUrl: "", sheetTab: "OrgaRank_Data", syncFrequency: "daily", includeSections: ["overview", "queries", "opportunities"], lastExportedAt: null, updatedAt: null },
      });
    }
    if (request.method === "PUT") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const rawUrl = String(parsed.data?.spreadsheetUrl || "").trim().slice(0, 500);
      if (rawUrl && !rawUrl.startsWith("https://docs.google.com/spreadsheets/")) {
        return json({ error: "invalid_sheet_url", message: "Use a valid Google Sheets HTTPS URL (docs.google.com/spreadsheets/...)." }, 400);
      }
      const sheetTab = String(parsed.data?.sheetTab || "OrgaRank_Data").trim().slice(0, 60) || "OrgaRank_Data";
      const syncFrequency = ALLOWED_SYNC_FREQ.has(parsed.data?.syncFrequency) ? parsed.data.syncFrequency : "daily";
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO sheets_sync_configs (workspace_id, spreadsheet_url, sheet_tab, sync_frequency, include_sections_json, updated_at)
         VALUES (?, ?, ?, ?, '["overview","queries","opportunities"]', ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           spreadsheet_url = excluded.spreadsheet_url,
           sheet_tab = excluded.sheet_tab,
           sync_frequency = excluded.sync_frequency,
           updated_at = excluded.updated_at`,
      ).bind(workspaceId, rawUrl, sheetTab, syncFrequency, nowIso).run();
      await recordAudit(env, workspaceId, userId, userEmail, "sheets.config_updated", "sheets", workspaceId, { syncFrequency });
      return json({ config: { spreadsheetUrl: rawUrl, sheetTab, syncFrequency, includeSections: ["overview", "queries", "opportunities"], updatedAt: nowIso } });
    }
    return json({ error: "method_not_allowed" }, 405);
  }

  // F) 3-Step Onboarding Checklist State
  if (isOnboarding) {
    if (request.method === "GET") {
      const row = await env.DB.prepare(
        "SELECT brand_terms_done, alert_rule_done, google_connected_done, dismissed, updated_at FROM workspace_onboarding WHERE workspace_id = ?",
      ).bind(workspaceId).first();
      return json({
        onboarding: row
          ? {
              brandTermsDone: Boolean(row.brand_terms_done),
              alertRuleDone: Boolean(row.alert_rule_done),
              googleConnectedDone: Boolean(row.google_connected_done),
              dismissed: Boolean(row.dismissed),
              updatedAt: row.updated_at,
            }
          : { brandTermsDone: false, alertRuleDone: false, googleConnectedDone: false, dismissed: false, updatedAt: null },
      });
    }
    if (request.method === "PUT") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const b = parsed.data?.brandTermsDone ? 1 : 0;
      const a = parsed.data?.alertRuleDone ? 1 : 0;
      const g = parsed.data?.googleConnectedDone ? 1 : 0;
      const d = parsed.data?.dismissed ? 1 : 0;
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO workspace_onboarding (workspace_id, brand_terms_done, alert_rule_done, google_connected_done, dismissed, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           brand_terms_done = excluded.brand_terms_done,
           alert_rule_done = excluded.alert_rule_done,
           google_connected_done = excluded.google_connected_done,
           dismissed = excluded.dismissed,
           updated_at = excluded.updated_at`,
      ).bind(workspaceId, b, a, g, d, nowIso).run();
      return json({ onboarding: { brandTermsDone: Boolean(b), alertRuleDone: Boolean(a), googleConnectedDone: Boolean(g), dismissed: Boolean(d), updatedAt: nowIso } });
    }
    return json({ error: "method_not_allowed" }, 405);
  }

  return null;
}

/**
 * Phase 6 Workspace Lab Routes:
 * - Audit Log (/api/workspace/audit-log)
 * - Action Tasks with assignees & comments (/api/workspace/tasks)
 * - Saved Custom Views (/api/workspace/views)
 * - Scheduled Reports Config (/api/workspace/schedules)
 * - Core Web Vitals proxy via Google PageSpeed Insights API (/api/workspace/cwv) with SSRF guard + cache + rate limit
 * - Safe Public HTTPS Link Health Checker (/api/workspace/link-check) with SSRF guard
 */

const SESSION_COOKIE = "__Host-orgarank_session";
const MAX_BODY_BYTES = 64 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED_TASK_STATUS = new Set(["open", "in_progress", "done"]);
const ALLOWED_PRIORITY = new Set(["high", "medium", "low"]);
const ALLOWED_VIEW_SCOPE = new Set(["queries", "pages", "opportunities", "lab"]);
const ALLOWED_FREQ = new Set(["weekly", "biweekly", "monthly"]);
const encoder = new TextEncoder();

// Lightweight in-memory query cache & rate-limit shield
const cwvCache = new Map();
const rateLimitBuckets = new Map();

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

function checkRateLimit(bucketKey, maxPerWindow = 10, windowMs = 60_000) {
  const now = Date.now();
  const prev = rateLimitBuckets.get(bucketKey);
  if (!prev || now - prev.start > windowMs) {
    rateLimitBuckets.set(bucketKey, { start: now, count: 1 });
    return true;
  }
  if (prev.count >= maxPerWindow) return false;
  prev.count += 1;
  return true;
}

function isPrivateHost(hostname) {
  const host = String(hostname || "").toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  if (host === "::1" || host === "::" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80:")) {
    return true;
  }
  const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function validateSafePublicHttpsUrl(rawUrl) {
  const raw = String(rawUrl || "").trim();
  if (!raw || raw.length > 1000) return { ok: false, error: "invalid_url" };
  let parsed;
  try { parsed = new URL(raw); } catch { return { ok: false, error: "invalid_url" }; }
  if (parsed.protocol !== "https:") return { ok: false, error: "https_required" };
  if (parsed.username || parsed.password) return { ok: false, error: "credentials_not_allowed" };
  if (parsed.port && parsed.port !== "443") return { ok: false, error: "port_not_allowed" };
  if (isPrivateHost(parsed.hostname)) return { ok: false, error: "private_host_blocked" };
  return { ok: true, url: parsed.toString() };
}

async function readJsonBody(request) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return { error: json({ error: "unsupported_media_type" }, 415) };
  }
  let text;
  try { text = await request.text(); } catch { return { error: json({ error: "invalid_request" }, 400) }; }
  if (text.length > MAX_BODY_BYTES) return { error: json({ error: "request_too_large" }, 413) };
  try { return { data: JSON.parse(text) }; } catch { return { error: json({ error: "invalid_json" }, 400) }; }
}

async function authenticateWorkspace(request, env) {
  if (!env.DB) return { error: json({ error: "service_unavailable" }, 503) };
  const token = parseCookie(request.headers.get("Cookie") || "", SESSION_COOKIE);
  if (!token) return { error: json({ error: "unauthorized" }, 401) };

  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");

  const session = await env.DB.prepare(
    `SELECT u.id AS user_id, u.email AS user_email, wm.workspace_id, wm.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN workspace_memberships wm ON wm.user_id = u.id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
      ORDER BY wm.created_at ASC
      LIMIT 1`,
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
      String(action || "").slice(0, 80),
      String(targetType || "workspace").slice(0, 40),
      String(targetId || "").slice(0, 80),
      JSON.stringify(metadata).slice(0, 1000),
      new Date().toISOString(),
    ).run();
  } catch {
    // Non-blocking audit logging
  }
}

export async function handlePhase6LabRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  const isAudit = path === "/api/workspace/audit-log";
  const isTasksRoot = path === "/api/workspace/tasks";
  const taskCommentMatch = path.match(/^\/api\/workspace\/tasks\/([a-zA-Z0-9_-]{8,64})\/comments$/);
  const taskMatch = path.match(/^\/api\/workspace\/tasks\/([a-zA-Z0-9_-]{8,64})$/);
  const isViewsRoot = path === "/api/workspace/views";
  const viewMatch = path.match(/^\/api\/workspace\/views\/([a-zA-Z0-9_-]{8,64})$/);
  const isSchedulesRoot = path === "/api/workspace/schedules";
  const scheduleMatch = path.match(/^\/api\/workspace\/schedules\/([a-zA-Z0-9_-]{8,64})$/);
  const isCwv = path === "/api/workspace/cwv";
  const isLinkCheck = path === "/api/workspace/link-check";

  if (
    !isAudit &&
    !isTasksRoot &&
    !taskCommentMatch &&
    !taskMatch &&
    !isViewsRoot &&
    !viewMatch &&
    !isSchedulesRoot &&
    !scheduleMatch &&
    !isCwv &&
    !isLinkCheck
  ) {
    return null;
  }

  const isMutation = request.method !== "GET" && request.method !== "HEAD";
  if (isMutation && !sameOrigin(request)) return json({ error: "invalid_origin" }, 403);

  const auth = await authenticateWorkspace(request, env);
  if (auth.error) return auth.error;
  const { userId, userEmail, workspaceId } = auth;

  // 1. Audit Log
  if (isAudit) {
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
    const { results } = await env.DB.prepare(
      `SELECT id, actor_email, action, target_type, target_id, metadata_json, created_at
         FROM workspace_audit_logs
        WHERE workspace_id = ?
        ORDER BY created_at DESC
        LIMIT 80`,
    ).bind(workspaceId).all();
    return json({
      logs: (results || []).map((row) => {
        let metadata = {};
        try { metadata = JSON.parse(row.metadata_json || "{}"); } catch { metadata = {}; }
        return {
          id: row.id,
          actorEmail: row.actor_email,
          action: row.action,
          targetType: row.target_type,
          targetId: row.target_id,
          metadata,
          createdAt: row.created_at,
        };
      }),
    });
  }

  // 2. Action Tasks & Comments
  if (isTasksRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, title, target_url, status, priority, assignee_email, due_date, comments_json, created_at, updated_at
           FROM action_tasks
          WHERE workspace_id = ?
          ORDER BY updated_at DESC
          LIMIT 100`,
      ).bind(workspaceId).all();
      return json({
        tasks: (results || []).map((row) => {
          let comments = [];
          try { comments = JSON.parse(row.comments_json || "[]"); } catch { comments = []; }
          return {
            id: row.id,
            title: row.title,
            targetUrl: row.target_url,
            status: row.status,
            priority: row.priority,
            assigneeEmail: row.assignee_email,
            dueDate: row.due_date,
            comments,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
          };
        }),
      });
    }

    if (request.method === "POST") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const title = String(parsed.data?.title || "").trim().slice(0, 160);
      if (!title) return json({ error: "title_required" }, 400);
      const rawUrl = String(parsed.data?.targetUrl || "").trim().slice(0, 400);
      const targetUrl = rawUrl && (rawUrl.startsWith("https://") || rawUrl.startsWith("/")) ? rawUrl : "";
      const priority = ALLOWED_PRIORITY.has(parsed.data?.priority) ? parsed.data.priority : "medium";
      const rawAssignee = String(parsed.data?.assigneeEmail || "").trim().toLowerCase().slice(0, 200);
      const assigneeEmail = rawAssignee && EMAIL_RE.test(rawAssignee) ? rawAssignee : "";
      const dueDate = parsed.data?.dueDate ? String(parsed.data.dueDate).slice(0, 20) : null;

      const id = `tsk_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO action_tasks
           (id, workspace_id, title, target_url, status, priority, assignee_email, due_date, comments_json, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'open', ?, ?, ?, '[]', ?, ?, ?)`,
      ).bind(id, workspaceId, title, targetUrl, priority, assigneeEmail, dueDate, userId, nowIso, nowIso).run();

      await recordAudit(env, workspaceId, userId, userEmail, "task.created", "task", id, { title, priority });
      return json({
        task: { id, title, targetUrl, status: "open", priority, assigneeEmail, dueDate, comments: [], createdAt: nowIso, updatedAt: nowIso },
      }, 201);
    }

    return json({ error: "method_not_allowed" }, 405);
  }

  if (taskCommentMatch) {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    const taskId = taskCommentMatch[1];
    const parsed = await readJsonBody(request);
    if (parsed.error) return parsed.error;
    const text = String(parsed.data?.text || "").trim().slice(0, 500);
    if (!text) return json({ error: "comment_required" }, 400);

    const row = await env.DB.prepare(
      "SELECT comments_json FROM action_tasks WHERE id = ? AND workspace_id = ? LIMIT 1",
    ).bind(taskId, workspaceId).first();
    if (!row) return json({ error: "not_found" }, 404);

    let comments = [];
    try { comments = JSON.parse(row.comments_json || "[]"); } catch { comments = []; }
    const entry = {
      id: `cmt_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
      authorEmail: userEmail,
      text,
      createdAt: new Date().toISOString(),
    };
    const nextComments = [...comments.slice(-29), entry];
    const nowIso = new Date().toISOString();
    await env.DB.prepare(
      "UPDATE action_tasks SET comments_json = ?, updated_at = ? WHERE id = ? AND workspace_id = ?",
    ).bind(JSON.stringify(nextComments), nowIso, taskId, workspaceId).run();

    await recordAudit(env, workspaceId, userId, userEmail, "task.comment_added", "task", taskId);
    return json({ comment: entry, comments: nextComments }, 201);
  }

  if (taskMatch) {
    const taskId = taskMatch[1];
    if (request.method === "PATCH") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const existing = await env.DB.prepare(
        "SELECT id, status, priority, assignee_email FROM action_tasks WHERE id = ? AND workspace_id = ? LIMIT 1",
      ).bind(taskId, workspaceId).first();
      if (!existing) return json({ error: "not_found" }, 404);

      const status = ALLOWED_TASK_STATUS.has(parsed.data?.status) ? parsed.data.status : existing.status;
      const priority = ALLOWED_PRIORITY.has(parsed.data?.priority) ? parsed.data.priority : existing.priority;
      const rawAssignee = parsed.data?.assigneeEmail !== undefined
        ? String(parsed.data.assigneeEmail || "").trim().toLowerCase().slice(0, 200)
        : existing.assignee_email;
      const assigneeEmail = rawAssignee && EMAIL_RE.test(rawAssignee) ? rawAssignee : "";
      const nowIso = new Date().toISOString();

      await env.DB.prepare(
        "UPDATE action_tasks SET status = ?, priority = ?, assignee_email = ?, updated_at = ? WHERE id = ? AND workspace_id = ?",
      ).bind(status, priority, assigneeEmail, nowIso, taskId, workspaceId).run();

      await recordAudit(env, workspaceId, userId, userEmail, "task.updated", "task", taskId, { status, priority });
      return json({ updated: true, id: taskId, status, priority, assigneeEmail, updatedAt: nowIso });
    }

    if (request.method === "DELETE") {
      const info = await env.DB.prepare("DELETE FROM action_tasks WHERE id = ? AND workspace_id = ?")
        .bind(taskId, workspaceId).run();
      if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
      await recordAudit(env, workspaceId, userId, userEmail, "task.deleted", "task", taskId);
      return json({ deleted: true, id: taskId });
    }

    return json({ error: "method_not_allowed" }, 405);
  }

  // 3. Saved Custom Views
  if (isViewsRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        "SELECT id, name, scope, filters_json, created_at FROM saved_views WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 40",
      ).bind(workspaceId).all();
      return json({
        views: (results || []).map((row) => {
          let filters = {};
          try { filters = JSON.parse(row.filters_json || "{}"); } catch { filters = {}; }
          return { id: row.id, name: row.name, scope: row.scope, filters, createdAt: row.created_at };
        }),
      });
    }

    if (request.method === "POST") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const name = String(parsed.data?.name || "").trim().slice(0, 80);
      const scope = ALLOWED_VIEW_SCOPE.has(parsed.data?.scope) ? parsed.data.scope : "queries";
      if (!name) return json({ error: "name_required" }, 400);
      const filters = parsed.data?.filters && typeof parsed.data.filters === "object" ? parsed.data.filters : {};
      const id = `vw_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const createdAt = new Date().toISOString();
      await env.DB.prepare(
        "INSERT INTO saved_views (id, workspace_id, name, scope, filters_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).bind(id, workspaceId, name, scope, JSON.stringify(filters).slice(0, 2000), userId, createdAt).run();
      await recordAudit(env, workspaceId, userId, userEmail, "view.saved", "view", id, { name, scope });
      return json({ view: { id, name, scope, filters, createdAt } }, 201);
    }

    return json({ error: "method_not_allowed" }, 405);
  }

  if (viewMatch) {
    if (request.method !== "DELETE") return json({ error: "method_not_allowed" }, 405);
    const info = await env.DB.prepare("DELETE FROM saved_views WHERE id = ? AND workspace_id = ?")
      .bind(viewMatch[1], workspaceId).run();
    if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
    return json({ deleted: true, id: viewMatch[1] });
  }

  // 4. Scheduled Reports Config
  if (isSchedulesRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, label, frequency, day_of_week, recipients_json, include_sections_json, enabled, last_sent_at, created_at
           FROM scheduled_reports
          WHERE workspace_id = ?
          ORDER BY created_at DESC
          LIMIT 20`,
      ).bind(workspaceId).all();
      return json({
        schedules: (results || []).map((row) => {
          let recipients = [];
          let sections = [];
          try { recipients = JSON.parse(row.recipients_json || "[]"); } catch { recipients = []; }
          try { sections = JSON.parse(row.include_sections_json || "[]"); } catch { sections = []; }
          return {
            id: row.id,
            label: row.label,
            frequency: row.frequency,
            dayOfWeek: row.day_of_week,
            recipients,
            sections,
            enabled: Boolean(row.enabled),
            lastSentAt: row.last_sent_at || null,
            createdAt: row.created_at,
          };
        }),
      });
    }

    if (request.method === "POST") {
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const label = String(parsed.data?.label || "").trim().slice(0, 80);
      if (!label) return json({ error: "label_required" }, 400);
      const frequency = ALLOWED_FREQ.has(parsed.data?.frequency) ? parsed.data.frequency : "weekly";
      const dayOfWeek = String(parsed.data?.dayOfWeek || "monday").toLowerCase().slice(0, 12);
      const rawRecipients = Array.isArray(parsed.data?.recipients)
        ? parsed.data.recipients
        : String(parsed.data?.recipients || "").split(/[,;\s]+/);
      const recipients = rawRecipients.map((e) => String(e).trim().toLowerCase()).filter((e) => EMAIL_RE.test(e)).slice(0, 10);
      const sections = Array.isArray(parsed.data?.sections)
        ? parsed.data.sections.map((s) => String(s).slice(0, 30)).slice(0, 6)
        : ["overview", "queries", "opportunities"];

      const id = `sch_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const createdAt = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO scheduled_reports
           (id, workspace_id, label, frequency, day_of_week, recipients_json, include_sections_json, enabled, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      ).bind(id, workspaceId, label, frequency, dayOfWeek, JSON.stringify(recipients), JSON.stringify(sections), userId, createdAt).run();
      await recordAudit(env, workspaceId, userId, userEmail, "schedule.created", "schedule", id, { label, frequency });
      return json({ schedule: { id, label, frequency, dayOfWeek, recipients, sections, enabled: true, lastSentAt: null, createdAt } }, 201);
    }

    return json({ error: "method_not_allowed" }, 405);
  }

  if (scheduleMatch) {
    if (request.method !== "DELETE") return json({ error: "method_not_allowed" }, 405);
    const info = await env.DB.prepare("DELETE FROM scheduled_reports WHERE id = ? AND workspace_id = ?")
      .bind(scheduleMatch[1], workspaceId).run();
    if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
    await recordAudit(env, workspaceId, userId, userEmail, "schedule.deleted", "schedule", scheduleMatch[1]);
    return json({ deleted: true, id: scheduleMatch[1] });
  }

  // 5. Real Core Web Vitals via Google PageSpeed Insights API (with SSRF guard, cache & rate limit)
  if (isCwv) {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!checkRateLimit(`cwv:${workspaceId}`, 8, 60_000)) {
      return json({ error: "rate_limited", message: "Please wait a moment before running another speed check." }, 429);
    }
    const parsed = await readJsonBody(request);
    if (parsed.error) return parsed.error;
    const targetCheck = validateSafePublicHttpsUrl(parsed.data?.url);
    if (!targetCheck.ok) return json({ error: targetCheck.error }, 400);
    const strategy = parsed.data?.strategy === "desktop" ? "desktop" : "mobile";

    const cacheKey = `${strategy}:${targetCheck.url}`;
    const cached = cwvCache.get(cacheKey);
    if (cached && Date.now() - cached.at < 10 * 60_000) {
      return json({ ...cached.data, cached: true });
    }

    const psiUrl = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
    psiUrl.searchParams.set("url", targetCheck.url);
    psiUrl.searchParams.set("strategy", strategy);
    psiUrl.searchParams.append("category", "performance");
    psiUrl.searchParams.append("category", "seo");
    if (env.PAGESPEED_API_KEY) psiUrl.searchParams.set("key", env.PAGESPEED_API_KEY);

    try {
      const psiRes = await fetch(psiUrl.toString(), { signal: AbortSignal.timeout(15000) });
      if (!psiRes.ok) {
        return json({
          error: "pagespeed_unavailable",
          message: "PageSpeed Insights quota or API access is currently unavailable for this URL.",
          status: psiRes.status,
        }, 502);
      }
      const psi = await psiRes.json();
      const lhr = psi?.lighthouseResult;
      const audits = lhr?.audits || {};
      const data = {
        url: targetCheck.url,
        strategy,
        performanceScore: Math.round((lhr?.categories?.performance?.score ?? 0) * 100),
        seoScore: Math.round((lhr?.categories?.seo?.score ?? 0) * 100),
        metrics: {
          lcp: audits["largest-contentful-paint"]?.displayValue || "—",
          cls: audits["cumulative-layout-shift"]?.displayValue || "—",
          inp: audits["interaction-to-next-paint"]?.displayValue || audits["total-blocking-time"]?.displayValue || "—",
          fcp: audits["first-contentful-paint"]?.displayValue || "—",
          ttfb: audits["server-response-time"]?.displayValue || "—",
        },
        fetchedAt: new Date().toISOString(),
      };
      cwvCache.set(cacheKey, { at: Date.now(), data });
      await recordAudit(env, workspaceId, userId, userEmail, "cwv.checked", "url", targetCheck.url, { strategy, score: data.performanceScore });
      return json({ ...data, cached: false });
    } catch {
      return json({
        error: "pagespeed_timeout",
        message: "Speed check timed out while contacting PageSpeed Insights.",
      }, 504);
    }
  }

  // 6. Safe Public HTTPS Link Health Checker
  if (isLinkCheck) {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!checkRateLimit(`link:${workspaceId}`, 12, 60_000)) {
      return json({ error: "rate_limited" }, 429);
    }
    const parsed = await readJsonBody(request);
    if (parsed.error) return parsed.error;
    const rawUrls = Array.isArray(parsed.data?.urls) ? parsed.data.urls.slice(0, 8) : [];
    if (rawUrls.length === 0) return json({ error: "urls_required" }, 400);

    const results = [];
    for (const candidate of rawUrls) {
      const check = validateSafePublicHttpsUrl(candidate);
      if (!check.ok) {
        results.push({ url: String(candidate || "").slice(0, 200), ok: false, status: 0, error: check.error, ms: 0 });
        continue;
      }
      const started = Date.now();
      try {
        const res = await fetch(check.url, {
          method: "HEAD",
          redirect: "manual",
          signal: AbortSignal.timeout(4500),
          headers: { "User-Agent": "OrgaRank-HealthCheck/1.0" },
        });
        results.push({
          url: check.url,
          ok: res.status >= 200 && res.status < 400,
          status: res.status,
          error: "",
          ms: Date.now() - started,
        });
      } catch {
        results.push({ url: check.url, ok: false, status: 0, error: "unreachable", ms: Date.now() - started });
      }
    }
    return json({ results, checkedAt: new Date().toISOString() });
  }

  return null;
}

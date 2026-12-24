/**
 * OrgaRank MCP (Model Context Protocol) Streamable HTTP Server & Token Manager
 * Pure Web Standard APIs — runs identically in Cloudflare Workers and local Node.js.
 *
 * Security invariants:
 * - Tokens use 256 bits of CSPRNG entropy (`or_mcp_<64 hex>`).
 * - Only SHA-256 `token_hash` and a short display `token_prefix` are stored in DB.
 * - Plaintext tokens are returned exactly once on creation and never logged or re-exposed.
 * - Every MCP tool strictly enforces `read` vs `write` scopes and `workspace_id` isolation.
 * - Every mutating tool writes a non-blocking audit log entry (`mcp:<prefix>`).
 * - Token management routes require session cookie, owner/admin role, and Same-Origin CSRF.
 */

import {
  auditSnippetOpportunities,
  buildQuickWinMatrix,
  parseGscCsvImport,
} from "../src/lib/phase6-analytics.js";
import { sanitizeBranding } from "./agency-suite.js";

const SESSION_COOKIE = "__Host-orgarank_session";
const MCP_PROTOCOL_VERSION = "2025-03-26";
const SERVER_INFO = { name: "orgarank-mcp", version: "1.0.0" };
const MAX_BODY_BYTES = 64 * 1024;
const TOKEN_PREFIX = "or_mcp_";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const ALLOWED_SCOPES = new Set(["read", "write"]);
const ALLOWED_TASK_STATUS = new Set(["open", "in_progress", "done"]);
const ALLOWED_PRIORITY = new Set(["high", "medium", "low"]);
const ALLOWED_ANN_CATEGORY = new Set([
  "title_meta",
  "content_update",
  "internal_links",
  "technical_fix",
  "other",
]);
const ALLOWED_ANN_STATUS = new Set(["planned", "in_progress", "done"]);
const ALLOWED_VIEW_SCOPE = new Set(["queries", "pages", "opportunities", "lab"]);
const ALLOWED_FREQ = new Set(["weekly", "biweekly", "monthly"]);
const ALLOWED_DAYS = new Set([
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
]);

const encoder = new TextEncoder();
const mcpRateBuckets = new Map();

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extraHeaders,
    },
  });
}

function rpcResult(id, result) {
  return json({ jsonrpc: "2.0", id: id ?? null, result });
}

function rpcError(id, code, message, httpStatus = 200) {
  return json(
    { jsonrpc: "2.0", id: id ?? null, error: { code, message } },
    httpStatus,
  );
}

function toolText(payload, isError = false) {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    isError,
  };
}

function parseCookie(header = "", name) {
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 1 || part.slice(0, separator).trim() !== name) continue;
    const value = part.slice(separator + 1).trim();
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }
  return null;
}

function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function generateMcpToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${TOKEN_PREFIX}${hex}`;
}

function checkRateLimit(bucketKey, maxPerMinute = 60) {
  const now = Date.now();
  const prev = mcpRateBuckets.get(bucketKey);
  if (!prev || now - prev.start > 60_000) {
    mcpRateBuckets.set(bucketKey, { start: now, count: 1 });
    return true;
  }
  if (prev.count >= maxPerMinute) return false;
  prev.count += 1;
  return true;
}

function safeJsonParse(raw, fallback) {
  try {
    return JSON.parse(raw || "");
  } catch {
    return fallback;
  }
}

function sanitizeSafeTargetUrl(rawUrl) {
  const value = String(rawUrl || "").trim().slice(0, 400);
  if (!value) return "";
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === "https:" && !parsed.username && !parsed.password) {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

async function readJsonBody(request) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return { error: json({ error: "unsupported_media_type" }, 415) };
  }
  let text;
  try {
    text = await request.text();
  } catch {
    return { error: json({ error: "invalid_request" }, 400) };
  }
  if (text.length > MAX_BODY_BYTES) {
    return { error: json({ error: "request_too_large" }, 413) };
  }
  try {
    return { data: JSON.parse(text) };
  } catch {
    return { error: json({ error: "invalid_json" }, 400) };
  }
}

async function authenticateSession(request, env) {
  if (!env.DB) return { error: json({ error: "service_unavailable" }, 503) };
  const token = parseCookie(request.headers.get("Cookie") || "", SESSION_COOKIE);
  if (!token) return { error: json({ error: "unauthorized" }, 401) };

  const tokenHash = await sha256Hex(token);
  const session = await env.DB.prepare(
    `SELECT u.id AS user_id, u.email AS user_email, wm.workspace_id, wm.role
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN workspace_memberships wm ON wm.user_id = u.id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
      ORDER BY wm.created_at ASC
      LIMIT 1`,
  )
    .bind(tokenHash, Date.now())
    .first();

  if (!session) return { error: json({ error: "unauthorized" }, 401) };
  return {
    userId: session.user_id,
    userEmail: session.user_email,
    workspaceId: session.workspace_id,
    role: session.role,
  };
}

async function authenticateMcpBearer(request, env) {
  if (!env.DB) return { error: json({ error: "service_unavailable" }, 503) };
  const authHeader = request.headers.get("Authorization") || "";
  const match = authHeader.match(/^Bearer\s+(or_mcp_[a-f0-9]{64})$/i);
  if (!match) {
    return {
      error: json(
        {
          error: "unauthorized",
          message: "Provide a valid Authorization: Bearer or_mcp_... token.",
        },
        401,
        { "WWW-Authenticate": 'Bearer realm="orgarank-mcp"' },
      ),
    };
  }

  const rawToken = match[1];
  const tokenHash = await sha256Hex(rawToken);
  const row = await env.DB.prepare(
    `SELECT id, workspace_id, name, token_prefix, scopes_json, created_by, expires_at, revoked_at
       FROM mcp_tokens
      WHERE token_hash = ?
      LIMIT 1`,
  )
    .bind(tokenHash)
    .first();

  if (!row || row.revoked_at) {
    return {
      error: json({ error: "invalid_token", message: "MCP token is invalid or revoked." }, 401),
    };
  }

  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
    return {
      error: json({ error: "token_expired", message: "MCP token has expired." }, 401),
    };
  }

  if (!checkRateLimit(`mcp:${row.id}`, 60)) {
    return {
      error: json(
        { error: "rate_limited", message: "Rate limit exceeded (60 requests/minute)." },
        429,
      ),
    };
  }

  const parsedScopes = safeJsonParse(row.scopes_json, ["read"]);
  const scopes = Array.isArray(parsedScopes)
    ? parsedScopes.filter((s) => ALLOWED_SCOPES.has(s))
    : ["read"];
  if (!scopes.includes("read")) scopes.unshift("read");

  // Best-effort last_used_at tracking
  try {
    await env.DB.prepare("UPDATE mcp_tokens SET last_used_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), row.id)
      .run();
  } catch {
    // Non-blocking
  }

  return {
    tokenId: row.id,
    workspaceId: row.workspace_id,
    tokenName: row.name,
    tokenPrefix: row.token_prefix,
    createdBy: row.created_by,
    scopes,
  };
}

async function recordAudit(
  env,
  workspaceId,
  actorUserId,
  actorEmail,
  action,
  targetType,
  targetId,
  metadata = {},
) {
  try {
    await env.DB.prepare(
      `INSERT INTO workspace_audit_logs
         (id, workspace_id, actor_user_id, actor_email, action, target_type, target_id, metadata_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        `aud_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
        workspaceId,
        actorUserId || null,
        String(actorEmail || "").slice(0, 200),
        String(action || "").slice(0, 80),
        String(targetType || "workspace").slice(0, 40),
        String(targetId || "").slice(0, 80),
        JSON.stringify(metadata).slice(0, 1000),
        new Date().toISOString(),
      )
      .run();
  } catch {
    // Non-blocking audit logging
  }
}

export const MCP_TOOLS = [
  // ── 11 Read Tools ──────────────────────────────────────────────────────────
  {
    name: "orgarank_workspace_overview",
    scope: "read",
    description:
      "Return high-level summary counts, brand terms, alert rules, branding name, and latest snapshot for the authenticated workspace.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "orgarank_list_tasks",
    scope: "read",
    description: "List SEO action tasks in the workspace with optional status filter.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["open", "in_progress", "done"] },
        limit: { type: "number", minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_list_annotations",
    scope: "read",
    description: "List SEO change log annotations recorded on the workspace timeline.",
    inputSchema: {
      type: "object",
      properties: {
        status: { type: "string", enum: ["planned", "in_progress", "done"] },
        limit: { type: "number", minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_list_watchlist",
    scope: "read",
    description: "List tracked SEO queries and pages on the workspace watchlist.",
    inputSchema: {
      type: "object",
      properties: {
        kind: { type: "string", enum: ["query", "page"] },
        limit: { type: "number", minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_list_views",
    scope: "read",
    description: "List saved custom filter views in the workspace.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "orgarank_list_schedules",
    scope: "read",
    description: "List automated scheduled report digest configurations.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "orgarank_list_snapshots",
    scope: "read",
    description: "List historical SEO report snapshots (clicks, impressions, CTR, health score).",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", minimum: 1, maximum: 50 } },
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_get_branding",
    scope: "read",
    description: "Fetch white-label agency branding settings for this workspace.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "orgarank_get_audit_log",
    scope: "read",
    description: "Read recent workspace audit log entries including AI/MCP actions.",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "number", minimum: 1, maximum: 100 } },
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_analyze_quick_wins",
    scope: "read",
    description:
      "Analyze an array of search queries to classify quick wins, defend, big bets, and underperforming CTR snippets.",
    inputSchema: {
      type: "object",
      properties: {
        queries: {
          type: "array",
          items: {
            type: "object",
            properties: {
              query: { type: "string" },
              clicks: { type: "number" },
              impressions: { type: "number" },
              position: { type: "number" },
              ctr: { type: "number" },
            },
            required: ["query", "clicks", "impressions", "position"],
          },
          maxItems: 100,
        },
      },
      required: ["queries"],
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_parse_gsc_csv",
    scope: "read",
    description:
      "Parse exported Google Search Console CSV text and return structured rows plus summary totals.",
    inputSchema: {
      type: "object",
      properties: {
        csv: { type: "string", description: "Raw CSV string exported from Google Search Console." },
      },
      required: ["csv"],
      additionalProperties: false,
    },
  },

  // ── 9 Write Tools ──────────────────────────────────────────────────────────
  {
    name: "orgarank_create_task",
    scope: "write",
    description: "Create a new SEO action task in the workspace.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1, maxLength: 160 },
        targetUrl: { type: "string", maxLength: 400 },
        priority: { type: "string", enum: ["high", "medium", "low"] },
        assigneeEmail: { type: "string", maxLength: 200 },
        dueDate: { type: "string", description: "Optional YYYY-MM-DD due date." },
      },
      required: ["title"],
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_update_task",
    scope: "write",
    description: "Update status, priority, or assignee of an existing action task.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        status: { type: "string", enum: ["open", "in_progress", "done"] },
        priority: { type: "string", enum: ["high", "medium", "low"] },
        assigneeEmail: { type: "string" },
      },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_add_task_comment",
    scope: "write",
    description: "Append a comment note to an existing workspace action task.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        text: { type: "string", minLength: 1, maxLength: 500 },
      },
      required: ["id", "text"],
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_delete_task",
    scope: "write",
    description: "Permanently delete an action task from the workspace.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" } },
      required: ["id"],
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_create_annotation",
    scope: "write",
    description: "Create a new SEO change log annotation on the workspace timeline.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", minLength: 1, maxLength: 140 },
        target: { type: "string", minLength: 1, maxLength: 240 },
        category: {
          type: "string",
          enum: ["title_meta", "content_update", "internal_links", "technical_fix", "other"],
        },
        status: { type: "string", enum: ["planned", "in_progress", "done"] },
        changeDate: { type: "string", description: "YYYY-MM-DD" },
        notes: { type: "string", maxLength: 1000 },
      },
      required: ["title", "target"],
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_save_view",
    scope: "write",
    description: "Save a named custom filter view for queries, pages, opportunities, or lab.",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", minLength: 1, maxLength: 80 },
        scope: { type: "string", enum: ["queries", "pages", "opportunities", "lab"] },
        filters: { type: "object" },
      },
      required: ["name"],
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_create_schedule",
    scope: "write",
    description: "Create an automated weekly, biweekly, or monthly email report schedule.",
    inputSchema: {
      type: "object",
      properties: {
        label: { type: "string", minLength: 1, maxLength: 80 },
        frequency: { type: "string", enum: ["weekly", "biweekly", "monthly"] },
        dayOfWeek: { type: "string" },
        recipients: { type: "array", items: { type: "string" }, maxItems: 10 },
        sections: { type: "array", items: { type: "string" }, maxItems: 6 },
      },
      required: ["label"],
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_update_branding",
    scope: "write",
    description: "Update white-label agency branding (name, HTTPS logo URL, accent hex color, footer note).",
    inputSchema: {
      type: "object",
      properties: {
        agencyName: { type: "string", maxLength: 80 },
        logoUrl: { type: "string", maxLength: 500 },
        accentColor: { type: "string", pattern: "^#[0-9a-fA-F]{6}$" },
        hideOrgarankBrand: { type: "boolean" },
        footerNote: { type: "string", maxLength: 200 },
      },
      additionalProperties: false,
    },
  },
  {
    name: "orgarank_update_brand_terms",
    scope: "write",
    description: "Replace the workspace branded-vs-non-branded keyword list.",
    inputSchema: {
      type: "object",
      properties: {
        terms: { type: "array", items: { type: "string" }, maxItems: 50 },
      },
      required: ["terms"],
      additionalProperties: false,
    },
  },
];

const MCP_RESOURCES = [
  {
    uri: "orgarank://workspace/overview",
    name: "Workspace Overview",
    description: "Live counts, brand terms, alert rules, and latest SEO snapshot.",
    mimeType: "application/json",
  },
  {
    uri: "orgarank://workspace/tasks",
    name: "SEO Action Tasks",
    description: "All open, in-progress, and completed SEO tasks with comments.",
    mimeType: "application/json",
  },
  {
    uri: "orgarank://workspace/annotations",
    name: "SEO Annotations",
    description: "Change log annotations tracked on the workspace timeline.",
    mimeType: "application/json",
  },
  {
    uri: "orgarank://workspace/audit-log",
    name: "Workspace Audit Log",
    description: "Recent security and AI/MCP activity events.",
    mimeType: "application/json",
  },
];

const MCP_PROMPTS = [
  {
    name: "seo_drop_investigation",
    description: "Investigate a sudden drop in organic clicks using workspace snapshots, annotations, and tasks.",
    arguments: [{ name: "timeframe", description: "e.g., last 14 days", required: false }],
  },
  {
    name: "weekly_executive_digest",
    description: "Draft a concise executive SEO update summarizing wins, risks, and next actions.",
    arguments: [{ name: "audience", description: "e.g., founder, client, product team", required: false }],
  },
  {
    name: "quick_win_action_plan",
    description: "Turn high-impression page-1/page-2 queries into prioritized action tasks.",
    arguments: [{ name: "maxTasks", description: "Maximum number of tasks to propose", required: false }],
  },
];

async function buildWorkspaceOverview(env, workspaceId) {
  const [
    tasksRow,
    annRow,
    watchRow,
    viewsRow,
    schedRow,
    snapRow,
    brandTermsRow,
    alertsRow,
    brandingRow,
  ] = await Promise.all([
    env.DB.prepare("SELECT COUNT(*) AS c FROM action_tasks WHERE workspace_id = ?").bind(workspaceId).first(),
    env.DB.prepare("SELECT COUNT(*) AS c FROM seo_annotations WHERE workspace_id = ?").bind(workspaceId).first(),
    env.DB.prepare("SELECT COUNT(*) AS c FROM tracked_targets WHERE workspace_id = ?").bind(workspaceId).first(),
    env.DB.prepare("SELECT COUNT(*) AS c FROM saved_views WHERE workspace_id = ?").bind(workspaceId).first(),
    env.DB.prepare("SELECT COUNT(*) AS c FROM scheduled_reports WHERE workspace_id = ?").bind(workspaceId).first(),
    env.DB.prepare(
      `SELECT id, site_label, range_start, range_end, clicks, impressions, ctr, avg_position, health_score, created_at
         FROM report_snapshots WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 1`,
    ).bind(workspaceId).first(),
    env.DB.prepare("SELECT terms_json, updated_at FROM workspace_brand_terms WHERE workspace_id = ?").bind(workspaceId).first(),
    env.DB.prepare(
      `SELECT clicks_drop_pct, impressions_drop_pct, sessions_drop_pct, min_baseline_clicks, min_baseline_impressions
         FROM workspace_alert_rules WHERE workspace_id = ?`,
    ).bind(workspaceId).first(),
    env.DB.prepare(
      "SELECT agency_name, accent_color, hide_orgarank_brand FROM workspace_branding WHERE workspace_id = ?",
    ).bind(workspaceId).first(),
  ]);

  return {
    counts: {
      tasks: Number(tasksRow?.c || 0),
      annotations: Number(annRow?.c || 0),
      watchlist: Number(watchRow?.c || 0),
      savedViews: Number(viewsRow?.c || 0),
      scheduledReports: Number(schedRow?.c || 0),
    },
    brandTerms: safeJsonParse(brandTermsRow?.terms_json, []),
    alertRules: alertsRow || {
      clicks_drop_pct: 25,
      impressions_drop_pct: 25,
      sessions_drop_pct: 30,
      min_baseline_clicks: 10,
      min_baseline_impressions: 100,
    },
    branding: brandingRow
      ? {
          agencyName: brandingRow.agency_name,
          accentColor: brandingRow.accent_color,
          hideOrgarankBrand: Boolean(brandingRow.hide_orgarank_brand),
        }
      : { agencyName: "", accentColor: "#1c3026", hideOrgarankBrand: false },
    latestSnapshot: snapRow || null,
  };
}

async function listTasks(env, workspaceId, status = null, limit = 50) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const sql =
    status && ALLOWED_TASK_STATUS.has(status)
      ? `SELECT id, title, target_url, status, priority, assignee_email, due_date, comments_json, created_at, updated_at
           FROM action_tasks WHERE workspace_id = ? AND status = ? ORDER BY updated_at DESC LIMIT ?`
      : `SELECT id, title, target_url, status, priority, assignee_email, due_date, comments_json, created_at, updated_at
           FROM action_tasks WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT ?`;
  const stmt =
    status && ALLOWED_TASK_STATUS.has(status)
      ? env.DB.prepare(sql).bind(workspaceId, status, safeLimit)
      : env.DB.prepare(sql).bind(workspaceId, safeLimit);
  const { results } = await stmt.all();
  return (results || []).map((row) => ({
    id: row.id,
    title: row.title,
    targetUrl: row.target_url,
    status: row.status,
    priority: row.priority,
    assigneeEmail: row.assignee_email,
    dueDate: row.due_date,
    comments: safeJsonParse(row.comments_json, []),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

async function listAnnotations(env, workspaceId, status = null, limit = 50) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 50));
  const sql =
    status && ALLOWED_ANN_STATUS.has(status)
      ? `SELECT id, title, target, category, status, change_date, notes, created_at, updated_at
           FROM seo_annotations WHERE workspace_id = ? AND status = ? ORDER BY change_date DESC, created_at DESC LIMIT ?`
      : `SELECT id, title, target, category, status, change_date, notes, created_at, updated_at
           FROM seo_annotations WHERE workspace_id = ? ORDER BY change_date DESC, created_at DESC LIMIT ?`;
  const stmt =
    status && ALLOWED_ANN_STATUS.has(status)
      ? env.DB.prepare(sql).bind(workspaceId, status, safeLimit)
      : env.DB.prepare(sql).bind(workspaceId, safeLimit);
  const { results } = await stmt.all();
  return (results || []).map((row) => ({
    id: row.id,
    title: row.title,
    target: row.target,
    category: row.category,
    status: row.status,
    changeDate: row.change_date,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

async function listAuditLog(env, workspaceId, limit = 40) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 40));
  const { results } = await env.DB.prepare(
    `SELECT id, actor_email, action, target_type, target_id, metadata_json, created_at
       FROM workspace_audit_logs WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?`,
  )
    .bind(workspaceId, safeLimit)
    .all();
  return (results || []).map((row) => ({
    id: row.id,
    actorEmail: row.actor_email,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    metadata: safeJsonParse(row.metadata_json, {}),
    createdAt: row.created_at,
  }));
}

async function executeMcpTool(name, args, auth, env) {
  const def = MCP_TOOLS.find((t) => t.name === name);
  if (!def) return toolText({ error: "unknown_tool", tool: name }, true);

  if (def.scope === "write" && !auth.scopes.includes("write")) {
    return toolText(
      {
        error: "insufficient_scope",
        requiredScope: "write",
        message: `Token '${auth.tokenPrefix}' is read-only and cannot execute '${name}'.`,
      },
      true,
    );
  }

  const input = args && typeof args === "object" ? args : {};
  const { workspaceId, createdBy, tokenPrefix } = auth;
  const actorEmail = `mcp:${tokenPrefix}`;

  switch (name) {
    // ── Read Tools ──────────────────────────────────────────────────────────
    case "orgarank_workspace_overview":
      return toolText(await buildWorkspaceOverview(env, workspaceId));

    case "orgarank_list_tasks":
      return toolText({ tasks: await listTasks(env, workspaceId, input.status, input.limit) });

    case "orgarank_list_annotations":
      return toolText({
        annotations: await listAnnotations(env, workspaceId, input.status, input.limit),
      });

    case "orgarank_list_watchlist": {
      const safeLimit = Math.max(1, Math.min(100, Number(input.limit) || 50));
      const filterKind = input.kind === "query" || input.kind === "page" ? input.kind : null;
      const stmt = filterKind
        ? env.DB.prepare(
            `SELECT id, kind, target, target_position, note, created_at, updated_at
               FROM tracked_targets WHERE workspace_id = ? AND kind = ? ORDER BY updated_at DESC LIMIT ?`,
          ).bind(workspaceId, filterKind, safeLimit)
        : env.DB.prepare(
            `SELECT id, kind, target, target_position, note, created_at, updated_at
               FROM tracked_targets WHERE workspace_id = ? ORDER BY updated_at DESC LIMIT ?`,
          ).bind(workspaceId, safeLimit);
      const { results } = await stmt.all();
      return toolText({ targets: results || [] });
    }

    case "orgarank_list_views": {
      const { results } = await env.DB.prepare(
        "SELECT id, name, scope, filters_json, created_at FROM saved_views WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 40",
      )
        .bind(workspaceId)
        .all();
      return toolText({
        views: (results || []).map((row) => ({
          id: row.id,
          name: row.name,
          scope: row.scope,
          filters: safeJsonParse(row.filters_json, {}),
          createdAt: row.created_at,
        })),
      });
    }

    case "orgarank_list_schedules": {
      const { results } = await env.DB.prepare(
        `SELECT id, label, frequency, day_of_week, recipients_json, include_sections_json, enabled, last_sent_at, created_at
           FROM scheduled_reports WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 20`,
      )
        .bind(workspaceId)
        .all();
      return toolText({
        schedules: (results || []).map((row) => ({
          id: row.id,
          label: row.label,
          frequency: row.frequency,
          dayOfWeek: row.day_of_week,
          recipients: safeJsonParse(row.recipients_json, []),
          sections: safeJsonParse(row.include_sections_json, []),
          enabled: Boolean(row.enabled),
          lastSentAt: row.last_sent_at || null,
          createdAt: row.created_at,
        })),
      });
    }

    case "orgarank_list_snapshots": {
      const safeLimit = Math.max(1, Math.min(50, Number(input.limit) || 20));
      const { results } = await env.DB.prepare(
        `SELECT id, site_label, range_start, range_end, clicks, impressions, ctr, avg_position,
                sessions, conversions, opportunity_count, anomaly_count, health_score, created_at
           FROM report_snapshots WHERE workspace_id = ? ORDER BY created_at DESC LIMIT ?`,
      )
        .bind(workspaceId, safeLimit)
        .all();
      return toolText({ snapshots: results || [] });
    }

    case "orgarank_get_branding": {
      const row = await env.DB.prepare(
        "SELECT agency_name, logo_url, accent_color, hide_orgarank_brand, footer_note, updated_at FROM workspace_branding WHERE workspace_id = ?",
      )
        .bind(workspaceId)
        .first();
      return toolText({
        branding: row
          ? {
              agencyName: row.agency_name,
              logoUrl: row.logo_url,
              accentColor: row.accent_color,
              hideOrgarankBrand: Boolean(row.hide_orgarank_brand),
              footerNote: row.footer_note,
              updatedAt: row.updated_at,
            }
          : {
              agencyName: "",
              logoUrl: "",
              accentColor: "#1c3026",
              hideOrgarankBrand: false,
              footerNote: "",
              updatedAt: null,
            },
      });
    }

    case "orgarank_get_audit_log":
      return toolText({ logs: await listAuditLog(env, workspaceId, input.limit) });

    case "orgarank_analyze_quick_wins": {
      const rawQueries = Array.isArray(input.queries) ? input.queries.slice(0, 100) : [];
      if (rawQueries.length === 0) {
        return toolText({ error: "queries_required", message: "Provide a non-empty queries array." }, true);
      }
      return toolText({
        matrix: buildQuickWinMatrix(rawQueries),
        snippetOpportunities: auditSnippetOpportunities(rawQueries),
      });
    }

    case "orgarank_parse_gsc_csv": {
      const parsed = parseGscCsvImport(input.csv);
      if (!parsed.ok) return toolText(parsed, true);
      return toolText(parsed);
    }

    // ── Write Tools ─────────────────────────────────────────────────────────
    case "orgarank_create_task": {
      const title = String(input.title || "").trim().slice(0, 160);
      if (!title) return toolText({ error: "title_required" }, true);
      const targetUrl = sanitizeSafeTargetUrl(input.targetUrl);
      const priority = ALLOWED_PRIORITY.has(input.priority) ? input.priority : "medium";
      const rawAssignee = String(input.assigneeEmail || "").trim().toLowerCase().slice(0, 200);
      const assigneeEmail = rawAssignee && EMAIL_RE.test(rawAssignee) ? rawAssignee : "";
      const dueDate =
        input.dueDate && DATE_RE.test(String(input.dueDate)) ? String(input.dueDate) : null;
      const id = `tsk_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const nowIso = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO action_tasks
           (id, workspace_id, title, target_url, status, priority, assignee_email, due_date, comments_json, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'open', ?, ?, ?, '[]', ?, ?, ?)`,
      )
        .bind(id, workspaceId, title, targetUrl, priority, assigneeEmail, dueDate, createdBy, nowIso, nowIso)
        .run();

      await recordAudit(env, workspaceId, createdBy, actorEmail, "mcp.task_created", "task", id, {
        title,
        priority,
      });
      return toolText({
        task: {
          id,
          title,
          targetUrl,
          status: "open",
          priority,
          assigneeEmail,
          dueDate,
          comments: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      });
    }

    case "orgarank_update_task": {
      const id = String(input.id || "").trim();
      const existing = await env.DB.prepare(
        "SELECT id, status, priority, assignee_email FROM action_tasks WHERE id = ? AND workspace_id = ? LIMIT 1",
      )
        .bind(id, workspaceId)
        .first();
      if (!existing) return toolText({ error: "not_found", id }, true);

      const status = ALLOWED_TASK_STATUS.has(input.status) ? input.status : existing.status;
      const priority = ALLOWED_PRIORITY.has(input.priority) ? input.priority : existing.priority;
      const rawAssignee =
        input.assigneeEmail !== undefined
          ? String(input.assigneeEmail || "").trim().toLowerCase().slice(0, 200)
          : existing.assignee_email;
      const assigneeEmail = rawAssignee && EMAIL_RE.test(rawAssignee) ? rawAssignee : "";
      const nowIso = new Date().toISOString();

      await env.DB.prepare(
        "UPDATE action_tasks SET status = ?, priority = ?, assignee_email = ?, updated_at = ? WHERE id = ? AND workspace_id = ?",
      )
        .bind(status, priority, assigneeEmail, nowIso, id, workspaceId)
        .run();

      await recordAudit(env, workspaceId, createdBy, actorEmail, "mcp.task_updated", "task", id, {
        status,
        priority,
      });
      return toolText({ updated: true, id, status, priority, assigneeEmail, updatedAt: nowIso });
    }

    case "orgarank_add_task_comment": {
      const id = String(input.id || "").trim();
      const text = String(input.text || "").trim().slice(0, 500);
      if (!id || !text) return toolText({ error: "id_and_text_required" }, true);

      const row = await env.DB.prepare(
        "SELECT comments_json FROM action_tasks WHERE id = ? AND workspace_id = ? LIMIT 1",
      )
        .bind(id, workspaceId)
        .first();
      if (!row) return toolText({ error: "not_found", id }, true);

      const comments = safeJsonParse(row.comments_json, []);
      const entry = {
        id: `cmt_${crypto.randomUUID().replace(/-/g, "").slice(0, 10)}`,
        authorEmail: actorEmail,
        text,
        createdAt: new Date().toISOString(),
      };
      const nextComments = [...(Array.isArray(comments) ? comments : []).slice(-29), entry];
      const nowIso = new Date().toISOString();

      await env.DB.prepare(
        "UPDATE action_tasks SET comments_json = ?, updated_at = ? WHERE id = ? AND workspace_id = ?",
      )
        .bind(JSON.stringify(nextComments), nowIso, id, workspaceId)
        .run();

      await recordAudit(env, workspaceId, createdBy, actorEmail, "mcp.task_comment_added", "task", id);
      return toolText({ comment: entry, commentCount: nextComments.length });
    }

    case "orgarank_delete_task": {
      const id = String(input.id || "").trim();
      const info = await env.DB.prepare("DELETE FROM action_tasks WHERE id = ? AND workspace_id = ?")
        .bind(id, workspaceId)
        .run();
      if (!Number(info?.meta?.changes || 0)) return toolText({ error: "not_found", id }, true);
      await recordAudit(env, workspaceId, createdBy, actorEmail, "mcp.task_deleted", "task", id);
      return toolText({ deleted: true, id });
    }

    case "orgarank_create_annotation": {
      const title = String(input.title || "").trim().slice(0, 140);
      const target = String(input.target || "").trim().slice(0, 240);
      if (!title || !target) return toolText({ error: "title_and_target_required" }, true);
      const category = ALLOWED_ANN_CATEGORY.has(input.category) ? input.category : "content_update";
      const status = ALLOWED_ANN_STATUS.has(input.status) ? input.status : "done";
      const changeDate =
        input.changeDate && DATE_RE.test(String(input.changeDate))
          ? String(input.changeDate)
          : new Date().toISOString().slice(0, 10);
      const notes = String(input.notes || "").trim().slice(0, 1000);
      const id = `ann_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const nowIso = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO seo_annotations
           (id, workspace_id, title, target, category, status, change_date, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          id,
          workspaceId,
          title,
          target,
          category,
          status,
          changeDate,
          notes,
          createdBy,
          nowIso,
          nowIso,
        )
        .run();

      await recordAudit(
        env,
        workspaceId,
        createdBy,
        actorEmail,
        "mcp.annotation_created",
        "annotation",
        id,
        { title, category },
      );
      return toolText({
        annotation: { id, title, target, category, status, changeDate, notes, createdAt: nowIso },
      });
    }

    case "orgarank_save_view": {
      const viewName = String(input.name || "").trim().slice(0, 80);
      if (!viewName) return toolText({ error: "name_required" }, true);
      const scope = ALLOWED_VIEW_SCOPE.has(input.scope) ? input.scope : "queries";
      const filters = input.filters && typeof input.filters === "object" ? input.filters : {};
      const id = `vw_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const createdAt = new Date().toISOString();

      await env.DB.prepare(
        "INSERT INTO saved_views (id, workspace_id, name, scope, filters_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
        .bind(
          id,
          workspaceId,
          viewName,
          scope,
          JSON.stringify(filters).slice(0, 2000),
          createdBy,
          createdAt,
        )
        .run();

      await recordAudit(env, workspaceId, createdBy, actorEmail, "mcp.view_saved", "view", id, {
        name: viewName,
        scope,
      });
      return toolText({ view: { id, name: viewName, scope, filters, createdAt } });
    }

    case "orgarank_create_schedule": {
      const label = String(input.label || "").trim().slice(0, 80);
      if (!label) return toolText({ error: "label_required" }, true);
      const frequency = ALLOWED_FREQ.has(input.frequency) ? input.frequency : "weekly";
      const rawDay = String(input.dayOfWeek || "monday").toLowerCase();
      const dayOfWeek = ALLOWED_DAYS.has(rawDay) ? rawDay : "monday";
      const recipients = (Array.isArray(input.recipients) ? input.recipients : [])
        .map((e) => String(e).trim().toLowerCase())
        .filter((e) => EMAIL_RE.test(e))
        .slice(0, 10);
      const sections = (Array.isArray(input.sections) ? input.sections : ["overview", "queries", "opportunities"])
        .map((s) => String(s).trim().slice(0, 30))
        .filter(Boolean)
        .slice(0, 6);

      const id = `sch_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const createdAt = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO scheduled_reports
           (id, workspace_id, label, frequency, day_of_week, recipients_json, include_sections_json, enabled, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      )
        .bind(
          id,
          workspaceId,
          label,
          frequency,
          dayOfWeek,
          JSON.stringify(recipients),
          JSON.stringify(sections),
          createdBy,
          createdAt,
        )
        .run();

      await recordAudit(
        env,
        workspaceId,
        createdBy,
        actorEmail,
        "mcp.schedule_created",
        "schedule",
        id,
        { label, frequency },
      );
      return toolText({
        schedule: { id, label, frequency, dayOfWeek, recipients, sections, enabled: true, createdAt },
      });
    }

    case "orgarank_update_branding": {
      const sanitized = sanitizeBranding(input);
      const updatedAt = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO workspace_branding
           (workspace_id, agency_name, logo_url, accent_color, hide_orgarank_brand, footer_note, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           agency_name = excluded.agency_name,
           logo_url = excluded.logo_url,
           accent_color = excluded.accent_color,
           hide_orgarank_brand = excluded.hide_orgarank_brand,
           footer_note = excluded.footer_note,
           updated_at = excluded.updated_at`,
      )
        .bind(
          workspaceId,
          sanitized.agencyName,
          sanitized.logoUrl,
          sanitized.accentColor,
          sanitized.hideOrgarankBrand ? 1 : 0,
          sanitized.footerNote,
          updatedAt,
        )
        .run();

      await recordAudit(
        env,
        workspaceId,
        createdBy,
        actorEmail,
        "mcp.branding_updated",
        "branding",
        workspaceId,
        { agencyName: sanitized.agencyName },
      );
      return toolText({ branding: { ...sanitized, updatedAt } });
    }

    case "orgarank_update_brand_terms": {
      const rawTerms = Array.isArray(input.terms) ? input.terms : [];
      const seen = new Set();
      const terms = [];
      for (const item of rawTerms) {
        const clean = String(item || "").trim().slice(0, 60);
        if (!clean) continue;
        const lower = clean.toLowerCase();
        if (seen.has(lower)) continue;
        seen.add(lower);
        terms.push(clean);
        if (terms.length >= 50) break;
      }
      const updatedAt = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO workspace_brand_terms (workspace_id, terms_json, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(workspace_id) DO UPDATE SET
           terms_json = excluded.terms_json,
           updated_at = excluded.updated_at`,
      )
        .bind(workspaceId, JSON.stringify(terms), updatedAt)
        .run();

      await recordAudit(
        env,
        workspaceId,
        createdBy,
        actorEmail,
        "mcp.brand_terms_updated",
        "brand_terms",
        workspaceId,
        { count: terms.length },
      );
      return toolText({ terms, count: terms.length, updatedAt });
    }

    default:
      return toolText({ error: "unhandled_tool", tool: name }, true);
  }
}

async function readMcpResource(uri, auth, env) {
  const { workspaceId } = auth;
  switch (uri) {
    case "orgarank://workspace/overview":
      return await buildWorkspaceOverview(env, workspaceId);
    case "orgarank://workspace/tasks":
      return { tasks: await listTasks(env, workspaceId, null, 50) };
    case "orgarank://workspace/annotations":
      return { annotations: await listAnnotations(env, workspaceId, null, 50) };
    case "orgarank://workspace/audit-log":
      return { logs: await listAuditLog(env, workspaceId, 40) };
    default:
      return null;
  }
}

function buildMcpPrompt(name, args = {}) {
  switch (name) {
    case "seo_drop_investigation":
      return {
        description: "Structured investigation workflow for organic traffic drops.",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Investigate our organic search performance for ${args.timeframe || "the latest period"}. Call orgarank_workspace_overview, orgarank_list_snapshots, orgarank_list_annotations, and orgarank_list_tasks. Correlate any drops with recent site changes and propose concrete recovery tasks.`,
            },
          },
        ],
      };
    case "weekly_executive_digest":
      return {
        description: "Executive summary digest ready for leadership or clients.",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Prepare a concise weekly SEO executive digest tailored for ${args.audience || "leadership"}. Read orgarank_workspace_overview, orgarank_list_snapshots, and orgarank_list_tasks. Highlight key metrics, completed changes, active blockers, and top 3 priorities.`,
            },
          },
        ],
      };
    case "quick_win_action_plan":
      return {
        description: "Convert high-opportunity queries into prioritized OrgaRank tasks.",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Analyze our latest search query performance using orgarank_analyze_quick_wins, pick the top ${args.maxTasks || 5} high-impact opportunities, and propose (or create, if write scope is enabled) prioritized tasks via orgarank_create_task.`,
            },
          },
        ],
      };
    default:
      return null;
  }
}

export async function handleMcpRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  const isTokensRoot = path === "/api/workspace/mcp-tokens";
  const tokenMatch = path.match(/^\/api\/workspace\/mcp-tokens\/([a-zA-Z0-9_-]{8,64})$/);
  const isMcpEndpoint = path === "/api/mcp";

  if (!isTokensRoot && !tokenMatch && !isMcpEndpoint) return null;

  // ── 1. Workspace MCP Token Management (Session Cookie + CSRF + Owner/Admin) ──
  if (isTokensRoot || tokenMatch) {
    const isMutation = request.method !== "GET" && request.method !== "HEAD";
    if (isMutation && !sameOrigin(request)) return json({ error: "invalid_origin" }, 403);

    const auth = await authenticateSession(request, env);
    if (auth.error) return auth.error;
    const { userId, userEmail, workspaceId, role } = auth;
    const isPrivileged = role === "owner" || role === "admin";

    if (isTokensRoot && request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, name, token_prefix, scopes_json, created_at, last_used_at, expires_at, revoked_at
           FROM mcp_tokens
          WHERE workspace_id = ?
          ORDER BY created_at DESC
          LIMIT 50`,
      )
        .bind(workspaceId)
        .all();

      return json({
        endpoint: `${url.origin}/api/mcp`,
        protocolVersion: MCP_PROTOCOL_VERSION,
        toolCount: MCP_TOOLS.length,
        canManage: isPrivileged,
        tokens: (results || []).map((row) => ({
          id: row.id,
          name: row.name,
          prefix: row.token_prefix,
          scopes: safeJsonParse(row.scopes_json, ["read"]),
          createdAt: row.created_at,
          lastUsedAt: row.last_used_at || null,
          expiresAt: row.expires_at || null,
          revokedAt: row.revoked_at || null,
        })),
      });
    }

    if (isTokensRoot && request.method === "POST") {
      if (!isPrivileged) return json({ error: "forbidden", message: "Only owners or admins can create MCP tokens." }, 403);
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;

      const name = String(parsed.data?.name || "").trim().slice(0, 80);
      if (!name) return json({ error: "name_required" }, 400);

      const requestedScopes = Array.isArray(parsed.data?.scopes) ? parsed.data.scopes : ["read"];
      const scopes = Array.from(
        new Set(["read", ...requestedScopes.filter((s) => ALLOWED_SCOPES.has(s))]),
      );

      let expiresAt = null;
      const expiresDays = Number(parsed.data?.expiresDays);
      if (Number.isFinite(expiresDays) && expiresDays > 0 && expiresDays <= 365) {
        expiresAt = new Date(Date.now() + expiresDays * 86_400_000).toISOString();
      }

      const rawToken = generateMcpToken();
      const tokenHash = await sha256Hex(rawToken);
      const tokenPrefix = rawToken.slice(0, 15);
      const id = `mcp_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const createdAt = new Date().toISOString();

      await env.DB.prepare(
        `INSERT INTO mcp_tokens
           (id, workspace_id, name, token_hash, token_prefix, scopes_json, created_by, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(id, workspaceId, name, tokenHash, tokenPrefix, JSON.stringify(scopes), userId, createdAt, expiresAt)
        .run();

      await recordAudit(env, workspaceId, userId, userEmail, "mcp.token_created", "mcp_token", id, {
        name,
        scopes,
        prefix: tokenPrefix,
      });

      return json(
        {
          token: rawToken, // Returned once only — never stored or re-exposed.
          record: {
            id,
            name,
            prefix: tokenPrefix,
            scopes,
            createdAt,
            lastUsedAt: null,
            expiresAt,
            revokedAt: null,
          },
        },
        201,
      );
    }

    if (tokenMatch && request.method === "DELETE") {
      if (!isPrivileged) return json({ error: "forbidden" }, 403);
      const tokenId = tokenMatch[1];
      const nowIso = new Date().toISOString();
      const info = await env.DB.prepare(
        "UPDATE mcp_tokens SET revoked_at = ? WHERE id = ? AND workspace_id = ? AND revoked_at IS NULL",
      )
        .bind(nowIso, tokenId, workspaceId)
        .run();
      if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
      await recordAudit(env, workspaceId, userId, userEmail, "mcp.token_revoked", "mcp_token", tokenId);
      return json({ revoked: true, id: tokenId, revokedAt: nowIso });
    }

    return json({ error: "method_not_allowed" }, 405);
  }

  // ── 2. MCP Streamable HTTP Endpoint (/api/mcp) ─────────────────────────────
  if (request.method === "GET") {
    return json({
      name: SERVER_INFO.name,
      version: SERVER_INFO.version,
      protocolVersion: MCP_PROTOCOL_VERSION,
      transport: "streamable-http",
      endpoint: `${url.origin}/api/mcp`,
      authentication: "Bearer token (or_mcp_...)",
      capabilities: {
        tools: MCP_TOOLS.length,
        readTools: MCP_TOOLS.filter((t) => t.scope === "read").length,
        writeTools: MCP_TOOLS.filter((t) => t.scope === "write").length,
        resources: MCP_RESOURCES.length,
        prompts: MCP_PROMPTS.length,
      },
    });
  }

  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const auth = await authenticateMcpBearer(request, env);
  if (auth.error) return auth.error;

  const parsed = await readJsonBody(request);
  if (parsed.error) return parsed.error;

  const msg = parsed.data;
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    return rpcError(msg?.id ?? null, -32600, "Invalid JSON-RPC 2.0 request.", 400);
  }

  // Notifications carry no id and expect HTTP 202 empty body
  if (msg.method === "notifications/initialized" || msg.method.startsWith("notifications/")) {
    return new Response(null, { status: 202 });
  }

  const { id, method, params } = msg;

  switch (method) {
    case "initialize":
      return rpcResult(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false },
          prompts: { listChanged: false },
        },
        serverInfo: SERVER_INFO,
      });

    case "ping":
      return rpcResult(id, {});

    case "tools/list":
      return rpcResult(id, {
        tools: MCP_TOOLS.map(({ name, description, inputSchema, scope }) => ({
          name,
          description: `[${scope.toUpperCase()}] ${description}`,
          inputSchema,
        })),
      });

    case "tools/call": {
      const toolName = String(params?.name || "");
      const toolArgs = params?.arguments || {};
      const result = await executeMcpTool(toolName, toolArgs, auth, env);
      return rpcResult(id, result);
    }

    case "resources/list":
      return rpcResult(id, { resources: MCP_RESOURCES });

    case "resources/read": {
      const uri = String(params?.uri || "");
      const payload = await readMcpResource(uri, auth, env);
      if (payload === null) {
        return rpcError(id, -32002, `Resource not found: ${uri}`);
      }
      return rpcResult(id, {
        contents: [
          {
            uri,
            mimeType: "application/json",
            text: JSON.stringify(payload, null, 2),
          },
        ],
      });
    }

    case "prompts/list":
      return rpcResult(id, { prompts: MCP_PROMPTS });

    case "prompts/get": {
      const promptName = String(params?.name || "");
      const prompt = buildMcpPrompt(promptName, params?.arguments || {});
      if (!prompt) return rpcError(id, -32602, `Prompt not found: ${promptName}`);
      return rpcResult(id, prompt);
    }

    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

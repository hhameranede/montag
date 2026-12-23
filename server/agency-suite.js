const SESSION_COOKIE = "__Host-orgarank_session";
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ALLOWED_PROVIDERS = new Set(["slack", "discord", "webhook"]);
const ALLOWED_EVENTS = new Set(["critical_only", "all_drops", "weekly_digest"]);
const MAX_BODY_BYTES = 64 * 1024;
const MAX_CHANNELS = 10;
const MAX_INVITES = 50;
const encoder = new TextEncoder();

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

export function validateSafeWebhookUrl(rawUrl) {
  const raw = String(rawUrl || "").trim();
  if (!raw || raw.length > 1000) return { ok: false, error: "invalid_webhook_url" };
  let parsed;
  try { parsed = new URL(raw); } catch { return { ok: false, error: "invalid_webhook_url" }; }
  if (parsed.protocol !== "https:") return { ok: false, error: "webhook_https_required" };
  if (parsed.username || parsed.password) return { ok: false, error: "webhook_credentials_not_allowed" };
  if (parsed.port && parsed.port !== "443") return { ok: false, error: "webhook_port_not_allowed" };
  if (isPrivateHost(parsed.hostname)) return { ok: false, error: "webhook_private_host_blocked" };
  return { ok: true, url: parsed.toString() };
}

export function maskWebhookUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const tail = parsed.pathname.length > 8 ? `…${parsed.pathname.slice(-6)}` : "";
    return `https://${parsed.hostname}${tail}`;
  } catch {
    return "https://***";
  }
}

export function sanitizeBranding(raw) {
  const input = raw && typeof raw === "object" ? raw : {};
  const agencyName = String(input.agencyName ?? input.agency_name ?? "").trim().slice(0, 80);
  const rawLogo = String(input.logoUrl ?? input.logo_url ?? "").trim().slice(0, 500);
  let logoUrl = "";
  if (rawLogo) {
    try {
      const parsed = new URL(rawLogo);
      if (parsed.protocol === "https:" && !parsed.username && !parsed.password && !isPrivateHost(parsed.hostname)) {
        logoUrl = parsed.toString();
      }
    } catch {
      logoUrl = "";
    }
  }
  const rawColor = String(input.accentColor ?? input.accent_color ?? "#1c3026").trim();
  const accentColor = HEX_COLOR.test(rawColor) ? rawColor : "#1c3026";
  const hideOrgarankBrand = Boolean(input.hideOrgarankBrand ?? input.hide_orgarank_brand);
  const footerNote = String(input.footerNote ?? input.footer_note ?? "").trim().slice(0, 200);
  return { agencyName, logoUrl, accentColor, hideOrgarankBrand, footerNote };
}

function formatWebhookPayload(provider, message) {
  if (provider === "discord") return { content: message.text };
  if (provider === "slack") return { text: message.text };
  return { event: message.event, service: "orgarank", timestamp: new Date().toISOString(), text: message.text };
}

export async function handleAgencySuiteRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  const isBranding = path === "/api/workspace/branding";
  const isNotificationsRoot = path === "/api/workspace/notifications";
  const notificationTestMatch = path.match(/^\/api\/workspace\/notifications\/([a-zA-Z0-9_-]{8,64})\/test$/);
  const notificationMatch = path.match(/^\/api\/workspace\/notifications\/([a-zA-Z0-9_-]{8,64})$/);
  const isTeamRoot = path === "/api/workspace/team";
  const isInvitesRoot = path === "/api/workspace/team/invites";
  const inviteMatch = path.match(/^\/api\/workspace\/team\/invites\/([a-zA-Z0-9_-]{8,64})$/);
  const memberMatch = path.match(/^\/api\/workspace\/team\/members\/([a-zA-Z0-9_-]{2,64})$/);

  if (
    !isBranding &&
    !isNotificationsRoot &&
    !notificationTestMatch &&
    !notificationMatch &&
    !isTeamRoot &&
    !isInvitesRoot &&
    !inviteMatch &&
    !memberMatch
  ) {
    return null;
  }

  const isMutation = request.method !== "GET" && request.method !== "HEAD";
  if (isMutation && !sameOrigin(request)) return json({ error: "invalid_origin" }, 403);

  const auth = await authenticateWorkspace(request, env);
  if (auth.error) return auth.error;

  const { userId, workspaceId, role } = auth;
  const isPrivileged = role === "owner" || role === "admin";

  // 1. White-Label Agency Branding
  if (isBranding) {
    if (request.method === "GET") {
      const row = await env.DB.prepare(
        `SELECT agency_name, logo_url, accent_color, hide_orgarank_brand, footer_note, updated_at
           FROM workspace_branding
          WHERE workspace_id = ?
          LIMIT 1`,
      ).bind(workspaceId).first();
      return json({
        branding: sanitizeBranding(row || {}),
        updatedAt: row?.updated_at || null,
      });
    }

    if (request.method === "PUT") {
      if (!isPrivileged) return json({ error: "forbidden" }, 403);
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;
      const branding = sanitizeBranding(parsed.data?.branding ?? parsed.data);
      const nowIso = new Date().toISOString();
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
      ).bind(
        workspaceId,
        branding.agencyName,
        branding.logoUrl,
        branding.accentColor,
        branding.hideOrgarankBrand ? 1 : 0,
        branding.footerNote,
        nowIso,
      ).run();
      return json({ branding, updatedAt: nowIso });
    }

    return json({ error: "method_not_allowed" }, 405, { Allow: "GET, PUT" });
  }

  // 2. Notification Channels & Webhooks
  if (isNotificationsRoot) {
    if (request.method === "GET") {
      const { results } = await env.DB.prepare(
        `SELECT id, label, provider, webhook_url, events, enabled, last_tested_at, created_at
           FROM workspace_notification_channels
          WHERE workspace_id = ?
          ORDER BY created_at DESC
          LIMIT ?`,
      ).bind(workspaceId, MAX_CHANNELS).all();
      return json({
        channels: (results || []).map((row) => ({
          id: row.id,
          label: row.label,
          provider: row.provider,
          maskedUrl: maskWebhookUrl(row.webhook_url),
          events: row.events,
          enabled: Boolean(row.enabled),
          lastTestedAt: row.last_tested_at || null,
          createdAt: row.created_at,
        })),
      });
    }

    if (request.method === "POST") {
      if (!isPrivileged) return json({ error: "forbidden" }, 403);
      const parsed = await readJsonBody(request);
      if (parsed.error) return parsed.error;

      const countRow = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM workspace_notification_channels WHERE workspace_id = ?",
      ).bind(workspaceId).first();
      if (Number(countRow?.total || 0) >= MAX_CHANNELS) {
        return json({ error: "channel_limit_reached", message: "Maximum 10 notification channels per workspace." }, 409);
      }

      const label = String(parsed.data?.label || "").trim().slice(0, 80);
      const provider = ALLOWED_PROVIDERS.has(parsed.data?.provider) ? parsed.data.provider : "webhook";
      const events = ALLOWED_EVENTS.has(parsed.data?.events) ? parsed.data.events : "all_drops";
      const urlCheck = validateSafeWebhookUrl(parsed.data?.webhookUrl);

      if (!label) return json({ error: "label_required" }, 400);
      if (!urlCheck.ok) return json({ error: urlCheck.error }, 400);

      const id = `nch_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
      const createdAt = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO workspace_notification_channels
           (id, workspace_id, label, provider, webhook_url, events, enabled, last_tested_at, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, NULL, ?, ?)`,
      ).bind(id, workspaceId, label, provider, urlCheck.url, events, userId, createdAt).run();

      return json({
        channel: {
          id,
          label,
          provider,
          maskedUrl: maskWebhookUrl(urlCheck.url),
          events,
          enabled: true,
          lastTestedAt: null,
          createdAt,
        },
      }, 201);
    }

    return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
  }

  if (notificationTestMatch) {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    if (!isPrivileged) return json({ error: "forbidden" }, 403);
    const channelId = notificationTestMatch[1];
    const row = await env.DB.prepare(
      "SELECT id, label, provider, webhook_url FROM workspace_notification_channels WHERE id = ? AND workspace_id = ? LIMIT 1",
    ).bind(channelId, workspaceId).first();
    if (!row) return json({ error: "not_found" }, 404);

    const check = validateSafeWebhookUrl(row.webhook_url);
    if (!check.ok) return json({ error: check.error }, 400);

    try {
      const payload = formatWebhookPayload(row.provider, {
        event: "test_alert",
        text: `OrgaRank test notification for "${row.label}". Your alert channel is connected.`,
      });
      const response = await fetch(check.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        return json({ delivered: false, statusCode: response.status, error: "webhook_rejected" }, 502);
      }
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        "UPDATE workspace_notification_channels SET last_tested_at = ? WHERE id = ? AND workspace_id = ?",
      ).bind(nowIso, channelId, workspaceId).run();
      return json({ delivered: true, statusCode: response.status, testedAt: nowIso });
    } catch {
      return json({ delivered: false, error: "webhook_delivery_failed" }, 502);
    }
  }

  if (notificationMatch) {
    if (request.method !== "DELETE") return json({ error: "method_not_allowed" }, 405, { Allow: "DELETE" });
    if (!isPrivileged) return json({ error: "forbidden" }, 403);
    const info = await env.DB.prepare(
      "DELETE FROM workspace_notification_channels WHERE id = ? AND workspace_id = ?",
    ).bind(notificationMatch[1], workspaceId).run();
    if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
    return json({ deleted: true, id: notificationMatch[1] });
  }

  // 3. Team Members & Invites (RBAC)
  if (isTeamRoot) {
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405, { Allow: "GET" });
    const [membersRes, invitesRes] = await Promise.all([
      env.DB.prepare(
        `SELECT u.id, u.email, u.display_name, wm.role, wm.created_at
           FROM workspace_memberships wm
           JOIN users u ON u.id = wm.user_id
          WHERE wm.workspace_id = ?
          ORDER BY wm.created_at ASC`,
      ).bind(workspaceId).all(),
      env.DB.prepare(
        `SELECT id, email, role, status, created_at, expires_at
           FROM workspace_invites
          WHERE workspace_id = ? AND status = 'pending' AND expires_at > ?
          ORDER BY created_at DESC
          LIMIT ?`,
      ).bind(workspaceId, new Date().toISOString(), MAX_INVITES).all(),
    ]);
    return json({
      currentRole: role,
      members: (membersRes.results || []).map((row) => ({
        userId: row.id,
        email: row.email,
        name: row.display_name,
        role: row.role,
        joinedAt: row.created_at,
      })),
      invites: (invitesRes.results || []).map((row) => ({
        id: row.id,
        email: row.email,
        role: row.role,
        status: row.status,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
      })),
    });
  }

  if (isInvitesRoot) {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
    if (!isPrivileged) return json({ error: "forbidden" }, 403);
    const parsed = await readJsonBody(request);
    if (parsed.error) return parsed.error;

    const email = String(parsed.data?.email || "").trim().toLowerCase().slice(0, 200);
    const inviteRole = parsed.data?.role === "admin" ? "admin" : "member";
    if (!EMAIL_RE.test(email)) return json({ error: "invalid_email" }, 400);

    const existing = await env.DB.prepare(
      "SELECT id FROM workspace_invites WHERE workspace_id = ? AND lower(email) = ? AND status = 'pending' AND expires_at > ? LIMIT 1",
    ).bind(workspaceId, email, new Date().toISOString()).first();
    if (existing) return json({ error: "invite_already_exists" }, 409);

    const id = `inv_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const now = new Date();
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + 14 * 86_400_000).toISOString();

    await env.DB.prepare(
      `INSERT INTO workspace_invites
         (id, workspace_id, email, role, status, invited_by, created_at, expires_at)
       VALUES (?, ?, ?, ?, 'pending', ?, ?, ?)`,
    ).bind(id, workspaceId, email, inviteRole, userId, createdAt, expiresAt).run();

    return json({ invite: { id, email, role: inviteRole, status: "pending", createdAt, expiresAt } }, 201);
  }

  if (inviteMatch) {
    if (request.method !== "DELETE") return json({ error: "method_not_allowed" }, 405, { Allow: "DELETE" });
    if (!isPrivileged) return json({ error: "forbidden" }, 403);
    const info = await env.DB.prepare(
      "UPDATE workspace_invites SET status = 'revoked' WHERE id = ? AND workspace_id = ? AND status = 'pending'",
    ).bind(inviteMatch[1], workspaceId).run();
    if (!Number(info?.meta?.changes || 0)) return json({ error: "not_found" }, 404);
    return json({ revoked: true, id: inviteMatch[1] });
  }

  if (memberMatch) {
    if (request.method !== "PATCH") return json({ error: "method_not_allowed" }, 405, { Allow: "PATCH" });
    if (role !== "owner") return json({ error: "owner_required" }, 403);
    const targetUserId = memberMatch[1];
    const parsed = await readJsonBody(request);
    if (parsed.error) return parsed.error;
    const nextRole = parsed.data?.role;
    if (!["admin", "member"].includes(nextRole)) return json({ error: "invalid_role" }, 400);

    const existing = await env.DB.prepare(
      "SELECT role FROM workspace_memberships WHERE workspace_id = ? AND user_id = ? LIMIT 1",
    ).bind(workspaceId, targetUserId).first();
    if (!existing) return json({ error: "not_found" }, 404);
    if (existing.role === "owner") return json({ error: "cannot_demote_owner" }, 409);

    await env.DB.prepare(
      "UPDATE workspace_memberships SET role = ? WHERE workspace_id = ? AND user_id = ?",
    ).bind(nextRole, workspaceId, targetUserId).run();
    return json({ updated: true, userId: targetUserId, role: nextRole });
  }

  return null;
}

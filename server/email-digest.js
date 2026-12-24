/**
 * Real Resend Email Digest Integration (requires server-side RESEND_API_KEY & EMAIL_FROM).
 * Strictly enforces auth, same-origin CSRF, recipient validation, rate limiting, and HTML escaping.
 */

const SESSION_COOKIE = "__Host-orgarank_session";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const encoder = new TextEncoder();
const emailBuckets = new Map();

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

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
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

function checkRateLimit(bucketKey, max = 5, windowMs = 60_000) {
  const now = Date.now();
  const prev = emailBuckets.get(bucketKey);
  if (!prev || now - prev.start > windowMs) {
    emailBuckets.set(bucketKey, { start: now, count: 1 });
    return true;
  }
  if (prev.count >= max) return false;
  prev.count += 1;
  return true;
}

async function authenticateWorkspace(request, env) {
  if (!env.DB) return { error: json({ error: "service_unavailable" }, 503) };
  const token = parseCookie(request.headers.get("Cookie") || "", SESSION_COOKIE);
  if (!token) return { error: json({ error: "unauthorized" }, 401) };
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const session = await env.DB.prepare(
    `SELECT u.id AS user_id, u.email AS user_email, wm.workspace_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       JOIN workspace_memberships wm ON wm.user_id = u.id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
      ORDER BY wm.created_at ASC
      LIMIT 1`,
  ).bind(tokenHash, Date.now()).first();
  if (!session) return { error: json({ error: "unauthorized" }, 401) };
  return { userId: session.user_id, userEmail: session.user_email, workspaceId: session.workspace_id };
}

export function buildDigestEmailHtml({ label, siteLabel, summaryText }) {
  const safeLabel = escapeHtml(label || "Scheduled SEO Digest");
  const safeSite = escapeHtml(siteLabel || "OrgaRank Workspace");
  const safeSummary = escapeHtml(summaryText || "Your latest organic search report is ready inside OrgaRank.");
  return `<div style="font-family:Plus Jakarta Sans,Arial,sans-serif;background:#f6f7f4;padding:28px;color:#1b2b25;">
    <div style="max-width:540px;margin:0 auto;background:#ffffff;border-radius:16px;padding:26px;border:1px solid #e2e7df;">
      <p style="margin:0 0 6px;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#526b3d;font-weight:700;">ORGARANK DIGEST</p>
      <h2 style="margin:0 0 10px;font-size:22px;color:#1b2b25;">${safeLabel}</h2>
      <p style="margin:0 0 14px;font-size:14px;color:#4a5a52;">Workspace: <strong>${safeSite}</strong></p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#2c3b34;">${safeSummary}</p>
      <a href="https://orgarank.tech/app" style="display:inline-block;padding:11px 18px;border-radius:999px;background:#1b2b25;color:#d9ec9b;text-decoration:none;font-size:13px;font-weight:600;">Open workspace</a>
    </div>
  </div>`;
}

export async function handleEmailDigestRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const isStatus = path === "/api/workspace/email/status";
  const sendMatch = path.match(/^\/api\/workspace\/schedules\/([a-zA-Z0-9_-]{8,64})\/send-test$/);
  if (!isStatus && !sendMatch) return null;

  if (sendMatch && request.method !== "GET" && request.method !== "HEAD" && !sameOrigin(request)) {
    return json({ error: "invalid_origin" }, 403);
  }

  const auth = await authenticateWorkspace(request, env);
  if (auth.error) return auth.error;

  const configured = Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);

  if (isStatus) {
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
    return json({ configured, provider: "resend" });
  }

  if (sendMatch) {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!configured) {
      return json({
        error: "email_not_configured",
        message: "Add RESEND_API_KEY and EMAIL_FROM on the server to send live email digests.",
      }, 503);
    }
    if (!checkRateLimit(`email:${auth.workspaceId}`, 5, 60_000)) {
      return json({ error: "rate_limited" }, 429);
    }
    const row = await env.DB.prepare(
      "SELECT id, label, recipients_json FROM scheduled_reports WHERE id = ? AND workspace_id = ? LIMIT 1",
    ).bind(sendMatch[1], auth.workspaceId).first();
    if (!row) return json({ error: "not_found" }, 404);

    let recipients = [];
    try { recipients = JSON.parse(row.recipients_json || "[]"); } catch { recipients = []; }
    const validRecipients = recipients.filter((e) => EMAIL_RE.test(String(e))).slice(0, 5);
    if (validRecipients.length === 0) validRecipients.push(auth.userEmail);

    const html = buildDigestEmailHtml({
      label: row.label,
      siteLabel: "OrgaRank Workspace",
      summaryText: "This is a test confirmation for your scheduled SEO digest. Future reports will be delivered automatically on your selected cadence.",
    });

    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          to: validRecipients,
          subject: `[OrgaRank Test] ${String(row.label || "SEO Digest").slice(0, 80)}`,
          html,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return json({ error: "resend_rejected", status: res.status }, 502);
      const nowIso = new Date().toISOString();
      await env.DB.prepare(
        "UPDATE scheduled_reports SET last_sent_at = ? WHERE id = ? AND workspace_id = ?",
      ).bind(nowIso, row.id, auth.workspaceId).run();
      return json({ sent: true, recipients: validRecipients.length, sentAt: nowIso });
    } catch {
      return json({ error: "email_delivery_failed" }, 502);
    }
  }

  return null;
}

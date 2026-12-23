import { decryptGoogleToken } from "./google-integration.js";

const SESSION_COOKIE = "__Host-orgarank_session";
const OAUTH_STATE_COOKIE = "__Host-orgarank_oauth_state";
const GOOGLE_REVOKE_ENDPOINT = "https://oauth2.googleapis.com/revoke";
const ABUSE_RETENTION_MS = 24 * 30 * 24 * 60 * 60 * 1000;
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

function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

function clearOAuthStateCookie() {
  return `${OAUTH_STATE_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

export async function getGoogleSubjectHash(googleSub) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`orgarank:free-grant:v1:${googleSub}`));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function ensureFreeGrantClaim(env, googleSub, nowIso = new Date().toISOString()) {
  const hash = await getGoogleSubjectHash(googleSub);
  const nowIsoValue = nowIso;
  await env.DB.prepare(
    `UPDATE free_grant_claims
        SET first_seen_at = ?, free_grant_claimed_at = NULL, account_deleted_at = NULL, retention_expires_at = NULL
      WHERE google_sub_hash = ? AND retention_expires_at IS NOT NULL AND retention_expires_at <= ?`,
  ).bind(nowIsoValue, hash, nowIsoValue).run();

  await env.DB.prepare(
    `INSERT OR IGNORE INTO free_grant_claims
       (google_sub_hash, first_seen_at, free_grant_claimed_at, account_deleted_at, retention_expires_at)
     VALUES (?, ?, NULL, NULL, NULL)`,
  ).bind(hash, nowIsoValue).run();

  const claim = await env.DB.prepare(
    "SELECT free_grant_claimed_at, account_deleted_at, retention_expires_at FROM free_grant_claims WHERE google_sub_hash = ? LIMIT 1",
  ).bind(hash).first();
  return { googleSubHash: hash, freeGrantEligible: !claim?.account_deleted_at && !claim?.free_grant_claimed_at };
}

export async function handleAccountDeletionRequest(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/auth/delete-account") return null;
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
  if (!sameOrigin(request)) return json({ error: "invalid_origin" }, 403);
  if (!env.DB) return json({ error: "service_unavailable" }, 503);

  const token = parseCookie(request.headers.get("Cookie") || "", SESSION_COOKIE);
  if (!token) return json({ error: "unauthorized" }, 401);
  const tokenDigest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  const tokenHash = Array.from(new Uint8Array(tokenDigest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const user = await env.DB.prepare(
    `SELECT u.id, u.google_sub
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
      LIMIT 1`,
  ).bind(tokenHash, Date.now()).first();
  if (!user) return json({ error: "unauthorized" }, 401);

  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.toLowerCase().includes("application/json")) return json({ error: "unsupported_media_type" }, 415);
  let rawBody;
  try { rawBody = await request.text(); } catch { return json({ error: "invalid_request" }, 400); }
  if (rawBody.length > 1024) return json({ error: "request_too_large" }, 413);
  let body;
  try { body = JSON.parse(rawBody); } catch { return json({ error: "invalid_request" }, 400); }
  if (body?.confirmation !== "DELETE") return json({ error: "confirmation_required" }, 400);

  const untransferableWorkspace = await env.DB.prepare(
    `SELECT wm.workspace_id
       FROM workspace_memberships wm
      WHERE wm.user_id = ? AND wm.role = 'owner'
        AND EXISTS (
          SELECT 1 FROM workspace_memberships member
           WHERE member.workspace_id = wm.workspace_id AND member.user_id <> ?
        )
        AND NOT EXISTS (
          SELECT 1 FROM workspace_memberships owner
           WHERE owner.workspace_id = wm.workspace_id
             AND owner.user_id <> ? AND owner.role = 'owner'
        )
      LIMIT 1`,
  ).bind(user.id, user.id, user.id).first();
  if (untransferableWorkspace) {
    return json({ error: "workspace_transfer_required" }, 409);
  }

  const connection = await env.DB.prepare(
    "SELECT refresh_token_ciphertext FROM google_oauth_connections WHERE user_id = ? LIMIT 1",
  ).bind(user.id).first();
  if (connection && env.GOOGLE_TOKEN_ENCRYPTION_KEY) {
    try {
      const refreshToken = await decryptGoogleToken(connection.refresh_token_ciphertext, env.GOOGLE_TOKEN_ENCRYPTION_KEY);
      await fetch(GOOGLE_REVOKE_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refreshToken }),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      // Local data deletion proceeds even if Google's revocation endpoint is unavailable.
    }
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = new Date(now.getTime() + ABUSE_RETENTION_MS).toISOString();
  const googleSubHash = await getGoogleSubjectHash(user.google_sub);

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO free_grant_claims
         (google_sub_hash, first_seen_at, free_grant_claimed_at, account_deleted_at, retention_expires_at)
       VALUES (?, ?, NULL, ?, ?)
       ON CONFLICT(google_sub_hash) DO UPDATE SET
         account_deleted_at = excluded.account_deleted_at,
         retention_expires_at = excluded.retention_expires_at`,
    ).bind(googleSubHash, nowIso, nowIso, expiresAt),
    env.DB.prepare("UPDATE plan_usage SET retention_expires_at = ? WHERE subject_hash = ?").bind(expiresAt, googleSubHash),
    env.DB.prepare(
      `DELETE FROM workspaces
        WHERE id IN (SELECT workspace_id FROM workspace_memberships WHERE user_id = ?)
          AND NOT EXISTS (
            SELECT 1 FROM workspace_memberships member
             WHERE member.workspace_id = workspaces.id AND member.user_id <> ?
          )`,
    ).bind(user.id, user.id),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id),
  ]);

  const response = json(
    { deleted: true, message: "Your account and associated workspace data have been deleted." },
    200,
    { "Set-Cookie": clearSessionCookie() },
  );
  response.headers.append("Set-Cookie", clearOAuthStateCookie());
  return response;
}

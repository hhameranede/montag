import { handleGoogleIntegrationRequest, saveGoogleOAuthConnection } from "./google-integration.js";
import { ensureFreeGrantClaim } from "./account-deletion.js";
import { getPlanEntitlements } from "./plan-entitlements.js";

const SESSION_COOKIE = "__Host-orgarank_session";
const OAUTH_STATE_COOKIE = "__Host-orgarank_oauth_state";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const OAUTH_START_RATE_LIMIT = 20;
const OAUTH_START_WINDOW_MS = 10 * 60 * 1000;
const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_JWKS_ENDPOINT = "https://www.googleapis.com/oauth2/v3/certs";

const encoder = new TextEncoder();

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

function randomToken(byteLength = 32) {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

export async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export function parseCookies(header = "") {
  const cookies = {};
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 1) continue;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (!key) continue;
    try {
      cookies[key] = decodeURIComponent(value);
    } catch {
      cookies[key] = value;
    }
  }
  return cookies;
}

export function createSessionCookie(token, maxAge = SESSION_TTL_SECONDS) {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

export function createOAuthStateCookie(state) {
  return `${OAUTH_STATE_COOKIE}=${encodeURIComponent(state)}; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax`;
}

export function clearOAuthStateCookie() {
  return `${OAUTH_STATE_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

export function isSameOriginMutation(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

function redirectToApp(request, error, clearState = false) {
  const target = new URL("/app", request.url);
  if (error) target.searchParams.set("google", error);
  const headers = new Headers({ Location: target.toString(), "Cache-Control": "no-store" });
  if (clearState) headers.append("Set-Cookie", clearOAuthStateCookie());
  return new Response(null, { status: 302, headers });
}

function redirectToLogin(request, error, clearState = false) {
  const target = new URL("/login", request.url);
  if (error) target.searchParams.set("error", error);
  const headers = new Headers({
    Location: target.toString(),
    "Cache-Control": "no-store",
  });
  if (clearState) headers.append("Set-Cookie", clearOAuthStateCookie());
  return new Response(null, { status: 302, headers });
}

async function readSession(request, env) {
  if (!env.DB) return null;
  const token = parseCookies(request.headers.get("Cookie") || "")[SESSION_COOKIE];
  if (!token) return null;

  const tokenHash = await sha256Hex(token);
  const now = Date.now();
  const session = await env.DB.prepare(
    `SELECT u.id, u.email, u.display_name, u.avatar_url, u.google_sub, u.plan
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
        AND s.revoked_at IS NULL
        AND s.expires_at > ?
      LIMIT 1`,
  ).bind(tokenHash, now).first();

  if (!session) return null;

  const grantEligibility = await ensureFreeGrantClaim(env, session.google_sub, new Date(now).toISOString());

  await env.DB.prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?")
    .bind(new Date(now).toISOString(), tokenHash).run();

  const membershipResult = await env.DB.prepare(
    `SELECT w.id, w.name, w.slug, wm.role
       FROM workspace_memberships wm
       JOIN workspaces w ON w.id = wm.workspace_id
      WHERE wm.user_id = ?
      ORDER BY wm.created_at ASC`,
  ).bind(session.id).all();

  return {
    quotaIdentityHash: grantEligibility.googleSubHash,
    user: {
      id: session.id,
      email: session.email,
      name: session.display_name,
      picture: session.avatar_url,
      freeGrantEligible: grantEligibility.freeGrantEligible,
      plan: getPlanEntitlements(session.plan),
    },
    workspaces: membershipResult.results || [],
  };
}

async function getGoogleJwks() {
  const cache = globalThis.caches?.default;
  const cacheKey = new Request(GOOGLE_JWKS_ENDPOINT);
  let response = cache ? await cache.match(cacheKey) : null;

  if (!response) {
    response = await fetch(cacheKey);
    if (!response.ok) throw new Error("google_jwks_unavailable");
    if (cache) await cache.put(cacheKey, response.clone());
  }

  return response.json();
}

async function validateGoogleIdToken(idToken, clientId, expectedNonceHash) {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("invalid_id_token");

  const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0])));
  const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1])));
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("invalid_id_token_algorithm");

  const jwks = await getGoogleJwks();
  const jwk = (jwks.keys || []).find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) throw new Error("google_signing_key_not_found");

  const publicKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signatureValid = await crypto.subtle.verify(
    { name: "RSASSA-PKCS1-v1_5" },
    publicKey,
    base64UrlDecode(parts[2]),
    encoder.encode(`${parts[0]}.${parts[1]}`),
  );
  if (!signatureValid) throw new Error("invalid_id_token_signature");

  const now = Math.floor(Date.now() / 1000);
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const validIssuer = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!validIssuer || !audiences.includes(clientId)) throw new Error("invalid_id_token_issuer_or_audience");
  if (claims.azp && claims.azp !== clientId) throw new Error("invalid_authorized_party");
  if (audiences.length > 1 && claims.azp !== clientId) throw new Error("missing_authorized_party");
  if (typeof claims.exp !== "number" || claims.exp <= now) throw new Error("expired_id_token");
  if (typeof claims.iat !== "number" || claims.iat > now + 60) throw new Error("invalid_id_token_time");
  if (typeof claims.nbf === "number" && claims.nbf > now) throw new Error("id_token_not_yet_valid");
  if (typeof claims.sub !== "string" || !claims.sub) throw new Error("missing_google_subject");
  if (typeof claims.email !== "string" || !(claims.email_verified === true || claims.email_verified === "true")) {
    throw new Error("unverified_google_email");
  }
  if (typeof claims.nonce !== "string" || !constantTimeEqual(await sha256Hex(claims.nonce), expectedNonceHash)) {
    throw new Error("invalid_oidc_nonce");
  }

  return claims;
}

async function consumeOAuthStartRateLimit(env, request, now = Date.now()) {
  const clientIp = request.headers.get("CF-Connecting-IP")?.trim() || "unknown";
  const ipHash = await sha256Hex(`orgarank:oauth-start:v1:${clientIp}`);
  const windowStart = Math.floor(now / OAUTH_START_WINDOW_MS) * OAUTH_START_WINDOW_MS;
  const result = await env.DB.prepare(
    `INSERT INTO oauth_start_rate_limits (ip_hash, window_start, request_count)
     VALUES (?, ?, 1)
     ON CONFLICT(ip_hash) DO UPDATE SET
       window_start = CASE
         WHEN oauth_start_rate_limits.window_start = excluded.window_start
         THEN oauth_start_rate_limits.window_start ELSE excluded.window_start END,
       request_count = CASE
         WHEN oauth_start_rate_limits.window_start = excluded.window_start
         THEN oauth_start_rate_limits.request_count + 1 ELSE 1 END
     WHERE oauth_start_rate_limits.window_start != excluded.window_start
        OR oauth_start_rate_limits.request_count < ?
     RETURNING request_count`,
  ).bind(ipHash, windowStart, OAUTH_START_RATE_LIMIT).first();

  return {
    allowed: Boolean(result && result.request_count <= OAUTH_START_RATE_LIMIT),
    retryAfterSeconds: Math.max(1, Math.ceil((windowStart + OAUTH_START_WINDOW_MS - now) / 1000)),
    requestCount: result?.request_count ?? null,
  };
}

async function beginGoogleOAuth(request, env, purpose, userId = null) {
  if (!env.DB || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) {
    return redirectToLogin(request, "not_configured");
  }
  if (purpose === "connect" && (!userId || !env.GOOGLE_TOKEN_ENCRYPTION_KEY)) {
    return redirectToApp(request, "google_token_encryption_not_configured");
  }

  const requestOrigin = new URL(request.url).origin;
  let redirectOrigin;
  try {
    redirectOrigin = new URL(env.GOOGLE_REDIRECT_URI).origin;
  } catch {
    return purpose === "connect" ? redirectToApp(request, "not_configured") : redirectToLogin(request, "not_configured");
  }
  if (requestOrigin !== redirectOrigin) {
    return purpose === "connect" ? redirectToApp(request, "invalid_origin") : redirectToLogin(request, "invalid_origin");
  }

  let rateLimit;
  try {
    rateLimit = await consumeOAuthStartRateLimit(env, request);
  } catch {
    return json({ error: "oauth_rate_limit_unavailable" }, 503);
  }
  if (!rateLimit.allowed) {
    return json(
      { error: "rate_limited", message: "Too many Google sign-in attempts. Please try again later." },
      429,
      { "Retry-After": String(rateLimit.retryAfterSeconds) },
    );
  }

  const state = randomToken(32);
  const nonce = randomToken(32);
  const codeVerifier = randomToken(48);
  const challenge = base64UrlEncode(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(codeVerifier))));
  const now = Date.now();

  await env.DB.prepare(
    `INSERT INTO oauth_login_states (state_hash, nonce_hash, code_verifier, purpose, user_id, created_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    await sha256Hex(state),
    await sha256Hex(nonce),
    codeVerifier,
    purpose,
    userId,
    new Date(now).toISOString(),
    now + OAUTH_STATE_TTL_MS,
  ).run();

  const scopes = ["openid", "email", "profile"];
  if (purpose === "connect") scopes.push(
    "https://www.googleapis.com/auth/webmasters.readonly",
    "https://www.googleapis.com/auth/analytics.readonly",
  );

  const authorizationUrl = new URL(GOOGLE_AUTH_ENDPOINT);
  const parameters = {
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.GOOGLE_REDIRECT_URI,
    response_type: "code",
    scope: scopes.join(" "),
    state,
    nonce,
    code_challenge: challenge,
    code_challenge_method: "S256",
  };
  if (purpose === "connect") {
    parameters.access_type = "offline";
    parameters.include_granted_scopes = "true";
    parameters.prompt = "consent select_account";
  } else {
    parameters.prompt = "select_account";
  }
  authorizationUrl.search = new URLSearchParams(parameters).toString();

  const headers = new Headers({ Location: authorizationUrl.toString(), "Cache-Control": "no-store" });
  headers.append("Set-Cookie", createOAuthStateCookie(state));
  return new Response(null, { status: 302, headers });
}

async function beginGoogleLogin(request, env) {
  return beginGoogleOAuth(request, env, "login");
}

async function beginGoogleConnect(request, env, session) {
  return beginGoogleOAuth(request, env, "connect", session.user.id);
}

async function completeGoogleLogin(request, env) {
  if (!env.DB || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) {
    return redirectToLogin(request, "not_configured", true);
  }

  const url = new URL(request.url);
  if (url.searchParams.has("error")) {
    const session = await readSession(request, env);
    return session
      ? redirectToApp(request, "google_denied", true)
      : redirectToLogin(request, "google_denied", true);
  }

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const stateCookie = parseCookies(request.headers.get("Cookie") || "")[OAUTH_STATE_COOKIE];
  if (!state || !code || !stateCookie || !constantTimeEqual(state, stateCookie)) {
    const session = await readSession(request, env);
    return session
      ? redirectToApp(request, "invalid_state", true)
      : redirectToLogin(request, "invalid_state", true);
  }

  const stateHash = await sha256Hex(state);
  const now = Date.now();
  const pending = await env.DB.prepare(
    "SELECT state_hash, nonce_hash, code_verifier, purpose, user_id FROM oauth_login_states WHERE state_hash = ? AND expires_at > ? LIMIT 1",
  ).bind(stateHash, now).first();
  if (!pending) {
    const session = await readSession(request, env);
    return session
      ? redirectToApp(request, "invalid_state", true)
      : redirectToLogin(request, "invalid_state", true);
  }

  await env.DB.prepare("DELETE FROM oauth_login_states WHERE state_hash = ?").bind(stateHash).run();

  try {
    const tokenResponse = await fetch(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: env.GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
        code_verifier: pending.code_verifier,
      }),
    });
    if (!tokenResponse.ok) throw new Error("google_token_exchange_failed");

    const tokenPayload = await tokenResponse.json();
    if (typeof tokenPayload.id_token !== "string") throw new Error("missing_google_id_token");
    const claims = await validateGoogleIdToken(tokenPayload.id_token, env.GOOGLE_CLIENT_ID, pending.nonce_hash);

    if (pending.purpose === "connect") {
      const session = await readSession(request, env);
      if (!session || session.user.id !== pending.user_id) {
        return redirectToLogin(request, "authentication_failed", true);
      }
      if (!pending.user_id || !env.GOOGLE_TOKEN_ENCRYPTION_KEY) {
        return redirectToApp(request, "google_token_encryption_not_configured", true);
      }
      const user = await env.DB.prepare("SELECT id, google_sub FROM users WHERE id = ? LIMIT 1")
        .bind(pending.user_id).first();
      if (!user || user.google_sub !== claims.sub) {
        return redirectToApp(request, "google_account_mismatch", true);
      }
      await saveGoogleOAuthConnection(env, user.id, tokenPayload);
      return redirectToApp(request, "google_connected", true);
    }

    const nowIso = new Date().toISOString();
    const userId = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO users (id, google_sub, email, email_verified, display_name, avatar_url, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?, ?, ?)
       ON CONFLICT(google_sub) DO UPDATE SET
         email = excluded.email,
         email_verified = 1,
         display_name = excluded.display_name,
         avatar_url = excluded.avatar_url,
         updated_at = excluded.updated_at`,
    ).bind(
      userId,
      claims.sub,
      claims.email.trim().toLowerCase(),
      typeof claims.name === "string" ? claims.name.slice(0, 160) : claims.email.split("@")[0],
      typeof claims.picture === "string" ? claims.picture.slice(0, 2048) : null,
      nowIso,
      nowIso,
    ).run();

    const user = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ? LIMIT 1")
      .bind(claims.sub).first();
    if (!user?.id) throw new Error("user_persistence_failed");

    await ensureFreeGrantClaim(env, claims.sub, nowIso);

    const membership = await env.DB.prepare(
      "SELECT workspace_id FROM workspace_memberships WHERE user_id = ? LIMIT 1",
    ).bind(user.id).first();

    if (!membership) {
      const workspaceId = `personal-${user.id}`;
      await env.DB.batch([
        env.DB.prepare("INSERT OR IGNORE INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
          .bind(workspaceId, "My workspace", workspaceId, nowIso),
        env.DB.prepare(
          "INSERT OR IGNORE INTO workspace_memberships (id, workspace_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)",
        ).bind(crypto.randomUUID(), workspaceId, user.id, nowIso),
      ]);
    }

    const sessionToken = randomToken(32);
    const sessionHash = await sha256Hex(sessionToken);
    const expiresAt = Date.now() + SESSION_TTL_SECONDS * 1000;
    await env.DB.prepare(
      "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)",
    ).bind(sessionHash, user.id, nowIso, expiresAt, nowIso).run();

    const headers = new Headers({ Location: new URL("/app", request.url).toString(), "Cache-Control": "no-store" });
    headers.append("Set-Cookie", createSessionCookie(sessionToken));
    headers.append("Set-Cookie", clearOAuthStateCookie());
    return new Response(null, { status: 302, headers });
  } catch (error) {
    const code = error instanceof Error ? error.message : "authentication_failed";
    if (pending.purpose === "connect") {
      const safeCodes = new Set([
        "google_required_scopes_missing",
        "google_refresh_token_missing",
        "google_token_encryption_not_configured",
        "invalid_google_token_encryption_key",
        "google_account_mismatch",
      ]);
      return redirectToApp(request, safeCodes.has(code) ? code : "google_connect_failed", true);
    }
    return redirectToLogin(request, "authentication_failed", true);
  }
}

async function currentUser(request, env) {
  if (!env.DB) return json({ authenticated: false, setupRequired: true });
  const session = await readSession(request, env);
  if (!session) {
    return json({
      authenticated: false,
      setupRequired: !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI,
    });
  }

  return json({
    authenticated: true,
    user: session.user,
    workspaces: session.workspaces,
  });
}

async function logout(request, env) {
  if (!isSameOriginMutation(request)) return json({ error: "invalid_origin" }, 403);
  const token = parseCookies(request.headers.get("Cookie") || "")[SESSION_COOKIE];
  if (token && env.DB) {
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(token)).run();
  }
  return json({ authenticated: false }, 200, { "Set-Cookie": clearSessionCookie() });
}

export async function handleAuthRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/api/auth/me" && request.method === "GET") return currentUser(request, env);
  if (path === "/api/auth/logout" && request.method === "POST") return logout(request, env);
  if (path === "/api/auth/google/start" && request.method === "GET") return beginGoogleLogin(request, env);
  if (path === "/api/auth/google/callback" && request.method === "GET") return completeGoogleLogin(request, env);

  if (path === "/api/google/connect/start" && request.method === "GET") {
    const session = await readSession(request, env);
    if (!session) return json({ error: "unauthorized" }, 401);
    return beginGoogleConnect(request, env, session);
  }

  if (path.startsWith("/api/google/")) {
    const session = await readSession(request, env);
    if (!session) return json({ error: "unauthorized" }, 401);
    const integrationResponse = await handleGoogleIntegrationRequest(request, env, session);
    if (integrationResponse) return integrationResponse;
  }

  if (path.startsWith("/api/auth/")) return json({ error: "method_not_allowed" }, 405, { Allow: "GET, POST" });
  return null;
}

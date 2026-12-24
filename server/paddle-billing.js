/**
 * Real Paddle Billing API v1 integration + HMAC-SHA256 webhook verification.
 * Requires server-side env vars: PADDLE_API_KEY, PADDLE_WEBHOOK_SECRET, PADDLE_PRICE_DEVELOPER, PADDLE_PRICE_PRO, PADDLE_ENV.
 */

const SESSION_COOKIE = "__Host-orgarank_session";
const ALLOWED_PLANS = new Set(["developer", "pro"]);
const encoder = new TextEncoder();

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

function timingSafeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function authenticateUser(request, env) {
  if (!env.DB) return { error: json({ error: "service_unavailable" }, 503) };
  const token = parseCookie(request.headers.get("Cookie") || "", SESSION_COOKIE);
  if (!token) return { error: json({ error: "unauthorized" }, 401) };

  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");

  const session = await env.DB.prepare(
    `SELECT u.id AS user_id, u.email, u.plan
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ?
      LIMIT 1`,
  ).bind(tokenHash, Date.now()).first();

  if (!session) return { error: json({ error: "unauthorized" }, 401) };
  return { userId: session.user_id, email: session.email, plan: session.plan || "free" };
}

/**
 * Verifies Paddle Billing `Paddle-Signature` header (`ts=<unix>;h1=<hmac_sha256_hex>`).
 * Supports multiple `h1=` signatures for zero-downtime secret rotation.
 */
export async function verifyPaddleWebhookSignature(rawBody, sigHeader, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!rawBody || !sigHeader || !secret) return false;
  let timestamp = NaN;
  const signatures = [];

  for (const part of String(sigHeader).split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key === "ts") timestamp = Number(val);
    if (key === "h1" && /^[0-9a-fA-F]{64}$/.test(val)) signatures.push(val.toLowerCase());
  }

  if (!Number.isFinite(timestamp) || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - timestamp) > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}:${rawBody}`));
  const expected = Array.from(new Uint8Array(signed), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return signatures.some((sig) => timingSafeEqualHex(expected, sig));
}

function paddleBaseUrl(env) {
  return String(env.PADDLE_ENV || "sandbox").toLowerCase() === "production"
    ? "https://api.paddle.com"
    : "https://sandbox-api.paddle.com";
}

export async function handlePaddleBillingRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (
    path !== "/api/billing/paddle/status" &&
    path !== "/api/billing/paddle/checkout" &&
    path !== "/api/billing/paddle/webhook"
  ) {
    return null;
  }

  const configured = Boolean(env.PADDLE_API_KEY && (env.PADDLE_PRICE_DEVELOPER || env.PADDLE_PRICE_PRO));
  const environment = String(env.PADDLE_ENV || "sandbox").toLowerCase() === "production" ? "production" : "sandbox";

  if (path === "/api/billing/paddle/status") {
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
    const auth = await authenticateUser(request, env);
    if (auth.error) return auth.error;
    return json({
      provider: "paddle",
      configured,
      environment,
      activePlan: auth.plan,
      webhookConfigured: Boolean(env.PADDLE_WEBHOOK_SECRET),
      availablePlans: {
        developer: Boolean(env.PADDLE_API_KEY && env.PADDLE_PRICE_DEVELOPER),
        pro: Boolean(env.PADDLE_API_KEY && env.PADDLE_PRICE_PRO),
      },
    });
  }

  if (path === "/api/billing/paddle/checkout") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!sameOrigin(request)) return json({ error: "invalid_origin" }, 403);
    const auth = await authenticateUser(request, env);
    if (auth.error) return auth.error;

    let body;
    try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }
    const planKey = String(body?.plan || "").toLowerCase();
    if (!ALLOWED_PLANS.has(planKey)) return json({ error: "invalid_plan" }, 400);

    const priceId = planKey === "pro" ? env.PADDLE_PRICE_PRO : env.PADDLE_PRICE_DEVELOPER;
    if (!env.PADDLE_API_KEY || !priceId) {
      return json({
        error: "paddle_not_configured",
        message: "Paddle API key and price IDs are not configured on the server yet.",
      }, 503);
    }

    const paddleRes = await fetch(`${paddleBaseUrl(env)}/transactions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.PADDLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        items: [{ price_id: priceId, quantity: 1 }],
        custom_data: { user_id: auth.userId, plan: planKey },
        customer: { email: auth.email },
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!paddleRes.ok) {
      return json({ error: "paddle_transaction_failed" }, 502);
    }
    const payload = await paddleRes.json();
    const txId = payload?.data?.id || "";
    const checkoutUrl = payload?.data?.checkout?.url || "";
    return json({ transactionId: txId, checkoutUrl, environment });
  }

  if (path === "/api/billing/paddle/webhook") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!env.DB || !env.PADDLE_WEBHOOK_SECRET) {
      return json({ error: "paddle_webhook_not_configured" }, 503);
    }
    const rawBody = await request.text();
    const sigHeader = request.headers.get("Paddle-Signature") || "";
    const valid = await verifyPaddleWebhookSignature(rawBody, sigHeader, env.PADDLE_WEBHOOK_SECRET);
    if (!valid) return json({ error: "invalid_signature" }, 400);

    let event;
    try { event = JSON.parse(rawBody); } catch { return json({ error: "invalid_json" }, 400); }
    const eventId = String(event?.event_id || event?.notification_id || "");
    const eventType = String(event?.event_type || "");
    if (!eventId || !eventType) return json({ error: "invalid_event" }, 400);

    const existing = await env.DB.prepare("SELECT id FROM paddle_events WHERE event_id = ? LIMIT 1").bind(eventId).first();
    if (existing) return json({ received: true, duplicate: true });

    const dataObj = event?.data || {};
    const customData = dataObj?.custom_data || {};
    const targetUserId = String(customData?.user_id || "");
    const targetPlan = String(customData?.plan || "").toLowerCase();
    let updatedPlan = null;

    if ((eventType === "transaction.completed" || eventType === "subscription.activated") && targetUserId && ALLOWED_PLANS.has(targetPlan)) {
      await env.DB.prepare("UPDATE users SET plan = ?, updated_at = ? WHERE id = ?")
        .bind(targetPlan, new Date().toISOString(), targetUserId).run();
      updatedPlan = targetPlan;
    } else if (eventType === "subscription.canceled" && targetUserId) {
      await env.DB.prepare("UPDATE users SET plan = 'free', updated_at = ? WHERE id = ?")
        .bind(new Date().toISOString(), targetUserId).run();
      updatedPlan = "free";
    }

    await env.DB.prepare(
      "INSERT INTO paddle_events (id, event_id, event_type, user_id, plan, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(`pev_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`, eventId, eventType, targetUserId || null, updatedPlan, new Date().toISOString()).run();

    return json({ received: true });
  }

  return null;
}

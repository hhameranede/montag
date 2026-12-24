const SESSION_COOKIE = "__Host-orgarank_session";
const ALLOWED_PLANS = new Set(["developer", "pro"]);
const encoder = new TextEncoder();
const PADDLE_PRODUCTION_API = "https://api.paddle.com";
const PADDLE_SANDBOX_API = "https://sandbox-api.paddle.com";
const SUBSCRIPTION_EVENTS = new Set(["subscription.created", "subscription.activated", "subscription.updated", "subscription.canceled", "subscription.paused", "subscription.past_due", "subscription.resumed", "subscription.trialing"]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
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
async function authenticateUser(request, env) {
  if (!env.DB) return { error: json({ error: "service_unavailable" }, 503) };
  const token = parseCookie(request.headers.get("Cookie") || "", SESSION_COOKIE);
  if (!token) return { error: json({ error: "unauthorized" }, 401) };
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const session = await env.DB.prepare(`SELECT u.id AS user_id, u.email, u.plan FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? LIMIT 1`).bind(tokenHash, Date.now()).first();
  if (!session) return { error: json({ error: "unauthorized" }, 401) };
  return { userId: session.user_id, email: session.email, plan: session.plan || "free" };
}
function timingSafeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}
export async function verifyPaddleWebhookSignature(payload, signatureHeader, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof payload !== "string" || !signatureHeader || !secret) return false;
  const parts = Object.fromEntries(signatureHeader.split(/[;,]/).map((segment) => {
    const index = segment.indexOf("=");
    return index > 0 ? [segment.slice(0, index).trim(), segment.slice(index + 1).trim()] : ["", ""];
  }));
  const timestamp = Number(parts.ts);
  const signatures = String(parts.h1 || "").split(" ").filter(Boolean);
  if (!Number.isInteger(timestamp) || !signatures.length || Math.abs(nowSeconds - timestamp) > 5) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}:${payload}`));
  const expected = Array.from(new Uint8Array(signed), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return signatures.some((signature) => timingSafeEqual(expected, signature));
}
function paddleApiBase(env) {
  const configured = String(env.PADDLE_API_BASE_URL || PADDLE_PRODUCTION_API).replace(/\/$/, "");
  return configured === PADDLE_PRODUCTION_API || configured === PADDLE_SANDBOX_API ? configured : null;
}
function priceIdFromSubscription(subscription) {
  const item = Array.isArray(subscription?.items) ? subscription.items[0] : null;
  return item?.price?.id || item?.price_id || null;
}
function planForPrice(priceId, env) {
  if (!priceId) return null;
  if ([env.PADDLE_PRICE_DEVELOPER_MONTHLY, env.PADDLE_PRICE_DEVELOPER_ANNUAL].includes(priceId)) return "developer";
  if ([env.PADDLE_PRICE_PRO_MONTHLY, env.PADDLE_PRICE_PRO_ANNUAL].includes(priceId)) return "pro";
  return null;
}
function subscriptionStatusForEvent(eventType, subscription) {
  if (eventType === "subscription.canceled") return "canceled";
  if (eventType === "subscription.paused") return "paused";
  if (eventType === "subscription.past_due") return "past_due";
  return String(subscription?.status || "");
}

export async function handleBillingRequest(request, env) {
  const path = new URL(request.url).pathname;
  if (!["/api/billing/status", "/api/billing/checkout-session", "/api/billing/webhook"].includes(path)) return null;
  const apiBase = paddleApiBase(env);
  const developerConfigured = Boolean(env.PADDLE_API_KEY && env.PADDLE_PRICE_DEVELOPER_MONTHLY && env.PADDLE_PRICE_DEVELOPER_ANNUAL && apiBase);
  const proConfigured = Boolean(env.PADDLE_API_KEY && env.PADDLE_PRICE_PRO_MONTHLY && env.PADDLE_PRICE_PRO_ANNUAL && apiBase);
  const configured = developerConfigured && proConfigured && Boolean(env.PADDLE_WEBHOOK_SECRET);

  if (path === "/api/billing/status") {
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
    const auth = await authenticateUser(request, env);
    if (auth.error) return auth.error;
    const subscription = await env.DB.prepare(`SELECT subscription_id, plan, status, current_billing_period_ends_at FROM paddle_subscriptions WHERE user_id = ? AND status IN ('active', 'trialing', 'past_due', 'paused') ORDER BY updated_at DESC LIMIT 1`).bind(auth.userId).first();
    return json({
      provider: "paddle", configured, activePlan: auth.plan,
      availablePlans: {
        developer: developerConfigured,
        pro: proConfigured,
        billingPeriods: {
          monthly: Boolean(env.PADDLE_PRICE_DEVELOPER_MONTHLY && env.PADDLE_PRICE_PRO_MONTHLY),
          annual: Boolean(env.PADDLE_PRICE_DEVELOPER_ANNUAL && env.PADDLE_PRICE_PRO_ANNUAL),
        },
      },
      subscription: subscription ? { id: subscription.subscription_id, plan: subscription.plan, status: subscription.status, currentPeriodEndsAt: subscription.current_billing_period_ends_at } : null,
    });
  }

  if (path === "/api/billing/checkout-session") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!sameOrigin(request)) return json({ error: "invalid_origin" }, 403);
    const auth = await authenticateUser(request, env);
    if (auth.error) return auth.error;
    if (!env.PADDLE_API_KEY || !apiBase || !env.PADDLE_WEBHOOK_SECRET) return json({ error: "billing_not_configured", message: "Paddle checkout is unavailable until API credentials, prices, and the verified webhook destination are configured." }, 503);
    const rawBody = await request.text();
    if (rawBody.length > 4096) return json({ error: "request_too_large" }, 413);
    let body;
    try { body = JSON.parse(rawBody); } catch { return json({ error: "invalid_json" }, 400); }
    const planKey = String(body?.plan || "").toLowerCase();
    if (!ALLOWED_PLANS.has(planKey)) return json({ error: "invalid_plan" }, 400);
    const billingPeriod = body?.billingPeriod === undefined ? "monthly" : String(body.billingPeriod).toLowerCase();
    if (!["monthly", "annual"].includes(billingPeriod)) return json({ error: "invalid_billing_period" }, 400);
    const priceId = planKey === "pro"
      ? (billingPeriod === "annual" ? env.PADDLE_PRICE_PRO_ANNUAL : env.PADDLE_PRICE_PRO_MONTHLY)
      : (billingPeriod === "annual" ? env.PADDLE_PRICE_DEVELOPER_ANNUAL : env.PADDLE_PRICE_DEVELOPER_MONTHLY);
    if (!priceId) return json({ error: "billing_not_configured", message: "The selected Paddle plan has no active price configured yet." }, 503);
    const existing = await env.DB.prepare(`SELECT subscription_id FROM paddle_subscriptions WHERE user_id = ? AND status IN ('active', 'trialing', 'past_due', 'paused') ORDER BY updated_at DESC LIMIT 1`).bind(auth.userId).first();
    if (existing) return json({ error: "subscription_already_exists", message: "An existing subscription is linked to this account. Manage or cancel it before starting another checkout." }, 409);

    const paddleResponse = await fetch(`${apiBase}/transactions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.PADDLE_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ price_id: priceId, quantity: 1 }], collection_mode: "automatic", custom_data: { orgarank_user_id: auth.userId, orgarank_plan: planKey, orgarank_billing_period: billingPeriod } }),
      signal: AbortSignal.timeout(10000),
    });
    if (!paddleResponse.ok) return json({ error: "paddle_transaction_failed" }, 502);
    const result = await paddleResponse.json();
    const transaction = result?.data;
    const checkoutUrl = transaction?.checkout?.url;
    if (!transaction?.id || typeof checkoutUrl !== "string" || !checkoutUrl.startsWith("https://")) return json({ error: "paddle_checkout_unavailable" }, 502);
    return json({ url: checkoutUrl, transactionId: transaction.id });
  }

  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!env.DB || !env.PADDLE_WEBHOOK_SECRET) return json({ error: "webhook_not_configured" }, 503);
  const rawBody = await request.text();
  if (rawBody.length > 256 * 1024) return json({ error: "request_too_large" }, 413);
  if (!await verifyPaddleWebhookSignature(rawBody, request.headers.get("Paddle-Signature") || "", env.PADDLE_WEBHOOK_SECRET)) return json({ error: "invalid_signature" }, 400);
  let event;
  try { event = JSON.parse(rawBody); } catch { return json({ error: "invalid_json" }, 400); }
  const eventId = String(event?.event_id || "");
  const eventType = String(event?.event_type || "");
  const occurredAt = String(event?.occurred_at || new Date().toISOString());
  if (!eventId || !eventType || !Number.isFinite(Date.parse(occurredAt))) return json({ error: "invalid_event" }, 400);
  const duplicate = await env.DB.prepare("SELECT event_id FROM billing_events WHERE event_id = ? LIMIT 1").bind(eventId).first();
  if (duplicate) return json({ received: true, duplicate: true });

  let updatedUserId = null;
  let updatedPlan = null;
  if (SUBSCRIPTION_EVENTS.has(eventType)) {
    const subscription = event?.data || {};
    const subscriptionId = String(subscription.id || "");
    if (!subscriptionId) return json({ error: "invalid_subscription_event" }, 400);
    const previous = await env.DB.prepare("SELECT user_id, plan, price_id, customer_id, status FROM paddle_subscriptions WHERE subscription_id = ? LIMIT 1").bind(subscriptionId).first();
    const customData = subscription.custom_data || {};
    const userId = String(customData.orgarank_user_id || previous?.user_id || "");
    const priceId = priceIdFromSubscription(subscription) || previous?.price_id || "";
    const mappedPlan = priceId ? planForPrice(priceId, env) : previous?.plan || null;
    if (!userId || !mappedPlan || !ALLOWED_PLANS.has(mappedPlan)) return json({ error: "subscription_mapping_unavailable" }, 503);
    const status = subscriptionStatusForEvent(eventType, subscription);
    // A past_due event keeps an already-entitled subscription in its grace period,
    // but must never grant paid access when it is the first event we have seen.
    const hasExistingGraceEntitlement = status === "past_due"
      && previous
      && previous.user_id === userId
      && previous.plan === mappedPlan
      && ["active", "trialing", "past_due"].includes(previous.status);
    const entitledPlan = status === "active" || status === "trialing" || hasExistingGraceEntitlement ? mappedPlan : "free";
    const now = new Date().toISOString();
    const currentPeriodEndsAt = subscription?.current_billing_period?.ends_at || null;
    await env.DB.prepare(`INSERT INTO paddle_subscriptions (subscription_id, user_id, customer_id, price_id, plan, status, current_billing_period_ends_at, last_event_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(subscription_id) DO UPDATE SET user_id=excluded.user_id, customer_id=excluded.customer_id, price_id=excluded.price_id, plan=excluded.plan, status=excluded.status, current_billing_period_ends_at=excluded.current_billing_period_ends_at, last_event_at=excluded.last_event_at, updated_at=excluded.updated_at
      WHERE excluded.last_event_at >= paddle_subscriptions.last_event_at`).bind(subscriptionId, userId, subscription.customer_id || previous?.customer_id || null, priceId, mappedPlan, status, currentPeriodEndsAt, occurredAt, now, now).run();
    await env.DB.prepare(`UPDATE users SET plan = ?, updated_at = ? WHERE id = ? AND EXISTS (
      SELECT 1 FROM paddle_subscriptions WHERE subscription_id = ? AND user_id = ? AND last_event_at = ? AND status IN ('active', 'trialing', 'canceled', 'paused', 'past_due')
    )`).bind(entitledPlan, now, userId, subscriptionId, userId, occurredAt).run();
    updatedUserId = userId;
    updatedPlan = entitledPlan;
  }
  await env.DB.prepare("INSERT OR IGNORE INTO billing_events (id, event_id, event_type, user_id, plan, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(`pbe_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`, eventId, eventType, updatedUserId, updatedPlan, occurredAt).run();
  return json({ received: true });
}

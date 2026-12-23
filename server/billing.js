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

function timingSafeEqualHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyStripeWebhookSignature(payload, sigHeader, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!payload || !sigHeader || !secret) return false;
  const parts = Object.fromEntries(
    sigHeader.split(",").map((segment) => {
      const idx = segment.indexOf("=");
      return idx > 0 ? [segment.slice(0, idx).trim(), segment.slice(idx + 1).trim()] : ["", ""];
    }),
  );
  const timestamp = Number(parts.t);
  const signature = parts.v1;
  if (!Number.isFinite(timestamp) || !signature) return false;
  if (Math.abs(nowSeconds - timestamp) > 300) return false;

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(`${timestamp}.${payload}`));
  const expected = Array.from(new Uint8Array(signed), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return timingSafeEqualHex(expected, signature);
}

export async function handleBillingRequest(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path !== "/api/billing/status" && path !== "/api/billing/checkout-session" && path !== "/api/billing/webhook") {
    return null;
  }

  const configured = Boolean(env.STRIPE_SECRET_KEY && (env.STRIPE_PRICE_DEVELOPER || env.STRIPE_PRICE_PRO));

  if (path === "/api/billing/status") {
    if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
    const auth = await authenticateUser(request, env);
    if (auth.error) return auth.error;
    return json({
      configured,
      activePlan: auth.plan,
      availablePlans: {
        developer: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_DEVELOPER),
        pro: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_PRO),
      },
    });
  }

  if (path === "/api/billing/checkout-session") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!sameOrigin(request)) return json({ error: "invalid_origin" }, 403);
    const auth = await authenticateUser(request, env);
    if (auth.error) return auth.error;

    let body;
    try { body = await request.json(); } catch { return json({ error: "invalid_json" }, 400); }
    const planKey = String(body?.plan || "").toLowerCase();
    if (!ALLOWED_PLANS.has(planKey)) return json({ error: "invalid_plan" }, 400);

    const priceId = planKey === "pro" ? env.STRIPE_PRICE_PRO : env.STRIPE_PRICE_DEVELOPER;
    if (!env.STRIPE_SECRET_KEY || !priceId) {
      return json({
        error: "billing_not_configured",
        message: "Stripe server credentials and price IDs are not configured in this environment yet.",
      }, 503);
    }

    const params = new URLSearchParams({
      mode: "subscription",
      "line_items[0][price]": priceId,
      "line_items[0][quantity]": "1",
      client_reference_id: auth.userId,
      customer_email: auth.email,
      success_url: `${url.origin}/app?billing=success`,
      cancel_url: `${url.origin}/app?billing=cancelled`,
      "metadata[plan]": planKey,
      "metadata[user_id]": auth.userId,
    });

    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params,
      signal: AbortSignal.timeout(8000),
    });

    if (!stripeRes.ok) {
      return json({ error: "stripe_session_failed" }, 502);
    }
    const session = await stripeRes.json();
    if (!session?.url) return json({ error: "stripe_session_failed" }, 502);
    return json({ url: session.url, id: session.id });
  }

  // Stripe Webhook Handler (server-side signature verification + idempotent plan update)
  if (path === "/api/billing/webhook") {
    if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
    if (!env.DB || !env.STRIPE_WEBHOOK_SECRET) {
      return json({ error: "webhook_not_configured" }, 503);
    }
    const rawBody = await request.text();
    const sigHeader = request.headers.get("Stripe-Signature") || "";
    const valid = await verifyStripeWebhookSignature(rawBody, sigHeader, env.STRIPE_WEBHOOK_SECRET);
    if (!valid) return json({ error: "invalid_signature" }, 400);

    let event;
    try { event = JSON.parse(rawBody); } catch { return json({ error: "invalid_json" }, 400); }
    const eventId = String(event?.id || "");
    const eventType = String(event?.type || "");
    if (!eventId || !eventType) return json({ error: "invalid_event" }, 400);

    const existing = await env.DB.prepare("SELECT id FROM billing_events WHERE event_id = ? LIMIT 1").bind(eventId).first();
    if (existing) return json({ received: true, duplicate: true });

    const obj = event?.data?.object || {};
    let updatedUserId = null;
    let updatedPlan = null;

    if (eventType === "checkout.session.completed") {
      const targetUserId = String(obj.metadata?.user_id || obj.client_reference_id || "");
      const targetPlan = String(obj.metadata?.plan || "");
      if (targetUserId && ALLOWED_PLANS.has(targetPlan)) {
        await env.DB.prepare("UPDATE users SET plan = ?, updated_at = ? WHERE id = ?")
          .bind(targetPlan, new Date().toISOString(), targetUserId).run();
        updatedUserId = targetUserId;
        updatedPlan = targetPlan;
      }
    } else if (eventType === "customer.subscription.deleted") {
      const targetUserId = String(obj.metadata?.user_id || "");
      if (targetUserId) {
        await env.DB.prepare("UPDATE users SET plan = 'free', updated_at = ? WHERE id = ?")
          .bind(new Date().toISOString(), targetUserId).run();
        updatedUserId = targetUserId;
        updatedPlan = "free";
      }
    }

    await env.DB.prepare(
      "INSERT INTO billing_events (id, event_id, event_type, user_id, plan, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).bind(`bev_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`, eventId, eventType, updatedUserId, updatedPlan, new Date().toISOString()).run();

    return json({ received: true });
  }

  return null;
}

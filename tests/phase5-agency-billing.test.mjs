import test from "node:test";
import worker from "../worker.js";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  buildContentGroups,
  buildKeywordClusters,
  buildPeriodComparison,
  extractContentGroup,
} from "../src/lib/content-groups.js";
import {
  handleAgencySuiteRequest,
  maskWebhookUrl,
  sanitizeBranding,
  validateSafeWebhookUrl,
} from "../server/agency-suite.js";
import {
  handleBillingRequest,
  verifyPaddleWebhookSignature,
} from "../server/billing.js";
import { handleWorkspaceToolsRequest } from "../server/workspace-tools.js";

function createTestDb() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const migrationsDir = path.resolve("migrations");
  for (const file of fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort()) {
    sqlite.exec(fs.readFileSync(path.join(migrationsDir, file), "utf8"));
  }
  const makePrepared = (sql, params = []) => ({
    bind(...next) { return makePrepared(sql, next); },
    async first() { return sqlite.prepare(sql).get(...params) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...params) }; },
    async run() {
      const info = sqlite.prepare(sql).run(...params);
      return { success: true, meta: { changes: Number(info.changes ?? 0) } };
    },
  });
  return {
    sqlite,
    DB: { prepare: (sql) => makePrepared(sql) },
  };
}

async function seedUserWithSession(db, { userId, email, name, workspaceId, role, token }) {
  const now = new Date().toISOString();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");

  db.sqlite.prepare("INSERT OR IGNORE INTO users (id, google_sub, email, email_verified, display_name, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)")
    .run(userId, `sub_${userId}`, email, name, now, now);
  db.sqlite.prepare("INSERT OR IGNORE INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
    .run(workspaceId, "Agency Workspace", `ws-${workspaceId}`, now);
  db.sqlite.prepare("INSERT INTO workspace_memberships (id, workspace_id, user_id, role, created_at) VALUES (?, ?, ?, ?, ?)")
    .run(`wm_${userId}`, workspaceId, userId, role, now);
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
    .run(tokenHash, userId, now, Date.now() + 3_600_000, now);

  return `__Host-orgarank_session=${token}`;
}

async function signPaddlePayload(payload, secret, timestamp = Math.floor(Date.now() / 1000)) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(`${timestamp}:${payload}`));
  const hex = Array.from(new Uint8Array(sigBuf), (b) => b.toString(16).padStart(2, "0")).join("");
  return `ts=${timestamp};h1=${hex}`;
}

test("extractContentGroup, buildContentGroups, buildKeywordClusters, and buildPeriodComparison work deterministically", () => {
  assert.equal(extractContentGroup("https://example.com/"), "/");
  assert.equal(extractContentGroup("https://example.com/blog/seo-guide"), "/blog/");
  assert.equal(extractContentGroup("/pricing"), "/pricing/");

  const groups = buildContentGroups({
    pages: [
      { name: "https://example.com/blog/a", clicks: 40, impressions: 1000, ctr: 0.04, position: 5 },
      { name: "https://example.com/blog/b", clicks: 60, impressions: 1000, ctr: 0.06, position: 3 },
      { name: "https://example.com/pricing", clicks: 50, impressions: 500, ctr: 0.1, position: 2 },
    ],
    pageAttribution: {
      rows: [
        { url: "https://example.com/blog/a", matched: true, sessions: 50, conversions: 2 },
        { url: "https://example.com/blog/b", matched: true, sessions: 70, conversions: 4 },
      ],
    },
  });
  const blogGroup = groups.find((g) => g.group === "/blog/");
  assert.ok(blogGroup);
  assert.equal(blogGroup.pageCount, 2);
  assert.equal(blogGroup.clicks, 100);
  assert.equal(blogGroup.sessions, 120);
  assert.equal(blogGroup.conversions, 6);

  const clusters = buildKeywordClusters({
    queries: [
      { name: "seo audit tool", clicks: 20, impressions: 400, ctr: 0.05, position: 6 },
      { name: "seo audit checklist", clicks: 30, impressions: 600, ctr: 0.05, position: 4 },
      { name: "pricing plans", clicks: 10, impressions: 100, ctr: 0.1, position: 2 },
    ],
    maxClusters: 5,
  });
  assert.ok(clusters.length >= 1);
  assert.equal(clusters[0].topic, "audit");
  assert.equal(clusters[0].queryCount, 2);

  const cmp = buildPeriodComparison({
    current: [{ date: "2026-12-03", value: 30 }, { date: "2026-12-04", value: 50 }],
    previous: [{ date: "2026-12-01", value: 20 }, { date: "2026-12-02", value: 20 }],
    metric: "value",
  });
  assert.equal(cmp.currentTotal, 80);
  assert.equal(cmp.previousTotal, 40);
  assert.equal(cmp.delta, 40);
  assert.equal(cmp.deltaPercent, 1);
  assert.equal(cmp.aligned.length, 2);
});

test("validateSafeWebhookUrl blocks SSRF vectors and sanitizeBranding strips unsafe values", () => {
  assert.equal(validateSafeWebhookUrl("https://hooks.slack.com/services/T1/B1/SECRET").ok, true);
  assert.equal(validateSafeWebhookUrl("http://hooks.slack.com/services/T1/B1/SECRET").ok, false);
  assert.equal(validateSafeWebhookUrl("https://localhost/hook").ok, false);
  assert.equal(validateSafeWebhookUrl("https://127.0.0.1/hook").ok, false);
  assert.equal(validateSafeWebhookUrl("https://10.0.0.1/hook").ok, false);
  assert.equal(validateSafeWebhookUrl("https://192.168.1.1/hook").ok, false);
  assert.equal(validateSafeWebhookUrl("https://169.254.169.254/latest/meta-data").ok, false);
  assert.equal(validateSafeWebhookUrl("https://user:pass@hooks.slack.com/test").ok, false);
  assert.equal(validateSafeWebhookUrl("https://hooks.slack.com:8443/test").ok, false);
  assert.equal(maskWebhookUrl("https://hooks.slack.com/services/T1/B1/ABCDEF123456"), "https://hooks.slack.com…123456");

  const safe = sanitizeBranding({
    agencyName: "Atlas SEO",
    logoUrl: "https://cdn.atlas.example/logo.svg",
    accentColor: "#24553a",
    hideOrgarankBrand: true,
    footerNote: "Prepared by Atlas.",
  });
  assert.equal(safe.logoUrl, "https://cdn.atlas.example/logo.svg");
  assert.equal(safe.accentColor, "#24553a");
  assert.equal(safe.hideOrgarankBrand, true);

  const stripped = sanitizeBranding({
    logoUrl: "javascript:alert(1)",
    accentColor: "red;background:url(x)",
  });
  assert.equal(stripped.logoUrl, "");
  assert.equal(stripped.accentColor, "#1c3026");
});

test("agency suite API enforces auth, origin, RBAC, masked webhooks, and team invite/role rules", async () => {
  const db = createTestDb();
  const env = { DB: db.DB };
  const origin = "https://orgarank.test";

  const unauth = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/branding`), env);
  assert.equal(unauth.status, 401);

  const ownerCookie = await seedUserWithSession(db, {
    userId: "usr_owner",
    email: "owner@orgarank.test",
    name: "Owner",
    workspaceId: "ws_agency",
    role: "owner",
    token: "tok_owner_p5",
  });
  const memberCookie = await seedUserWithSession(db, {
    userId: "usr_member",
    email: "member@orgarank.test",
    name: "Member",
    workspaceId: "ws_agency",
    role: "member",
    token: "tok_member_p5",
  });

  // Bad origin rejected
  const badOrigin = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/branding`, {
    method: "PUT",
    headers: { Cookie: ownerCookie, Origin: "https://evil.example", "Content-Type": "application/json" },
    body: JSON.stringify({ agencyName: "Hack" }),
  }), env);
  assert.equal(badOrigin.status, 403);

  // Member blocked from mutating branding
  const memberPut = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/branding`, {
    method: "PUT",
    headers: { Cookie: memberCookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ agencyName: "Nope" }),
  }), env);
  assert.equal(memberPut.status, 403);

  // Owner updates branding
  const ownerPut = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/branding`, {
    method: "PUT",
    headers: { Cookie: ownerCookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      agencyName: "Atlas Search",
      logoUrl: "https://cdn.atlas.example/logo.svg",
      accentColor: "#1d4e3e",
      hideOrgarankBrand: true,
      footerNote: "Client copy",
    }),
  }), env);
  assert.equal(ownerPut.status, 200);
  const brandJson = await ownerPut.json();
  assert.equal(brandJson.branding.agencyName, "Atlas Search");

  // Notification channel create + masked GET + delete
  const createCh = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/notifications`, {
    method: "POST",
    headers: { Cookie: ownerCookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      label: "#seo-alerts",
      provider: "slack",
      webhookUrl: "https://hooks.slack.com/services/T111/B222/SUPERSECRET99",
      events: "critical_only",
    }),
  }), env);
  assert.equal(createCh.status, 201);
  const chData = await createCh.json();
  assert.ok(!chData.channel.maskedUrl.includes("SUPERSECRET"));

  const listCh = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/notifications`, {
    headers: { Cookie: ownerCookie },
  }), env);
  const listChJson = await listCh.json();
  assert.equal(listChJson.channels.length, 1);
  assert.ok(!JSON.stringify(listChJson).includes("SUPERSECRET"));

  const delCh = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/notifications/${chData.channel.id}`, {
    method: "DELETE",
    headers: { Cookie: ownerCookie, Origin: origin },
  }), env);
  assert.equal(delCh.status, 200);

  // Team invites + duplicate 409 + revoke
  const invRes = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/team/invites`, {
    method: "POST",
    headers: { Cookie: ownerCookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "analyst@agency.test", role: "admin" }),
  }), env);
  assert.equal(invRes.status, 201);
  const invData = await invRes.json();

  const dupInv = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/team/invites`, {
    method: "POST",
    headers: { Cookie: ownerCookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ email: "analyst@agency.test", role: "member" }),
  }), env);
  assert.equal(dupInv.status, 409);

  const revokeInv = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/team/invites/${invData.invite.id}`, {
    method: "DELETE",
    headers: { Cookie: ownerCookie, Origin: origin },
  }), env);
  assert.equal(revokeInv.status, 200);

  // Owner updates member role; cannot demote owner
  const promote = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/team/members/usr_member`, {
    method: "PATCH",
    headers: { Cookie: ownerCookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ role: "admin" }),
  }), env);
  assert.equal(promote.status, 200);

  const demoteOwner = await handleAgencySuiteRequest(new Request(`${origin}/api/workspace/team/members/usr_owner`, {
    method: "PATCH",
    headers: { Cookie: ownerCookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ role: "member" }),
  }), env);
  assert.equal(demoteOwner.status, 409);

  // Share link embeds workspace_branding automatically
  const shareRes = await handleWorkspaceToolsRequest(new Request(`${origin}/api/workspace/shares`, {
    method: "POST",
    headers: { Cookie: ownerCookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Q4 Client Report",
      siteLabel: "sc-domain:example.com",
      dateRangeLabel: "2026-11-01 – 2026-11-28",
      expiresDays: 30,
      snapshot: {
        range: { startDate: "2026-11-01", endDate: "2026-11-28" },
        searchConsole: { clicks: 100, impressions: 2000, ctr: 0.05, averagePosition: 8.2 },
        analytics: { sessions: 120, users: 100, engagementRate: 0.6, conversions: 5 },
        queries: [],
        pages: [],
        opportunities: [],
      },
    }),
  }), env);
  assert.equal(shareRes.status, 201);
  const shareJson = await shareRes.json();
  const token = shareJson.share.shareUrl.split("/report/")[1];
  const pubRes = await handleWorkspaceToolsRequest(new Request(`${origin}/api/public/reports/${token}`), env);
  assert.equal(pubRes.status, 200);
  const pubJson = await pubRes.json();
  assert.equal(pubJson.report.branding.agencyName, "Atlas Search");
  assert.equal(pubJson.report.branding.hideOrgarankBrand, true);
});

test("billing API verifies Paddle signatures and grants plans only from mapped subscription events", async () => {
  const secret = "pdl_ntfset_test_secret_123";
  const nowSec = Math.floor(Date.now() / 1000);
  const sample = JSON.stringify({ event_id: "evt_sample", event_type: "subscription.activated" });
  const validSig = await signPaddlePayload(sample, secret, nowSec);
  assert.equal(await verifyPaddleWebhookSignature(sample, validSig, secret, nowSec), true);
  assert.equal(await verifyPaddleWebhookSignature(`${sample} `, validSig, secret, nowSec), false);
  assert.equal(await verifyPaddleWebhookSignature(sample, validSig, secret, nowSec + 5), true);
  assert.equal(await verifyPaddleWebhookSignature(sample, validSig, secret, nowSec + 6), false);

  const db = createTestDb();
  const origin = "https://orgarank.test";
  const cookie = await seedUserWithSession(db, {
    userId: "usr_bill",
    email: "bill@orgarank.test",
    name: "Billing User",
    workspaceId: "ws_bill",
    role: "owner",
    token: "tok_bill_p5",
  });

  const statusUnconf = await handleBillingRequest(new Request(`${origin}/api/billing/status`, {
    headers: { Cookie: cookie },
  }), { DB: db.DB });
  assert.equal(statusUnconf.status, 200);
  assert.equal((await statusUnconf.json()).configured, false);

  const checkoutUnconf = await handleBillingRequest(new Request(`${origin}/api/billing/checkout-session`, {
    method: "POST",
    headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ plan: "developer" }),
  }), { DB: db.DB });
  assert.equal(checkoutUnconf.status, 503);
  assert.equal((await checkoutUnconf.json()).error, "billing_not_configured");

  // Never create a payable Paddle transaction until the webhook signing secret is configured.
  const originalFetch = globalThis.fetch;
  let paddleRequests = 0;
  globalThis.fetch = async () => {
    paddleRequests += 1;
    return new Response(JSON.stringify({ data: { id: "txn_should_not_exist", checkout: { url: "https://sandbox-checkout.paddle.com/test" } } }), { status: 201, headers: { "Content-Type": "application/json" } });
  };
  try {
    const checkoutWithoutWebhook = await handleBillingRequest(new Request(`${origin}/api/billing/checkout-session`, {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ plan: "developer", billingPeriod: "monthly" }),
    }), {
      DB: db.DB,
      PADDLE_API_KEY: "pdl_test_runtime_key",
      PADDLE_API_BASE_URL: "https://sandbox-api.paddle.com",
      PADDLE_PRICE_DEVELOPER_MONTHLY: "pri_developer_monthly_test",
    });
    assert.equal(checkoutWithoutWebhook.status, 503);
    assert.equal((await checkoutWithoutWebhook.json()).error, "billing_not_configured");
    assert.equal(paddleRequests, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }

  const webhookEnv = {
    DB: db.DB,
    PADDLE_WEBHOOK_SECRET: secret,
    PADDLE_PRICE_DEVELOPER_MONTHLY: "pri_developer_monthly_test",
    PADDLE_PRICE_DEVELOPER_ANNUAL: "pri_developer_annual_test",
    PADDLE_PRICE_PRO_MONTHLY: "pri_pro_monthly_test",
    PADDLE_PRICE_PRO_ANNUAL: "pri_pro_annual_test",
  };
  const occurredAt = new Date().toISOString();
  const activatedEvent = {
    event_id: "evt_paddle_activated_001",
    event_type: "subscription.activated",
    occurred_at: occurredAt,
    data: {
      id: "sub_paddle_test_001",
      status: "active",
      customer_id: "ctm_paddle_test_001",
      custom_data: { orgarank_user_id: "usr_bill", orgarank_plan: "pro" },
      items: [{ price: { id: "pri_developer_annual_test" } }],
      current_billing_period: { ends_at: "2027-01-24T00:00:00Z" },
    },
  };
  const createdBody = JSON.stringify({ ...activatedEvent, event_id: "evt_paddle_created_000", event_type: "subscription.created", occurred_at: new Date(Date.now() - 1000).toISOString() });
  const createdSig = await signPaddlePayload(createdBody, secret);
  const created = await handleBillingRequest(new Request(`${origin}/api/billing/webhook`, {
    method: "POST",
    headers: { "Paddle-Signature": createdSig, "Content-Type": "application/json" },
    body: createdBody,
  }), webhookEnv);
  assert.equal(created.status, 200);
  assert.equal(db.sqlite.prepare("SELECT plan FROM users WHERE id = 'usr_bill'").get().plan, "developer");
  assert.equal(db.sqlite.prepare("SELECT status FROM paddle_subscriptions WHERE subscription_id = 'sub_paddle_test_001'").get().status, "active");

  const eventBody = JSON.stringify(activatedEvent);
  const sig = await signPaddlePayload(eventBody, secret);
  const wh1 = await handleBillingRequest(new Request(`${origin}/api/billing/webhook`, {
    method: "POST",
    headers: { "Paddle-Signature": sig, "Content-Type": "application/json" },
    body: eventBody,
  }), webhookEnv);
  assert.equal(wh1.status, 200);
  assert.equal(db.sqlite.prepare("SELECT plan FROM users WHERE id = 'usr_bill'").get().plan, "developer");
  assert.equal(db.sqlite.prepare("SELECT status FROM paddle_subscriptions WHERE subscription_id = 'sub_paddle_test_001'").get().status, "active");

  const wh2 = await handleBillingRequest(new Request(`${origin}/api/billing/webhook`, {
    method: "POST",
    headers: { "Paddle-Signature": sig, "Content-Type": "application/json" },
    body: eventBody,
  }), webhookEnv);
  assert.equal(wh2.status, 200);
  assert.equal((await wh2.json()).duplicate, true);

  // Existing paid subscriptions retain their plan while Paddle retries payment.
  const pastDueBody = JSON.stringify({
    event_id: "evt_paddle_past_due_002",
    event_type: "subscription.past_due",
    occurred_at: new Date(Date.now() + 1000).toISOString(),
    data: { id: "sub_paddle_test_001", status: "past_due", items: [{ price: { id: "pri_developer_annual_test" } }] },
  });
  const pastDueSig = await signPaddlePayload(pastDueBody, secret);
  const pastDue = await handleBillingRequest(new Request(`${origin}/api/billing/webhook`, {
    method: "POST",
    headers: { "Paddle-Signature": pastDueSig, "Content-Type": "application/json" },
    body: pastDueBody,
  }), webhookEnv);
  assert.equal(pastDue.status, 200);
  assert.equal(db.sqlite.prepare("SELECT plan FROM users WHERE id = 'usr_bill'").get().plan, "developer");
  assert.equal(db.sqlite.prepare("SELECT status FROM paddle_subscriptions WHERE subscription_id = 'sub_paddle_test_001'").get().status, "past_due");

  // A first-seen past_due event must not create a free paid entitlement.
  await seedUserWithSession(db, {
    userId: "usr_new_past_due",
    email: "new-past-due@orgarank.test",
    name: "New Past Due User",
    workspaceId: "ws_new_past_due",
    role: "owner",
    token: "tok_new_past_due",
  });
  const firstPastDueBody = JSON.stringify({
    event_id: "evt_paddle_first_past_due_003",
    event_type: "subscription.past_due",
    occurred_at: new Date(Date.now() + 2000).toISOString(),
    data: {
      id: "sub_paddle_first_past_due", status: "past_due",
      custom_data: { orgarank_user_id: "usr_new_past_due" },
      items: [{ price: { id: "pri_pro_monthly_test" } }],
    },
  });
  const firstPastDueSig = await signPaddlePayload(firstPastDueBody, secret);
  const firstPastDue = await handleBillingRequest(new Request(`${origin}/api/billing/webhook`, {
    method: "POST",
    headers: { "Paddle-Signature": firstPastDueSig, "Content-Type": "application/json" },
    body: firstPastDueBody,
  }), webhookEnv);
  assert.equal(firstPastDue.status, 200);
  assert.equal(db.sqlite.prepare("SELECT plan FROM users WHERE id = 'usr_new_past_due'").get().plan, "free");

  const canceledBody = JSON.stringify({
    event_id: "evt_paddle_canceled_002",
    event_type: "subscription.canceled",
    occurred_at: new Date(Date.now() + 1000).toISOString(),
    data: { id: "sub_paddle_test_001", status: "canceled", items: [{ price: { id: "pri_developer_annual_test" } }] },
  });
  const canceledSig = await signPaddlePayload(canceledBody, secret);
  const canceled = await handleBillingRequest(new Request(`${origin}/api/billing/webhook`, {
    method: "POST",
    headers: { "Paddle-Signature": canceledSig, "Content-Type": "application/json" },
    body: canceledBody,
  }), webhookEnv);
  assert.equal(canceled.status, 200);
  assert.equal(db.sqlite.prepare("SELECT plan FROM users WHERE id = 'usr_bill'").get().plan, "free");
});


test("Worker Paddle webhook route rejects invalid signatures before writes and accepts a signed event once", async () => {
  const secret = "pdl_ntfset_isolated_worker_test_secret";
  const db = createTestDb();
  const webhookEnv = {
    DB: db.DB,
    PADDLE_WEBHOOK_SECRET: secret,
    PADDLE_PRICE_DEVELOPER_MONTHLY: "pri_developer_monthly_test",
    PADDLE_PRICE_DEVELOPER_ANNUAL: "pri_developer_annual_test",
    PADDLE_PRICE_PRO_MONTHLY: "pri_pro_monthly_test",
    PADDLE_PRICE_PRO_ANNUAL: "pri_pro_annual_test",
  };

  await seedUserWithSession(db, {
    userId: "usr_worker_webhook",
    email: "worker-webhook@orgarank.test",
    name: "Webhook Test User",
    workspaceId: "ws_worker_webhook",
    role: "owner",
    token: "tok_worker_webhook_test",
  });

  const eventBody = JSON.stringify({
    event_id: "evt_worker_webhook_signed_001",
    event_type: "subscription.activated",
    occurred_at: new Date().toISOString(),
    data: {
      id: "sub_worker_webhook_signed_001",
      status: "active",
      customer_id: "ctm_worker_webhook_test",
      custom_data: { orgarank_user_id: "usr_worker_webhook" },
      items: [{ price: { id: "pri_developer_monthly_test" } }],
    },
  });
  const timestamp = Math.floor(Date.now() / 1000);
  const validSignature = await signPaddlePayload(eventBody, secret, timestamp);
  const staleSignature = await signPaddlePayload(eventBody, secret, timestamp - 6);
  const tamperedBody = eventBody + " ";

  const sendWebhook = (body, signature) => worker.fetch(new Request("https://orgarank.test/api/billing/webhook", {
    method: "POST",
    headers: signature ? { "Paddle-Signature": signature, "Content-Type": "application/json" } : { "Content-Type": "application/json" },
    body,
  }), webhookEnv);

  const missingSignature = await sendWebhook(eventBody, "");
  assert.equal(missingSignature.status, 400);
  assert.deepEqual(await missingSignature.json(), { error: "invalid_signature" });
  assert.equal(missingSignature.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(missingSignature.headers.get("Strict-Transport-Security"), "max-age=31536000; includeSubDomains; preload");

  const tamperedPayload = await sendWebhook(tamperedBody, validSignature);
  assert.equal(tamperedPayload.status, 400);
  assert.deepEqual(await tamperedPayload.json(), { error: "invalid_signature" });

  const stalePayload = await sendWebhook(eventBody, staleSignature);
  assert.equal(stalePayload.status, 400);
  assert.deepEqual(await stalePayload.json(), { error: "invalid_signature" });

  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS count FROM billing_events").get().count, 0);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS count FROM paddle_subscriptions").get().count, 0);
  assert.equal(db.sqlite.prepare("SELECT plan FROM users WHERE id = 'usr_worker_webhook'").get().plan, "free");

  const accepted = await sendWebhook(eventBody, validSignature);
  assert.equal(accepted.status, 200);
  assert.deepEqual(await accepted.json(), { received: true });
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS count FROM billing_events").get().count, 1);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS count FROM paddle_subscriptions").get().count, 1);
  assert.equal(db.sqlite.prepare("SELECT plan FROM users WHERE id = 'usr_worker_webhook'").get().plan, "developer");
  assert.equal(db.sqlite.prepare("SELECT status FROM paddle_subscriptions WHERE subscription_id = 'sub_worker_webhook_signed_001'").get().status, "active");

  const duplicate = await sendWebhook(eventBody, validSignature);
  assert.equal(duplicate.status, 200);
  assert.deepEqual(await duplicate.json(), { received: true, duplicate: true });
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS count FROM billing_events").get().count, 1);
  assert.equal(db.sqlite.prepare("SELECT COUNT(*) AS count FROM paddle_subscriptions").get().count, 1);
});

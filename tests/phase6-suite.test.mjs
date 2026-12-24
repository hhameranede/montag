import test from "node:test";
import assert from "node:assert/strict";
import {
  auditSnippetOpportunities,
  buildCalendarHeatmapSeries,
  buildExcelWorkbookXml,
  buildFunnelMetrics,
  buildQuickWinMatrix,
  buildRootCauseBreakdown,
  computeRankDelta,
  parseGscCsvImport,
  resolveCannibalization,
} from "../src/lib/phase6-analytics.js";
import { verifyPaddleWebhookSignature, handlePaddleBillingRequest } from "../server/paddle-billing.js";
import { validateSafePublicHttpsUrl, handlePhase6LabRequest } from "../server/phase6-lab.js";

test("computeRankDelta calculates rank improvements and drops accurately", () => {
  assert.deepEqual(computeRankDelta(4.2, 7.5), { delta: 3.3, direction: "up", label: "+3.3" });
  assert.deepEqual(computeRankDelta(9.0, 6.5), { delta: -2.5, direction: "down", label: "-2.5" });
  assert.equal(computeRankDelta(5.0, 5.1).direction, "flat");
});

test("buildQuickWinMatrix classifies quick wins, defend, and big bets", () => {
  const res = buildQuickWinMatrix([
    { query: "seo audit tool", clicks: 15, impressions: 1200, position: 7.4 },
    { query: "orgarank brand", clicks: 300, impressions: 900, position: 1.5 },
    { query: "enterprise analytics platform", clicks: 2, impressions: 2500, position: 26.0 },
  ]);
  assert.equal(res.counts.quick_win, 1);
  assert.equal(res.counts.defend, 1);
  assert.equal(res.counts.big_bet, 1);
});

test("buildRootCauseBreakdown aggregates directories, countries, and devices", () => {
  const breakdown = buildRootCauseBreakdown({
    searchConsole: {
      pages: [
        { key: "https://orgarank.tech/blog/post-1", clicks: 40, impressions: 500 },
        { key: "https://orgarank.tech/blog/post-2", clicks: 35, impressions: 450 },
        { key: "https://orgarank.tech/pricing", clicks: 20, impressions: 200 },
      ],
      countries: [{ key: "usa", clicks: 70, impressions: 900 }],
      devices: [{ key: "mobile", clicks: 55, impressions: 700 }],
    },
  });
  assert.equal(breakdown.directories[0].label, "/blog/");
  assert.equal(breakdown.directories[0].clicks, 75);
  assert.equal(breakdown.countries[0].label, "USA");
  assert.equal(breakdown.devices[0].label, "MOBILE");
});

test("auditSnippetOpportunities flags low CTR top-10 queries", () => {
  const items = auditSnippetOpportunities([
    { query: "best seo tracker", clicks: 10, impressions: 2000, position: 2.4 },
  ]);
  assert.equal(items.length, 1);
  assert.equal(items[0].severity, "high");
  assert.ok(items[0].lostClicks > 100);
});

test("resolveCannibalization selects the strongest winning URL", () => {
  const resolved = resolveCannibalization([
    {
      query: "organic ctr guide",
      pages: [
        { page: "https://orgarank.tech/old", clicks: 4, impressions: 200, position: 11.2 },
        { page: "https://orgarank.tech/guide", clicks: 48, impressions: 900, position: 3.1 },
      ],
    },
  ]);
  assert.equal(resolved[0].winnerUrl, "https://orgarank.tech/guide");
  assert.equal(resolved[0].competingCount, 2);
});

test("parseGscCsvImport parses quoted GSC rows and validates headers", () => {
  const csv = [
    "Top queries,Clicks,Impressions,CTR,Position",
    '"seo, search console",120,4000,3.0%,6.2',
    "keyword tracker,45,1500,3.0%,9.8",
  ].join("\n");
  const parsed = parseGscCsvImport(csv);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.kind, "queries");
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].key, "seo, search console");
  assert.equal(parsed.summary.totalClicks, 165);

  const bad = parseGscCsvImport("Foo,Bar\n1,2");
  assert.equal(bad.ok, false);
});

test("buildExcelWorkbookXml escapes XML and neutralizes formula injection", () => {
  const xml = buildExcelWorkbookXml([
    {
      name: "Queries/Test*",
      rows: [
        ["Query", "Clicks"],
        ["=CMD|' /C calc'!A0 & <test>", 42],
      ],
    },
  ]);
  assert.ok(xml.includes('ss:Name="Queries Test"'));
  assert.ok(xml.includes("&apos;=CMD|"));
  assert.ok(xml.includes("&amp; &lt;test&gt;"));
});

test("buildCalendarHeatmapSeries and buildFunnelMetrics return structured series", () => {
  const heat = buildCalendarHeatmapSeries([
    { date: "2026-12-01", clicks: 0, impressions: 100 },
    { date: "2026-12-02", clicks: 100, impressions: 1000 },
  ]);
  assert.equal(heat[0].level, 0);
  assert.equal(heat[1].level, 4);

  const funnel = buildFunnelMetrics({
    searchConsole: { current: { impressions: 10000, clicks: 500 } },
    analytics: { current: { sessions: 460, engagedSessions: 300, conversions: 15 } },
  });
  assert.equal(funnel.length, 4);
  assert.equal(funnel[1].rate, 5);
});

test("verifyPaddleWebhookSignature verifies valid HMAC-SHA256 and rejects tampered/stale payloads", async () => {
  const secret = "pdl_ntfset_test_secret_12345";
  const body = JSON.stringify({ event_id: "evt_1", event_type: "transaction.completed" });
  const ts = 1760000000;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(`${ts}:${body}`));
  const h1 = Array.from(new Uint8Array(sigBuf), (b) => b.toString(16).padStart(2, "0")).join("");

  assert.equal(await verifyPaddleWebhookSignature(body, `ts=${ts};h1=${h1}`, secret, ts + 30), true);
  assert.equal(await verifyPaddleWebhookSignature(body, `ts=${ts};h1=deadbeef;h1=${h1}`, secret, ts + 30), true);
  assert.equal(await verifyPaddleWebhookSignature(body + "x", `ts=${ts};h1=${h1}`, secret, ts + 30), false);
  assert.equal(await verifyPaddleWebhookSignature(body, `ts=${ts};h1=${h1}`, secret, ts + 999), false);
});

test("validateSafePublicHttpsUrl blocks private/internal addresses and allows public HTTPS", () => {
  assert.equal(validateSafePublicHttpsUrl("https://orgarank.tech/guides").ok, true);
  assert.equal(validateSafePublicHttpsUrl("http://orgarank.tech").ok, false);
  assert.equal(validateSafePublicHttpsUrl("https://127.0.0.1/admin").ok, false);
  assert.equal(validateSafePublicHttpsUrl("https://localhost:3000").ok, false);
  assert.equal(validateSafePublicHttpsUrl("https://169.254.169.254/latest/meta-data").ok, false);
  assert.equal(validateSafePublicHttpsUrl("https://10.0.0.5/secret").ok, false);
  assert.equal(validateSafePublicHttpsUrl("https://user:pass@orgarank.tech").ok, false);
  assert.equal(validateSafePublicHttpsUrl("https://orgarank.tech:8443").ok, false);
});

test("Phase 6 lab and Paddle routes enforce 401 when unauthenticated", async () => {
  const fakeEnv = { DB: {} };
  const auditRes = await handlePhase6LabRequest(new Request("https://orgarank.tech/api/workspace/audit-log"), fakeEnv);
  assert.equal(auditRes.status, 401);

  const tasksRes = await handlePhase6LabRequest(new Request("https://orgarank.tech/api/workspace/tasks"), fakeEnv);
  assert.equal(tasksRes.status, 401);

  const cwvRes = await handlePhase6LabRequest(
    new Request("https://orgarank.tech/api/workspace/cwv", {
      method: "POST",
      headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
      body: JSON.stringify({ url: "https://orgarank.tech" }),
    }),
    fakeEnv,
  );
  assert.equal(cwvRes.status, 401);

  const paddleRes = await handlePaddleBillingRequest(new Request("https://orgarank.tech/api/billing/paddle/status"), fakeEnv);
  assert.equal(paddleRes.status, 401);
});

test("buildDigestEmailHtml escapes HTML injection and email route enforces auth", async () => {
  const { buildDigestEmailHtml, handleEmailDigestRequest } = await import("../server/email-digest.js");
  const html = buildDigestEmailHtml({
    label: "<script>alert(1)</script>",
    siteLabel: "orgarank.tech",
    summaryText: "Safe <b>check</b>",
  });
  assert.ok(!html.includes("<script>"));
  assert.ok(html.includes("&lt;script&gt;"));

  const statusRes = await handleEmailDigestRequest(
    new Request("https://orgarank.tech/api/workspace/email/status"),
    { DB: {} },
  );
  assert.equal(statusRes.status, 401);
});


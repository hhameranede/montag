import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  computeOrganicHealthScore,
  DEFAULT_ALERT_RULES,
  detectDailyAnomalies,
  normalizeAlertRules,
} from "../src/lib/anomaly-health.js";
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

async function seedSession(db) {
  const now = new Date().toISOString();
  const token = "test_session_token_phase3";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");

  db.sqlite.prepare("INSERT INTO users (id, google_sub, email, email_verified, display_name, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)")
    .run("usr_p3", "sub_p3", "phase3@orgarank.test", "Owner", now, now);
  db.sqlite.prepare("INSERT INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
    .run("ws_p3", "Phase3 Workspace", "phase3-workspace", now);
  db.sqlite.prepare("INSERT INTO workspace_memberships (id, workspace_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)")
    .run("wm_p3", "ws_p3", "usr_p3", now);
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
    .run(tokenHash, "usr_p3", now, Date.now() + 3_600_000, now);

  return `__Host-orgarank_session=${token}`;
}

test("normalizeAlertRules applies safe defaults and clamps bounds", () => {
  assert.deepEqual(normalizeAlertRules(null), DEFAULT_ALERT_RULES);
  const clamped = normalizeAlertRules({
    clicksDropPercent: 2,
    impressionsDropPercent: 120,
    sessionsDropPercent: 40,
    minBaselineClicks: -5,
    minBaselineImpressions: 9999999,
  });
  assert.deepEqual(clamped, {
    clicksDropPercent: 10,
    impressionsDropPercent: 90,
    sessionsDropPercent: 40,
    minBaselineClicks: 1,
    minBaselineImpressions: 500000,
  });
});

test("detectDailyAnomalies surfaces critical drops, warnings, and surges accurately", () => {
  const gscDaily = [
    { date: "2026-11-01", clicks: 100, impressions: 2000 },
    { date: "2026-11-02", clicks: 102, impressions: 2050 },
    { date: "2026-11-03", clicks: 98, impressions: 1980 },
    { date: "2026-11-04", clicks: 101, impressions: 2010 },
    { date: "2026-11-05", clicks: 40, impressions: 1990 },   // -60% critical drop
    { date: "2026-11-06", clicks: 100, impressions: 2020 },
    { date: "2026-11-07", clicks: 170, impressions: 2100 },  // +70% positive surge
  ];
  const ga4Daily = [
    { date: "2026-11-01", sessions: 120 },
    { date: "2026-11-02", sessions: 118 },
    { date: "2026-11-03", sessions: 122 },
    { date: "2026-11-04", sessions: 120 },
    { date: "2026-11-05", sessions: 75 }, // -37.5% warning drop
    { date: "2026-11-06", sessions: 121 },
    { date: "2026-11-07", sessions: 124 },
  ];

  const result = detectDailyAnomalies({ searchConsoleDaily: gscDaily, analyticsDaily: ga4Daily });
  assert.equal(result.summary.criticalCount, 1);
  assert.equal(result.summary.warningCount, 1);
  assert.equal(result.summary.positiveCount, 1);
  assert.ok(result.anomalies.some((item) => item.metric === "clicks" && item.severity === "critical" && item.date === "2026-11-05"));
  assert.ok(result.anomalies.some((item) => item.metric === "sessions" && item.severity === "warning" && item.date === "2026-11-05"));
  assert.ok(result.anomalies.some((item) => item.metric === "clicks" && item.severity === "positive" && item.date === "2026-11-07"));

  const empty = detectDailyAnomalies({ searchConsoleDaily: [{ date: "2026-11-01", clicks: 5, impressions: 20 }] });
  assert.equal(empty.anomalies.length, 0);
  assert.equal(empty.summary.evaluatedDays, 0);
});

test("computeOrganicHealthScore scores strong vs at-risk reports transparently", () => {
  const strong = computeOrganicHealthScore({
    searchConsole: { clicks: 500, impressions: 10000, ctr: 0.05 },
    analytics: { engagementRate: 0.72, conversions: 24 },
    opportunities: [{ priority: "medium" }],
    pageAttribution: { summary: { matchedPages: 12, totalConversions: 24 } },
    contentDecayCount: 0,
    queryDecayCount: 0,
    cannibalizationCount: 0,
    anomalySummary: { criticalCount: 0, warningCount: 0 },
    nonBrandedClickShare: 0.85,
  });
  assert.ok(strong.score >= 82);
  assert.equal(strong.grade, "Strong");
  assert.equal(strong.factors.length, 5);

  const weak = computeOrganicHealthScore({
    searchConsole: { clicks: 5, impressions: 5000, ctr: 0.001 },
    analytics: { engagementRate: 0.12, conversions: 0 },
    opportunities: [{ priority: "high" }, { priority: "high" }, { priority: "high" }, { priority: "high" }, { priority: "high" }, { priority: "high" }],
    pageAttribution: { summary: { matchedPages: 0, totalConversions: 0 } },
    contentDecayCount: 4,
    queryDecayCount: 3,
    cannibalizationCount: 3,
    anomalySummary: { criticalCount: 3, warningCount: 2 },
    nonBrandedClickShare: 0.1,
  });
  assert.ok(weak.score < 45);
  assert.equal(weak.grade, "At risk");
});

test("alert rules and report snapshots API enforce auth, origin checks, and persist CRUD", async () => {
  const db = createTestDb();
  const env = { DB: db.DB };

  const unauthRules = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/alert-rules"),
    env,
  );
  assert.equal(unauthRules.status, 401);

  const unauthSnaps = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/snapshots"),
    env,
  );
  assert.equal(unauthSnaps.status, 401);

  const cookie = await seedSession(db);

  // Bad origin rejected
  const badOrigin = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/alert-rules", {
      method: "PUT",
      headers: { Cookie: cookie, Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ rules: { clicksDropPercent: 35 } }),
    }),
    env,
  );
  assert.equal(badOrigin.status, 403);

  // Default rules returned
  const initialRulesRes = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/alert-rules", { headers: { Cookie: cookie } }),
    env,
  );
  assert.equal(initialRulesRes.status, 200);
  assert.deepEqual((await initialRulesRes.json()).rules, DEFAULT_ALERT_RULES);

  // Update & clamp rules
  const putRulesRes = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/alert-rules", {
      method: "PUT",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({ rules: { clicksDropPercent: 18, impressionsDropPercent: 99, sessionsDropPercent: 35, minBaselineClicks: 20, minBaselineImpressions: 250 } }),
    }),
    env,
  );
  assert.equal(putRulesRes.status, 200);
  const savedRules = (await putRulesRes.json()).rules;
  assert.equal(savedRules.clicksDropPercent, 18);
  assert.equal(savedRules.impressionsDropPercent, 90);
  assert.equal(savedRules.minBaselineClicks, 20);

  // Invalid snapshot rejected
  const invalidSnap = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/snapshots", {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({ siteLabel: "", rangeStart: "2026-11-01", rangeEnd: "2026-11-28" }),
    }),
    env,
  );
  assert.equal(invalidSnap.status, 400);

  // Create, list, delete snapshot
  const createSnap = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/snapshots", {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({
        siteLabel: "sc-domain:example.com",
        rangeStart: "2026-11-01",
        rangeEnd: "2026-11-28",
        clicks: 420,
        impressions: 12000,
        ctr: 0.035,
        avgPosition: 8.6,
        sessions: 390,
        conversions: 17,
        opportunityCount: 4,
        anomalyCount: 1,
        healthScore: 78,
      }),
    }),
    env,
  );
  assert.equal(createSnap.status, 201);
  const { snapshot } = await createSnap.json();
  assert.equal(snapshot.healthScore, 78);

  const listSnaps = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/snapshots", { headers: { Cookie: cookie } }),
    env,
  );
  assert.equal(listSnaps.status, 200);
  assert.equal((await listSnaps.json()).snapshots.length, 1);

  const deleteSnap = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/workspace/snapshots/${snapshot.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie, Origin: "https://orgarank.test" },
    }),
    env,
  );
  assert.equal(deleteSnap.status, 200);

  const deleteMissing = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/workspace/snapshots/${snapshot.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie, Origin: "https://orgarank.test" },
    }),
    env,
  );
  assert.equal(deleteMissing.status, 404);
});

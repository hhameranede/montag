import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  buildPrioritizedActionPlan,
  evaluateWatchlistTarget,
} from "../src/lib/action-plan.js";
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
  const token = "test_session_token_phase4";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");

  db.sqlite.prepare("INSERT INTO users (id, google_sub, email, email_verified, display_name, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)")
    .run("usr_p4", "sub_p4", "phase4@orgarank.test", "Owner", now, now);
  db.sqlite.prepare("INSERT INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
    .run("ws_p4", "Phase4 Workspace", "phase4-workspace", now);
  db.sqlite.prepare("INSERT INTO workspace_memberships (id, workspace_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)")
    .run("wm_p4", "ws_p4", "usr_p4", now);
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
    .run(tokenHash, "usr_p4", now, Date.now() + 3_600_000, now);

  return `__Host-orgarank_session=${token}`;
}

test("evaluateWatchlistTarget matches queries and normalized page paths with goal statuses", () => {
  const queries = [
    { name: "SEO Checklist", clicks: 80, impressions: 1200, ctr: 0.066, position: 4.2 },
    { name: "organic growth tool", clicks: 12, impressions: 900, ctr: 0.013, position: 11.4 },
  ];
  const pages = [
    { name: "https://example.com/guides/seo/", clicks: 140, impressions: 3200, ctr: 0.044, position: 6.5 },
  ];

  const met = evaluateWatchlistTarget({ kind: "query", target: "seo checklist", targetPosition: 5 }, { queries, pages });
  assert.equal(met.matched, true);
  assert.equal(met.status, "goal_met");

  const close = evaluateWatchlistTarget({ kind: "page", target: "/guides/seo", targetPosition: 4 }, { queries, pages });
  assert.equal(close.matched, true);
  assert.equal(close.status, "close");
  assert.equal(close.positionGap, 2.5);

  const push = evaluateWatchlistTarget({ kind: "query", target: "organic growth tool", targetPosition: 5 }, { queries, pages });
  assert.equal(push.status, "needs_push");

  const missing = evaluateWatchlistTarget({ kind: "query", target: "unranked keyword", targetPosition: 3 }, { queries, pages });
  assert.equal(missing.status, "missing");

  const noReport = evaluateWatchlistTarget({ kind: "query", target: "seo checklist", targetPosition: 5 }, {});
  assert.equal(noReport.status, "no_report");
});

test("buildPrioritizedActionPlan ranks and deduplicates signals across all modules", () => {
  const plan = buildPrioritizedActionPlan({
    anomalies: [
      { id: "a1", date: "2026-11-12", metricLabel: "Organic clicks", direction: "drop", severity: "critical", summary: "Dropped 55%", nextStep: "Check audit" },
      { id: "a2", date: "2026-11-13", metricLabel: "Organic clicks", direction: "spike", severity: "positive", summary: "Spiked 60%", nextStep: "Amplify" },
    ],
    contentDecay: [
      { id: "d1", url: "https://example.com/blog/seo", signal: "stronger", previous: { clicks: 100, impressions: 2000 }, current: { clicks: 40, impressions: 900 }, reason: "Lost 55% impr" },
    ],
    pageAttribution: {
      rows: [
        { path: "/pricing", url: "https://example.com/pricing", sessions: 220, conversions: 1, signal: "high_traffic_low_conv" },
      ],
    },
    cannibalization: [
      { id: "c1", query: "seo audit", signal: "stronger", pageCount: 3, reason: "3 pages overlap" },
    ],
    opportunities: [
      { id: "o1", type: "ctr_review", priority: "high", target: "seo dashboard", evidence: { clicks: 10, impressions: 3000, ctr: 0.003, position: 4.5, propertyCtr: 0.04 }, reason: "Low CTR", nextStep: "Update title" },
      { id: "o1-dup", type: "ctr_review", priority: "high", target: "seo dashboard", evidence: { clicks: 10, impressions: 3000, ctr: 0.003, position: 4.5, propertyCtr: 0.04 }, reason: "Dup", nextStep: "Update title" },
    ],
    propertyCtr: 0.04,
  });

  // Positive spike should not create a drop action; duplicate opportunity should be deduplicated
  assert.equal(plan.length, 5);
  assert.equal(plan[0].source, "anomaly");
  assert.ok(plan[0].score >= plan[1].score);
  assert.ok(plan.some((item) => item.source === "attribution" && item.target === "https://example.com/pricing"));
  assert.ok(plan.some((item) => item.source === "decay"));
  assert.ok(plan.some((item) => item.source === "cannibalization"));
  assert.ok(plan.some((item) => item.source === "opportunity" && item.estimatedExtraClicks > 0));
});

test("watchlist API enforces auth, origin checks, uniqueness, and full CRUD", async () => {
  const db = createTestDb();
  const env = { DB: db.DB };

  const unauth = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/watchlist"),
    env,
  );
  assert.equal(unauth.status, 401);

  const cookie = await seedSession(db);

  const badOrigin = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/watchlist", {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "query", target: "seo audit" }),
    }),
    env,
  );
  assert.equal(badOrigin.status, 403);

  const invalid = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/watchlist", {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "query", target: "   " }),
    }),
    env,
  );
  assert.equal(invalid.status, 400);

  const createRes = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/watchlist", {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "query", target: "Technical SEO Checklist", targetPosition: 3, note: "Core Q4 goal" }),
    }),
    env,
  );
  assert.equal(createRes.status, 201);
  const { item } = await createRes.json();
  assert.equal(item.targetPosition, 3);

  // Case-insensitive duplicate rejected with 409
  const dupRes = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/watchlist", {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "query", target: "technical seo checklist" }),
    }),
    env,
  );
  assert.equal(dupRes.status, 409);

  // List
  const listRes = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/watchlist", { headers: { Cookie: cookie } }),
    env,
  );
  assert.equal(listRes.status, 200);
  assert.equal((await listRes.json()).items.length, 1);

  // Update
  const patchRes = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/workspace/watchlist/${item.id}`, {
      method: "PATCH",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({ targetPosition: 1.5, note: "Push to top 2" }),
    }),
    env,
  );
  assert.equal(patchRes.status, 200);
  const patched = (await patchRes.json()).item;
  assert.equal(patched.targetPosition, 1.5);
  assert.equal(patched.note, "Push to top 2");

  // Delete
  const delRes = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/workspace/watchlist/${item.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie, Origin: "https://orgarank.test" },
    }),
    env,
  );
  assert.equal(delRes.status, 200);

  const delMissing = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/workspace/watchlist/${item.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie, Origin: "https://orgarank.test" },
    }),
    env,
  );
  assert.equal(delMissing.status, 404);
});

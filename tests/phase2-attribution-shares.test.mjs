import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  joinGscWithGa4LandingPages,
  normalizeLandingPath,
} from "../src/lib/page-attribution.js";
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
  const token = "test_session_token_phase2";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");

  db.sqlite.prepare("INSERT INTO users (id, google_sub, email, email_verified, display_name, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)")
    .run("usr_p2", "sub_p2", "phase2@orgarank.test", "Owner", now, now);
  db.sqlite.prepare("INSERT INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
    .run("ws_p2", "Phase2 Workspace", "phase2-workspace", now);
  db.sqlite.prepare("INSERT INTO workspace_memberships (id, workspace_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)")
    .run("wm_p2", "ws_p2", "usr_p2", now);
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
    .run(tokenHash, "usr_p2", now, Date.now() + 3_600_000, now);

  return `__Host-orgarank_session=${token}`;
}

test("normalizeLandingPath standardizes URLs, query strings, hashes, and slashes", () => {
  assert.equal(normalizeLandingPath("https://Example.com/Guides/SEO/?ref=nav#top"), "/guides/seo");
  assert.equal(normalizeLandingPath("/Guides//SEO/"), "/guides/seo");
  assert.equal(normalizeLandingPath("pricing?plan=pro"), "/pricing");
  assert.equal(normalizeLandingPath("https://example.com/"), "/");
  assert.equal(normalizeLandingPath(""), "");
});

test("joinGscWithGa4LandingPages joins metrics and labels explainable signals", () => {
  const result = joinGscWithGa4LandingPages({
    gscPages: [
      { name: "https://example.com/pricing/", clicks: 120, impressions: 1200, ctr: 0.1, position: 3.1 },
      { name: "https://example.com/blog/seo-guide", clicks: 200, impressions: 5000, ctr: 0.04, position: 6.4 },
      { name: "https://example.com/docs/intro", clicks: 60, impressions: 1500, ctr: 0.04, position: 5.2 },
      { name: "https://example.com/about", clicks: 15, impressions: 300, ctr: 0.05, position: 8.0 },
    ],
    ga4LandingPages: [
      { path: "/pricing", sessions: 100, users: 90, engagementRate: 0.72, conversions: 18 },
      { path: "/blog/seo-guide?utm_source=test", sessions: 200, users: 180, engagementRate: 0.61, conversions: 1 },
      { path: "/docs/intro", sessions: 80, users: 75, engagementRate: 0.28, conversions: 3 },
    ],
  });

  const byPath = new Map(result.rows.map((row) => [row.path, row]));
  assert.equal(result.summary.matchedPages, 3);
  assert.equal(result.summary.gscOnlyPages, 1);
  assert.equal(result.summary.totalSessions, 380);
  assert.equal(result.summary.totalConversions, 22);
  assert.equal(byPath.get("/pricing").signal, "high_converting");
  assert.equal(byPath.get("/blog/seo-guide").signal, "high_traffic_low_conv");
  assert.equal(byPath.get("/docs/intro").signal, "low_engagement");
  assert.equal(byPath.get("/about").signal, "gsc_only");
  assert.equal(byPath.get("/about").sessions, null);
});

test("shared reports API enforces auth, hashes tokens, serves public noindex snapshots, and revokes cleanly", async () => {
  const db = createTestDb();
  const env = { DB: db.DB };

  const unauth = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/shares"),
    env,
  );
  assert.equal(unauth.status, 401);

  const cookie = await seedSession(db);

  const badOrigin = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/shares", {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Client Report", siteLabel: "https://example.com" }),
    }),
    env,
  );
  assert.equal(badOrigin.status, 403);

  const createRes = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/shares", {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "November SEO Summary",
        siteLabel: "sc-domain:example.com",
        dateRangeLabel: "2026-11-01 – 2026-11-28",
        expiresDays: 30,
        snapshot: {
          range: { startDate: "2026-11-01", endDate: "2026-11-28" },
          searchConsole: { clicks: 450, impressions: 12000, ctr: 0.0375, averagePosition: 9.2 },
          analytics: { sessions: 410, users: 350, engagementRate: 0.64, conversions: 19 },
          queries: [{ name: "orgarank", clicks: 120, impressions: 500, ctr: 0.24, position: 1.4 }],
          pages: [{ url: "https://example.com/pricing", clicks: 80, impressions: 900, ctr: 0.088, position: 3.1, sessions: 75, engagementRate: 0.72, conversions: 12, conversionRate: 0.16, signal: "high_converting" }],
          opportunities: [{ priority: "high", type: "ctr_review", target: "seo dashboard", impressions: 2000, clicks: 20, ctr: 0.01, position: 5.2, estimatedExtraClicks: 42, nextStep: "Refresh title tag" }],
        },
      }),
    }),
    env,
  );
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.match(created.share.shareUrl, /^https:\/\/orgarank\.test\/report\/[a-f0-9]{48}$/);
  const rawToken = created.share.shareUrl.split("/").pop();

  // Raw token must NOT be stored in SQLite (only SHA-256 token_hash)
  const storedRow = db.sqlite.prepare("SELECT token_hash FROM shared_reports WHERE id = ?").get(created.share.id);
  assert.notEqual(storedRow.token_hash, rawToken);
  assert.match(storedRow.token_hash, /^[a-f0-9]{64}$/);

  // Listing active shares must NOT leak raw token or shareUrl
  const listRes = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/shares", { headers: { Cookie: cookie } }),
    env,
  );
  assert.equal(listRes.status, 200);
  const listed = await listRes.json();
  assert.equal(listed.shares.length, 1);
  assert.equal(listed.shares[0].shareUrl, undefined);
  assert.equal(listed.shares[0].token_hash, undefined);

  // Public read-only fetch succeeds without session cookie and sets noindex + no-store
  const pubRes = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/public/reports/${rawToken}`),
    env,
  );
  assert.equal(pubRes.status, 200);
  assert.equal(pubRes.headers.get("X-Robots-Tag"), "noindex, nofollow");
  assert.equal(pubRes.headers.get("Cache-Control"), "no-store");
  const pubData = await pubRes.json();
  assert.equal(pubData.report.title, "November SEO Summary");
  assert.equal(pubData.report.snapshot.searchConsole.clicks, 450);
  assert.equal(pubData.report.snapshot.pages[0].signal, "high_converting");

  // Unknown valid-format token returns 404
  const missingRes = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/public/reports/${"0".repeat(48)}`),
    env,
  );
  assert.equal(missingRes.status, 404);

  // Revoke link immediately blocks further public access
  const revokeRes = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/workspace/shares/${created.share.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie, Origin: "https://orgarank.test" },
    }),
    env,
  );
  assert.equal(revokeRes.status, 200);

  const afterRevoke = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/public/reports/${rawToken}`),
    env,
  );
  assert.equal(afterRevoke.status, 404);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  estimateOpportunityImpact,
  evaluateAnnotationImpact,
  isBrandedQuery,
  parseBrandTerms,
  segmentQueriesByBrand,
} from "../src/lib/seo-intelligence.js";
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
  const token = "test_session_token_abc123";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");

  db.sqlite.prepare("INSERT INTO users (id, google_sub, email, email_verified, display_name, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)")
    .run("usr_1", "sub_1", "owner@orgarank.test", "Owner", now, now);
  db.sqlite.prepare("INSERT INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
    .run("ws_1", "Main Workspace", "main-workspace", now);
  db.sqlite.prepare("INSERT INTO workspace_memberships (id, workspace_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)")
    .run("wm_1", "ws_1", "usr_1", now);
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
    .run(tokenHash, "usr_1", now, Date.now() + 3_600_000, now);

  return `__Host-orgarank_session=${token}`;
}

test("parseBrandTerms normalizes, deduplicates and bounds brand terms", () => {
  const terms = parseBrandTerms("OrgaRank, orga rank; orgarank\na, OR,  orgarank  ");
  assert.deepEqual(terms, ["orgarank", "orga rank", "or"]);
});

test("isBrandedQuery matches safely without regex injection", () => {
  const terms = ["orgarank", "my(brand)+", "ai"];
  assert.equal(isBrandedQuery("OrgaRank seo dashboard", terms), true);
  assert.equal(isBrandedQuery("my(brand)+ login", terms), true);
  assert.equal(isBrandedQuery("best ai tools", terms), true);
  assert.equal(isBrandedQuery("email marketing tips", terms), false);
  assert.equal(isBrandedQuery("organic search checklist", terms), false);
});

test("segmentQueriesByBrand splits queries and computes accurate shares", () => {
  const result = segmentQueriesByBrand([
    { name: "orgarank login", clicks: 80, impressions: 200, ctr: 0.4, position: 1.1 },
    { name: "seo audit checklist", clicks: 120, impressions: 4000, ctr: 0.03, position: 8.2 },
  ], ["orgarank"]);

  assert.equal(result.branded.length, 1);
  assert.equal(result.nonBranded.length, 1);
  assert.equal(result.summary.brandedClicks, 80);
  assert.equal(result.summary.nonBrandedClicks, 120);
  assert.equal(result.summary.brandedClickShare, 0.4);
  assert.equal(result.summary.nonBrandedClickShare, 0.6);
});

test("estimateOpportunityImpact returns conservative capped click lift", () => {
  const ctrOpp = estimateOpportunityImpact({
    type: "ctr_review",
    evidence: { clicks: 20, impressions: 2000, ctr: 0.01, position: 5, propertyCtr: 0.04 },
  });
  // raw gap = 2000 * (0.04 - 0.01) = 60; conservative 80% factor = 48
  assert.equal(ctrOpp.estimatedExtraClicks, 48);
  assert.equal(ctrOpp.isEstimate, true);

  const zeroLift = estimateOpportunityImpact({
    type: "ctr_review",
    evidence: { clicks: 120, impressions: 2000, ctr: 0.06, position: 3, propertyCtr: 0.04 },
  });
  assert.equal(zeroLift.estimatedExtraClicks, 0);
});

test("evaluateAnnotationImpact computes equal-length Before/After windows", () => {
  const daily = [
    { date: "2026-11-01", clicks: 10, impressions: 500 },
    { date: "2026-11-02", clicks: 12, impressions: 500 },
    { date: "2026-11-03", clicks: 8, impressions: 500 },
    { date: "2026-11-04", clicks: 10, impressions: 500 },
    { date: "2026-11-05", clicks: 18, impressions: 600 },
    { date: "2026-11-06", clicks: 20, impressions: 600 },
    { date: "2026-11-07", clicks: 22, impressions: 600 },
    { date: "2026-11-08", clicks: 20, impressions: 600 },
  ];
  const impact = evaluateAnnotationImpact({ changeDate: "2026-11-05", daily });
  assert.equal(impact.status, "ready");
  assert.equal(impact.windowDays, 4);
  assert.equal(impact.before.clicks, 40);
  assert.equal(impact.after.clicks, 80);
  assert.equal(impact.delta.clicks, 40);
  assert.equal(impact.delta.clicksPercent, 1);

  const pending = evaluateAnnotationImpact({ changeDate: "2026-11-07", daily });
  assert.equal(pending.status, "pending_after");
});

test("workspace tools API enforces auth, origin checks, and persists brand terms and annotations", async () => {
  const db = createTestDb();
  const env = { DB: db.DB };

  const unauth = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/brand-terms"),
    env,
  );
  assert.equal(unauth.status, 401);

  const cookie = await seedSession(db);

  // Reject cross-origin mutation
  const badOrigin = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/brand-terms", {
      method: "PUT",
      headers: { Cookie: cookie, Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ terms: ["orgarank"] }),
    }),
    env,
  );
  assert.equal(badOrigin.status, 403);

  // Save & read brand terms
  const putRes = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/brand-terms", {
      method: "PUT",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({ terms: ["OrgaRank", "orga rank"] }),
    }),
    env,
  );
  assert.equal(putRes.status, 200);
  assert.deepEqual((await putRes.json()).terms, ["orgarank", "orga rank"]);

  // Create, list, patch, delete annotation
  const createRes = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/annotations", {
      method: "POST",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Refreshed meta title",
        target: "/guides/seo",
        category: "title_meta",
        status: "planned",
        changeDate: "2026-11-10",
        notes: "Align with query intent",
      }),
    }),
    env,
  );
  assert.equal(createRes.status, 201);
  const { annotation } = await createRes.json();
  assert.equal(annotation.status, "planned");

  const patchRes = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/workspace/annotations/${annotation.id}`, {
      method: "PATCH",
      headers: { Cookie: cookie, Origin: "https://orgarank.test", "Content-Type": "application/json" },
      body: JSON.stringify({ status: "done" }),
    }),
    env,
  );
  assert.equal(patchRes.status, 200);
  assert.equal((await patchRes.json()).annotation.status, "done");

  const listRes = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/annotations", {
      headers: { Cookie: cookie },
    }),
    env,
  );
  assert.equal((await listRes.json()).annotations.length, 1);

  const deleteRes = await handleWorkspaceToolsRequest(
    new Request(`https://orgarank.test/api/workspace/annotations/${annotation.id}`, {
      method: "DELETE",
      headers: { Cookie: cookie, Origin: "https://orgarank.test" },
    }),
    env,
  );
  assert.equal(deleteRes.status, 200);
});

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  calculateSeoActionDelta,
  findSeoTargetMetrics,
  normalizeSeoTarget,
  validateSeoActionAfterWindow,
  validateSeoActionBaseline,
} from "../src/lib/seo-action-log.js";
import { handleWorkspaceToolsRequest } from "../server/workspace-tools.js";

const DAY_MS = 86_400_000;
const dateOffset = (offset) => new Date(Date.now() + offset * DAY_MS).toISOString().slice(0, 10);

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
  const token = "test_session_token_action_log";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");

  db.sqlite.prepare("INSERT INTO users (id, google_sub, email, email_verified, display_name, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?, ?)")
    .run("usr_action", "sub_action", "actions@orgarank.test", "Owner", now, now);
  db.sqlite.prepare("INSERT INTO workspaces (id, name, slug, created_at) VALUES (?, ?, ?, ?)")
    .run("ws_action", "Action Workspace", "action-workspace", now);
  db.sqlite.prepare("INSERT INTO workspace_memberships (id, workspace_id, user_id, role, created_at) VALUES (?, ?, ?, 'owner', ?)")
    .run("wm_action", "ws_action", "usr_action", now);
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)")
    .run(tokenHash, "usr_action", now, Date.now() + 3_600_000, now);

  return `__Host-orgarank_session=${token}`;
}

function request(url, cookie, method = "GET", body = undefined, origin = "https://orgarank.test") {
  return new Request(url, {
    method,
    headers: {
      Cookie: cookie,
      ...(method === "GET" ? {} : { Origin: origin, "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("query targets match case-insensitively and normalize repeated whitespace", () => {
  const metrics = { clicks: 20, impressions: 1000, ctr: 0.02, position: 7.5 };
  const found = findSeoTargetMetrics({
    kind: "query",
    target: "  Technical   SEO checklist ",
    queries: [{ name: "technical seo checklist", ...metrics }],
  });
  assert.deepEqual(found, metrics);
});

test("page targets normalize host casing and trailing slash without fuzzy matching", () => {
  assert.equal(
    normalizeSeoTarget("page", "https://EXAMPLE.com/guides/seo/"),
    "https://example.com/guides/seo",
  );
  const metrics = { clicks: 20, impressions: 1000, ctr: 0.02, position: 7.5 };
  assert.deepEqual(findSeoTargetMetrics({
    kind: "page",
    target: "https://example.com/guides/seo/",
    pages: [{ name: "https://example.com/guides/seo", ...metrics }],
  }), metrics);
  assert.equal(findSeoTargetMetrics({
    kind: "page",
    target: "https://example.com/guides/seo",
    pages: [{ name: "https://example.com/guides/seo-2026", ...metrics }],
  }), null);
});

test("missing targets remain missing instead of being represented as zero metrics", () => {
  assert.equal(findSeoTargetMetrics({
    kind: "query",
    target: "not in bounded report rows",
    queries: [],
  }), null);
});

test("baseline must be a valid report window ending before the change date", () => {
  assert.deepEqual(validateSeoActionBaseline({
    changeDate: "2026-12-25",
    range: { startDate: "2026-11-27", endDate: "2026-12-24" },
  }), { valid: true });
  assert.equal(validateSeoActionBaseline({
    changeDate: "2026-12-25",
    range: { startDate: "2026-12-01", endDate: "2026-12-25" },
  }).reason, "baseline_must_end_before_change");
  assert.equal(validateSeoActionBaseline({
    changeDate: "2026-12-25",
    range: { startDate: "2026-12-23", endDate: "2026-12-24" },
  }).reason, "baseline_window_too_short");
});

test("after measurement requires the same property and a complete post-change window", () => {
  const base = {
    changeDate: "2026-12-25",
    range: { startDate: "2026-12-26", endDate: "2026-12-28" },
    baselineRange: { startDate: "2026-12-20", endDate: "2026-12-22" },
    sourceProperty: "sc-domain:example.com",
    currentProperty: "sc-domain:example.com",
    now: new Date("2026-12-30T12:00:00Z"),
  };
  assert.deepEqual(validateSeoActionAfterWindow(base), { eligible: true, days: 3 });
  assert.equal(validateSeoActionAfterWindow({ ...base, currentProperty: "sc-domain:other.com" }).reason, "different_property");
  assert.equal(validateSeoActionAfterWindow({ ...base, range: { startDate: "2026-12-25", endDate: "2026-12-28" } }).reason, "after_window_must_start_after_change");
  assert.equal(validateSeoActionAfterWindow({ ...base, range: { startDate: "2026-12-27", endDate: "2026-12-28" } }).reason, "after_window_too_short");
  assert.equal(validateSeoActionAfterWindow({ ...base, range: { startDate: "2026-12-26", endDate: "2026-12-29" } }).reason, "measurement_window_length_mismatch");
  assert.equal(validateSeoActionAfterWindow({ ...base, range: { startDate: "2026-12-26", endDate: "2026-12-30" } }).reason, "after_window_not_complete");
});

test("target-level change deltas compare clicks, impressions, CTR and ranking position", () => {
  const delta = calculateSeoActionDelta(
    { clicks: 20, impressions: 1000, ctr: 0.02, position: 7.5 },
    { clicks: 30, impressions: 1200, ctr: 0.025, position: 5.2 },
  );
  assert.equal(delta.clicks, 10);
  assert.equal(delta.clicksPercent, 0.5);
  assert.equal(delta.impressions, 200);
  assert.equal(Number(delta.ctrPoints.toFixed(2)), 0.5);
  assert.equal(Number(delta.position.toFixed(1)), -2.3);
});

test("SEO Action Log stores linked opportunity baseline and authenticated after snapshots", async () => {
  const db = createTestDb();
  const env = { DB: db.DB };
  const cookie = await seedSession(db);

  const changeDate = dateOffset(-7);
  const baselineStart = dateOffset(-10);
  const baselineEnd = dateOffset(-8);
  const afterStart = dateOffset(-6);
  const afterEnd = dateOffset(-4);
  const sourceProperty = "sc-domain:example.com";

  const createResponse = await handleWorkspaceToolsRequest(
    request("https://orgarank.test/api/workspace/annotations", cookie, "POST", {
      title: "Improve technical SEO checklist snippet",
      target: "technical seo checklist",
      category: "title_meta",
      status: "planned",
      changeDate,
      notes: "Rewrite the result title to align with intent.",
      opportunityId: "query-ctr:technical seo checklist",
      opportunityType: "ctr_review",
      targetKind: "query",
      sourceProperty,
      baseline: {
        rangeStart: baselineStart,
        rangeEnd: baselineEnd,
        clicks: 20,
        impressions: 1000,
        ctr: 0.02,
        position: 7.5,
      },
    }),
    env,
  );
  assert.equal(createResponse.status, 201);
  const { annotation } = await createResponse.json();
  assert.equal(annotation.opportunityId, "query-ctr:technical seo checklist");
  assert.equal(annotation.targetKind, "query");
  assert.equal(annotation.baseline.clicks, 20);

  const badBaseline = await handleWorkspaceToolsRequest(
    request("https://orgarank.test/api/workspace/annotations", cookie, "POST", {
      title: "Bad baseline",
      target: "technical seo checklist",
      category: "title_meta",
      status: "planned",
      changeDate,
      opportunityId: "query-ctr:technical seo checklist",
      opportunityType: "ctr_review",
      targetKind: "query",
      sourceProperty,
      baseline: {
        rangeStart: baselineStart,
        rangeEnd: changeDate,
        clicks: 20,
        impressions: 1000,
        ctr: 0.02,
        position: 7.5,
      },
    }),
    env,
  );
  assert.equal(badBaseline.status, 400);

  const mismatch = await handleWorkspaceToolsRequest(
    request("https://orgarank.test/api/workspace/annotation-measurements", cookie, "POST", {
      annotationId: annotation.id,
      rangeStart: afterStart,
      rangeEnd: afterEnd,
      sourceProperty: "sc-domain:other.com",
      metrics: { clicks: 30, impressions: 1200, ctr: 0.025, position: 5.2 },
    }),
    env,
  );
  assert.equal(mismatch.status, 403);

  const beforeChange = await handleWorkspaceToolsRequest(
    request("https://orgarank.test/api/workspace/annotation-measurements", cookie, "POST", {
      annotationId: annotation.id,
      rangeStart: dateOffset(-5),
      rangeEnd: dateOffset(-3),
      sourceProperty,
      metrics: { clicks: 30, impressions: 1200, ctr: 0.025, position: 5.2 },
    }),
    env,
  );
  assert.equal(beforeChange.status, 400);

  const measurementBody = {
    annotationId: annotation.id,
    rangeStart: afterStart,
    rangeEnd: afterEnd,
    sourceProperty,
    metrics: { clicks: 30, impressions: 1200, ctr: 0.025, position: 5.2 },
  };
  const measureResponse = await handleWorkspaceToolsRequest(
    request("https://orgarank.test/api/workspace/annotation-measurements", cookie, "POST", measurementBody),
    env,
  );
  assert.equal(measureResponse.status, 201);
  const { measurement } = await measureResponse.json();
  assert.equal(measurement.annotationId, annotation.id);
  assert.equal(measurement.metrics.clicks, 30);

  const duplicate = await handleWorkspaceToolsRequest(
    request("https://orgarank.test/api/workspace/annotation-measurements", cookie, "POST", measurementBody),
    env,
  );
  assert.equal(duplicate.status, 409);

  const listResponse = await handleWorkspaceToolsRequest(
    request("https://orgarank.test/api/workspace/annotation-measurements", cookie),
    env,
  );
  assert.equal(listResponse.status, 200);
  const listed = await listResponse.json();
  assert.equal(listed.measurements.length, 1);
  assert.equal(listed.measurements[0].metrics.position, 5.2);
});

test("SEO Action Log endpoints enforce authentication and same-origin writes", async () => {
  const db = createTestDb();
  const env = { DB: db.DB };

  const unauth = await handleWorkspaceToolsRequest(
    new Request("https://orgarank.test/api/workspace/annotation-measurements"),
    env,
  );
  assert.equal(unauth.status, 401);

  const cookie = await seedSession(db);
  const badOrigin = await handleWorkspaceToolsRequest(
    request(
      "https://orgarank.test/api/workspace/annotation-measurements",
      cookie,
      "POST",
      { annotationId: "ann_0123456789abcdef" },
      "https://evil.example",
    ),
    env,
  );
  assert.equal(badOrigin.status, 403);
});

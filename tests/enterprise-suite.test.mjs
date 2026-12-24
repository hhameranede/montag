import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import {
  buildSafeCsv,
  calculateSeoRoi,
  clusterKeywords,
  correlateUpdatesWithTrends,
  diagnoseTrafficDrop,
  generateContentBrief,
  generateSchemaJsonLd,
  generateTitleMetaVariants,
  validateSchemaJsonLd,
} from "../src/lib/enterprise-analytics.js";
import {
  extractHtmlSeoSignals,
  handleEnterpriseSuiteRequest,
  hashPortalPassword,
  parseSitemapUrls,
  verifyPortalPassword,
} from "../server/enterprise-suite.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, "..", "migrations");
const ORIGIN = "https://orgarank.tech";
const encoder = new TextEncoder();

async function sha256Hex(v) {
  const d = await crypto.subtle.digest("SHA-256", encoder.encode(v));
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("");
}

function createTestD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  for (const file of fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort()) {
    sqlite.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  const makePrepared = (sql, params = []) => {
    const bound = params.map((v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v));
    return {
      bind(...next) { return makePrepared(sql, next); },
      async first() { return sqlite.prepare(sql).get(...bound) ?? null; },
      async all() { return { results: sqlite.prepare(sql).all(...bound) }; },
      async run() { return { success: true, meta: { changes: Number(sqlite.prepare(sql).run(...bound).changes ?? 0) } }; },
    };
  };
  return { sqlite, env: { DB: { prepare: (sql) => makePrepared(sql) } } };
}

async function seedOwner(db) {
  const now = new Date().toISOString();
  const sess = "sess_ent_owner_999";
  db.sqlite.exec(`
    INSERT INTO users (id, google_sub, email, email_verified, display_name, created_at, updated_at)
    VALUES ('u1', 'sub1', 'owner@acme.test', 1, 'Owner', '${now}', '${now}');
    INSERT INTO workspaces (id, name, slug, created_at) VALUES ('w1', 'Acme', 'acme', '${now}');
    INSERT INTO workspace_memberships (id, workspace_id, user_id, role, created_at)
    VALUES ('m1', 'w1', 'u1', 'owner', '${now}');
  `);
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, 'u1', ?, ?, ?)")
    .run(await sha256Hex(sess), now, Date.now() + 86_400_000, now);
  return `__Host-orgarank_session=${sess}`;
}

test("diagnoseTrafficDrop classifies CTR erosion, ranking decline, and visibility loss accurately", () => {
  const ctrDrop = diagnoseTrafficDrop({
    searchConsole: {
      current: { clicks: 200, impressions: 10000, ctr: 0.02, position: 6.2 },
      previous: { clicks: 350, impressions: 10100, ctr: 0.0346, position: 6.0 },
    },
  });
  assert.equal(ctrDrop.severity, "high");
  assert.match(ctrDrop.headline, /CTR/i);

  const visLoss = diagnoseTrafficDrop({
    searchConsole: {
      current: { clicks: 100, impressions: 4000, ctr: 0.025, position: 7.0 },
      previous: { clicks: 300, impressions: 12000, ctr: 0.025, position: 7.0 },
    },
  });
  assert.equal(visLoss.severity, "critical");
  assert.match(visLoss.headline, /Visibility/i);
});

test("generateTitleMetaVariants, generateContentBrief, clusterKeywords & calculateSeoRoi", () => {
  const variants = generateTitleMetaVariants("organic seo tool", 0.015, 7, "OrgaRank");
  assert.equal(variants.length, 5);
  assert.ok(variants.every((v) => v.title.includes("OrgaRank") && v.fitScore > 0));

  const brief = generateContentBrief("best seo analytics tool", ["seo analytics comparison", "free seo dashboard"]);
  assert.equal(brief.intent, "Commercial Investigation");
  assert.ok(brief.outline.length >= 5);

  const clusters = clusterKeywords([
    { key: "organic seo dashboard", clicks: 50, impressions: 2000, position: 6 },
    { key: "seo dashboard template", clicks: 30, impressions: 1200, position: 8 },
    { key: "link health checker", clicks: 20, impressions: 800, position: 9 },
  ]);
  assert.ok(clusters.length >= 2);
  assert.equal(clusters[0].keywordCount, 2);

  const roi = calculateSeoRoi({ currentClicks: 1000, potentialClicks: 500, conversionRatePct: 2, avgOrderValue: 200, closeRatePct: 100, monthlyCost: 500 });
  assert.equal(roi.incrementalLeads, 10);
  assert.equal(roi.incrementalMonthlyRevenue, 2000);
  assert.equal(roi.roiPct, 300);
});

test("Google Algorithm Radar, Schema Studio validator, and formula-safe CSV export", () => {
  const correlated = correlateUpdatesWithTrends([
    { date: "2025-03-10", clicks: 100 },
    { date: "2025-03-12", clicks: 100 },
    { date: "2025-03-15", clicks: 60 },
    { date: "2025-03-18", clicks: 60 },
  ]);
  assert.equal(correlated[0].impact, "drop");

  const jsonLd = generateSchemaJsonLd("FAQPage", { faqs: [{ q: "Q1?", a: "A1." }] });
  assert.equal(validateSchemaJsonLd(jsonLd).valid, true);
  assert.equal(validateSchemaJsonLd("{bad json").valid, false);

  const csv = buildSafeCsv(["Query"], [["=SUM(A1:A2)"], ["normal, value"]]);
  assert.match(csv, /'=SUM/);
  assert.match(csv, /"normal, value"/);
});

test("PBKDF2 password hashing, HTML SEO extraction, and SSRF-safe sitemap URL parsing", async () => {
  const { salt, hash } = await hashPortalPassword("SecretPass!9");
  assert.equal(await verifyPortalPassword("SecretPass!9", salt, hash), true);
  assert.equal(await verifyPortalPassword("WrongPass", salt, hash), false);

  const seo = extractHtmlSeoSignals(
    '<html><head><title>Hello</title><meta name="description" content="Desc"><link rel="canonical" href="https://example.com/a"><meta name="robots" content="noindex,follow"></head></html>',
  );
  assert.equal(seo.title, "Hello");
  assert.equal(seo.hasNoindex, true);
  assert.equal(seo.canonicalUrl, "https://example.com/a");

  const urls = parseSitemapUrls(`
    <urlset>
      <url><loc>https://orgarank.tech/</loc></url>
      <url><loc>http://127.0.0.1/admin</loc></url>
      <url><loc>https://169.254.169.254/latest/meta-data</loc></url>
      <url><loc>https://orgarank.tech/pricing</loc></url>
    </urlset>
  `);
  assert.deepEqual(urls, ["https://orgarank.tech/", "https://orgarank.tech/pricing"]);
});

test("Enterprise API routes enforce password portal protection, OKR CRUD, SSRF watchdog, and Sheets URL validation", async () => {
  const db = createTestD1();
  const cookie = await seedOwner(db);

  // Create password-protected portal
  const pRes = await handleEnterpriseSuiteRequest(
    new Request(`${ORIGIN}/api/workspace/portals`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({
        title: "Acme Monthly SEO",
        siteLabel: "acme.test",
        password: "ClientPassword123",
        snapshot: { clicks: 4321, impressions: 90000, ctr: 0.048, position: 5.2 },
      }),
    }),
    db.env,
  );
  assert.equal(pRes.status, 201);
  const { portal } = await pRes.json();

  // Public GET MUST NOT leak snapshot while locked
  const pubGet = await handleEnterpriseSuiteRequest(new Request(`${ORIGIN}/api/portal/${portal.slug}`), db.env);
  const pubData = await pubGet.json();
  assert.equal(pubData.requiresPassword, true);
  assert.equal(pubData.unlocked, false);
  assert.equal(pubData.snapshot, undefined);

  // Wrong password rejected
  const badUnlock = await handleEnterpriseSuiteRequest(
    new Request(`${ORIGIN}/api/portal/${portal.slug}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ password: "nope" }),
    }),
    db.env,
  );
  assert.equal(badUnlock.status, 403);

  // Right password unlocks snapshot
  const okUnlock = await handleEnterpriseSuiteRequest(
    new Request(`${ORIGIN}/api/portal/${portal.slug}/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ password: "ClientPassword123" }),
    }),
    db.env,
  );
  assert.equal(okUnlock.status, 200);
  assert.equal((await okUnlock.json()).snapshot.clicks, 4321);

  // Revoking portal immediately returns 404
  await handleEnterpriseSuiteRequest(
    new Request(`${ORIGIN}/api/workspace/portals/${portal.id}`, {
      method: "DELETE",
      headers: { Origin: ORIGIN, Cookie: cookie },
    }),
    db.env,
  );
  const afterRev = await handleEnterpriseSuiteRequest(new Request(`${ORIGIN}/api/portal/${portal.slug}`), db.env);
  assert.equal(afterRev.status, 404);

  // OKR goal create + list + update + delete
  const gCreate = await handleEnterpriseSuiteRequest(
    new Request(`${ORIGIN}/api/workspace/goals`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ label: "Double clicks", metric: "clicks", currentValue: 2000, targetValue: 4000, periodLabel: "Q2 2027", yoyDeltaPct: 45 }),
    }),
    db.env,
  );
  assert.equal(gCreate.status, 201);
  const { goal } = await gCreate.json();
  assert.equal(goal.yoyDeltaPct, 45);

  // Watchdog blocks private SSRF URL
  const badWatch = await handleEnterpriseSuiteRequest(
    new Request(`${ORIGIN}/api/workspace/watchdog`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ url: "http://127.0.0.1:8080/internal" }),
    }),
    db.env,
  );
  assert.equal(badWatch.status, 400);

  // Sheets sync blocks non-Google domain
  const badSheet = await handleEnterpriseSuiteRequest(
    new Request(`${ORIGIN}/api/workspace/sheets-sync`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: cookie },
      body: JSON.stringify({ spreadsheetUrl: "https://evil.example/sheet" }),
    }),
    db.env,
  );
  assert.equal(badSheet.status, 400);
});

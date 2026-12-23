import test from "node:test";
import assert from "node:assert/strict";
import { buildTechnicalSeoAudit } from "../server/technical-seo-audit.js";
import { encryptGoogleToken, getGoogleSitemaps, handleGoogleIntegrationRequest } from "../server/google-integration.js";

const encryptionKey = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const siteUrl = "https://example.com/";

function auditSitemaps() {
  return [
    {
      path: "https://example.com/sitemap.xml",
      lastSubmitted: "2026-12-20T00:00:00Z",
      lastDownloaded: "2026-12-21T00:00:00Z",
      isPending: false,
      isSitemapsIndex: false,
      warnings: 1,
      errors: 2,
      contents: [{ type: "web", submitted: "120", indexed: "98" }],
    },
  ];
}

test("technical audit reports sitemap processing, robots, fetch and canonical findings", () => {
  const audit = buildTechnicalSeoAudit({
    siteUrl,
    sitemaps: auditSitemaps(),
    inspections: [
      {
        inspectionUrl: "https://example.com/blocked",
        success: true,
        result: { indexStatus: { verdict: "FAIL", robotsTxtState: "DISALLOWED", indexingState: "BLOCKED_BY_ROBOTS_TXT", pageFetchState: "BLOCKED_ROBOTS_TXT" } },
      },
      {
        inspectionUrl: "https://example.com/canonical",
        success: true,
        result: { indexStatus: { verdict: "PASS", robotsTxtState: "ALLOWED", indexingState: "INDEXING_ALLOWED", pageFetchState: "SUCCESSFUL", googleCanonical: "https://example.com/preferred", userCanonical: "https://example.com/canonical" } },
      },
    ],
    generatedAt: "2026-12-23T12:00:00.000Z",
  });
  assert.equal(audit.sitemapSummary.count, 1);
  assert.equal(audit.sitemapSummary.errors, 2);
  assert.equal(audit.sitemapSummary.submitted, 120);
  assert.equal(audit.sitemapSummary.indexed, 98);
  assert.ok(audit.findings.some((item) => item.id === "sitemap_processing_errors"));
  assert.ok(audit.findings.some((item) => item.id === "robots_blocked_url"));
  assert.ok(audit.findings.some((item) => item.id === "url_not_indexed"));
  assert.ok(audit.findings.some((item) => item.id === "canonical_mismatch"));
  assert.match(audit.scopeNote, /does not crawl the site/);
});

test("technical audit reports missing sitemap and bounds untrusted provider fields", () => {
  const audit = buildTechnicalSeoAudit({
    siteUrl,
    sitemaps: [],
    inspections: [{ inspectionUrl: "x".repeat(3000), success: false, error: "e".repeat(300) }],
  });
  assert.ok(audit.findings.some((item) => item.id === "no_sitemap_submitted"));
  assert.equal(audit.inspections[0].url.length, 2048);
  assert.equal(audit.inspections[0].error.length, 120);
  assert.equal(audit.failedInspectionCount, 1);
});

async function createAuditEnv() {
  const encrypted = await encryptGoogleToken("audit-access-token", encryptionKey);
  const connection = {
    user_id: "user-1",
    access_token_ciphertext: encrypted,
    refresh_token_ciphertext: encrypted,
    expires_at: Date.now() + 60 * 60 * 1000,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    connected_at: "2026-12-23T00:00:00.000Z",
  };
  const counts = new Map();
  const env = {
    GOOGLE_TOKEN_ENCRYPTION_KEY: encryptionKey,
    DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              first: async () => {
                if (sql.includes("google_oauth_connections")) return connection;
                if (sql.includes("google_properties")) {
                  return values[1] === siteUrl ? { external_id: siteUrl } : null;
                }
                if (sql.includes("INSERT INTO plan_usage")) {
                  const key = values[1];
                  const count = counts.get(key) || 0;
                  if (count >= values[4]) return null;
                  counts.set(key, count + 1);
                  return { usage_count: count + 1 };
                }
                if (sql.includes("SELECT usage_count FROM plan_usage")) {
                  const count = counts.get(values[1]) || 0;
                  return count ? { usage_count: count } : null;
                }
                return null;
              },
            };
          },
        };
      },
    },
  };
  return { env, counts };
}

test("Google sitemap retrieval uses only the fixed Search Console API endpoint", async () => {
  const { env } = await createAuditEnv();
  const originalFetch = globalThis.fetch;
  let called = "";
  globalThis.fetch = async (input, init = {}) => {
    called = String(input);
    assert.equal(init.headers.Authorization, "Bearer audit-access-token");
    return Response.json({ sitemap: auditSitemaps() });
  };
  try {
    const result = await getGoogleSitemaps(env, "user-1", siteUrl);
    assert.equal(called, "https://www.googleapis.com/webmasters/v3/sites/https%3A%2F%2Fexample.com%2F/sitemaps");
    assert.equal(result[0].errors, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Developer technical audit validates property, meters each inspection, and never fetches supplied URLs", async () => {
  const { env, counts } = await createAuditEnv();
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const endpoint = String(input);
    calls.push(endpoint);
    assert.ok(endpoint.startsWith("https://www.googleapis.com/webmasters/v3/sites/") || endpoint === "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect");
    if (endpoint.endsWith("/sitemaps")) return Response.json({ sitemap: auditSitemaps() });
    assert.equal(JSON.parse(init.body).inspectionUrl, "https://example.com/page-a");
    return Response.json({ inspectionResult: { indexStatusResult: { verdict: "PASS", pageFetchState: "SUCCESSFUL" } } });
  };
  try {
    const response = await handleGoogleIntegrationRequest(
      new Request("https://orgarank.tech/api/google/technical-audit", {
        method: "POST",
        headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
        body: JSON.stringify({ siteUrl, inspectionUrls: ["https://example.com/page-a"] }),
      }),
      env,
      { user: { id: "user-1", plan: { key: "developer" } }, quotaIdentityHash: "stable-subject-hash" },
    );
    const value = await response.json();
    assert.equal(response.status, 200, JSON.stringify(value));
    assert.equal(value.audit.sitemapSummary.errors, 2);
    assert.equal(value.audit.inspectedUrlCount, 1);
    assert.equal(value.usage.sitemapAudits.used, 1);
    assert.equal(value.usage.urlInspections.used, 1);
    assert.equal(counts.get("sitemap_audits"), 1);
    assert.equal(counts.get("url_inspections"), 1);
    assert.equal(calls.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Free plan cannot run technical audits and unauthorized properties consume no audit quota", async () => {
  const { env, counts } = await createAuditEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("network_must_not_be_called"); };
  try {
    const free = await handleGoogleIntegrationRequest(
      new Request("https://orgarank.tech/api/google/technical-audit", {
        method: "POST",
        headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
        body: JSON.stringify({ siteUrl, inspectionUrls: ["https://example.com/page-a"] }),
      }),
      env,
      { user: { id: "user-1", plan: { key: "free" } }, quotaIdentityHash: "stable-subject-hash" },
    );
    assert.equal(free.status, 403);

    const developer = await handleGoogleIntegrationRequest(
      new Request("https://orgarank.tech/api/google/technical-audit", {
        method: "POST",
        headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
        body: JSON.stringify({ siteUrl: "https://not-authorized.example/", inspectionUrls: ["https://not-authorized.example/page"] }),
      }),
      env,
      { user: { id: "user-1", plan: { key: "developer" } }, quotaIdentityHash: "stable-subject-hash" },
    );
    assert.equal(developer.status, 403);
    assert.equal(counts.get("sitemap_audits") || 0, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("technical audit rejects an out-of-property URL before sitemap quota or Google requests", async () => {
  const { env, counts } = await createAuditEnv();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("google_must_not_be_called"); };
  try {
    const response = await handleGoogleIntegrationRequest(
      new Request("https://orgarank.tech/api/google/technical-audit", {
        method: "POST",
        headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
        body: JSON.stringify({ siteUrl, inspectionUrls: ["https://outside.example/private"] }),
      }),
      env,
      { user: { id: "user-1", plan: { key: "developer" } }, quotaIdentityHash: "stable-subject-hash" },
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, "inspection_url_outside_property");
    assert.equal(counts.get("sitemap_audits") || 0, 0);
    assert.equal(counts.get("url_inspections") || 0, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Pro technical audit caps URL samples at twenty and requires same-origin requests", async () => {
  const { env } = await createAuditEnv();
  const pro = { user: { id: "user-1", plan: { key: "pro" } }, quotaIdentityHash: "stable-subject-hash" };
  const developerTooMany = await handleGoogleIntegrationRequest(
    new Request("https://orgarank.tech/api/google/technical-audit", {
      method: "POST",
      headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
      body: JSON.stringify({ siteUrl, inspectionUrls: Array.from({ length: 11 }, (_, index) => "https://example.com/" + index) }),
    }),
    env,
    { user: { id: "user-1", plan: { key: "developer" } }, quotaIdentityHash: "stable-subject-hash" },
  );
  assert.equal(developerTooMany.status, 400);
  assert.equal((await developerTooMany.json()).maxUrls, 10);

  const tooMany = await handleGoogleIntegrationRequest(
    new Request("https://orgarank.tech/api/google/technical-audit", {
      method: "POST",
      headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
      body: JSON.stringify({ siteUrl, inspectionUrls: Array.from({ length: 21 }, (_, index) => `https://example.com/${index}`) }),
    }),
    env,
    pro,
  );
  assert.equal(tooMany.status, 400);
  assert.equal((await tooMany.json()).maxUrls, 20);

  const crossOrigin = await handleGoogleIntegrationRequest(
    new Request("https://orgarank.tech/api/google/technical-audit", {
      method: "POST",
      headers: { Origin: "https://evil.example", "Content-Type": "application/json" },
      body: JSON.stringify({ siteUrl, inspectionUrls: ["https://example.com/a"] }),
    }),
    env,
    pro,
  );
  assert.equal(crossOrigin.status, 403);
});

import test from "node:test";
import assert from "node:assert/strict";
import { encryptGoogleToken, getGoogleAnalyticsReport, handleGoogleIntegrationRequest, inspectGoogleUrl } from "../server/google-integration.js";

const encryptionKey = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

async function createEnv(siteUrl) {
  const encrypted = await encryptGoogleToken("inspection-access-token", encryptionKey);
  const connection = {
    user_id: "user-1",
    access_token_ciphertext: encrypted,
    refresh_token_ciphertext: encrypted,
    expires_at: Date.now() + 60 * 60 * 1000,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    connected_at: "2026-12-23T00:00:00.000Z",
  };
  return {
    GOOGLE_TOKEN_ENCRYPTION_KEY: encryptionKey,
    DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              first: async () => {
                if (sql.includes("google_oauth_connections")) return connection;
                if (sql.includes("google_properties") && values[0] === "user-1" && values[1] === siteUrl) {
                  return { external_id: siteUrl };
                }
                return null;
              },
            };
          },
        };
      },
    },
  };
}

test("inspects a URL under an authorized URL-prefix property and normalizes the result", async () => {
  const siteUrl = "https://example.com/blog/";
  const env = await createEnv(siteUrl);
  const originalFetch = globalThis.fetch;
  let requestBody;
  globalThis.fetch = async (input, init = {}) => {
    assert.equal(String(input), "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect");
    assert.equal(init.headers.Authorization, "Bearer inspection-access-token");
    requestBody = JSON.parse(init.body);
    return Response.json({
      inspectionResult: {
        inspectionResultLink: "https://search.google.com/search-console/inspect?resource_id=https://example.com/",
        indexStatusResult: {
          verdict: "PASS",
          coverageState: "Submitted and indexed",
          robotsTxtState: "ALLOWED",
          indexingState: "INDEXING_ALLOWED",
          pageFetchState: "SUCCESSFUL",
          googleCanonical: "https://example.com/blog/post",
          userCanonical: "https://example.com/blog/post",
          lastCrawlTime: "2026-12-20T10:00:00Z",
        },
        richResultsResult: { verdict: "PASS" },
      },
    });
  };

  try {
    const result = await inspectGoogleUrl(env, "user-1", {
      siteUrl,
      inspectionUrl: "https://example.com/blog/post#section",
    });
    assert.equal(requestBody.siteUrl, siteUrl);
    assert.equal(requestBody.inspectionUrl, "https://example.com/blog/post");
    assert.equal(result.indexStatus.verdict, "PASS");
    assert.equal(result.indexStatus.robotsTxtState, "ALLOWED");
    assert.equal(result.richResultsVerdict, "PASS");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("accepts a real subdomain of an authorized domain property", async () => {
  const siteUrl = "sc-domain:example.com";
  const env = await createEnv(siteUrl);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ inspectionResult: { indexStatusResult: { verdict: "PASS" } } });
  try {
    const result = await inspectGoogleUrl(env, "user-1", {
      siteUrl,
      inspectionUrl: "https://shop.example.com/product",
    });
    assert.equal(result.indexStatus.verdict, "PASS");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("rejects prefix escapes, deceptive domain suffixes and unsafe URL forms", async () => {
  const prefix = "https://example.com/blog/";
  const env = await createEnv(prefix);
  await assert.rejects(
    inspectGoogleUrl(env, "user-1", { siteUrl: prefix, inspectionUrl: "https://example.com/blogger/post" }),
    /inspection_url_outside_property/,
  );
  await assert.rejects(
    inspectGoogleUrl(env, "user-1", { siteUrl: prefix, inspectionUrl: "https://evil.example.com/blog/post" }),
    /inspection_url_outside_property/,
  );
  await assert.rejects(
    inspectGoogleUrl(env, "user-1", { siteUrl: prefix, inspectionUrl: "javascript:alert(1)" }),
    /invalid_inspection_url/,
  );
  await assert.rejects(
    inspectGoogleUrl(env, "user-1", { siteUrl: prefix, inspectionUrl: "https://user:pass@example.com/blog/post" }),
    /invalid_inspection_url/,
  );
});

test("rejects deceptive host suffixes for domain properties", async () => {
  const siteUrl = "sc-domain:example.com";
  const env = await createEnv(siteUrl);
  await assert.rejects(
    inspectGoogleUrl(env, "user-1", { siteUrl, inspectionUrl: "https://example.com.attacker.test/page" }),
    /inspection_url_outside_property/,
  );
});

test("requires the Search Console property to belong to the signed-in user", async () => {
  const env = await createEnv("https://example.com/");
  await assert.rejects(
    inspectGoogleUrl(env, "another-user", {
      siteUrl: "https://example.com/",
      inspectionUrl: "https://example.com/page",
    }),
    /google_property_not_authorized/,
  );
});

test("rejects malformed inspection payloads before contacting Google", async () => {
  const env = await createEnv("https://example.com/");
  await assert.rejects(inspectGoogleUrl(env, "user-1", null), /invalid_inspection_request/);
  await assert.rejects(inspectGoogleUrl(env, "user-1", { siteUrl: "https://example.com/" }), /invalid_inspection_request/);
});
 
async function createBatchEnv(siteUrl) {
  const encrypted = await encryptGoogleToken("inspection-access-token", encryptionKey);
  const connection = {
    user_id: "user-1",
    access_token_ciphertext: encrypted,
    refresh_token_ciphertext: encrypted,
    expires_at: Date.now() + 60 * 60 * 1000,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    connected_at: "2026-12-23T00:00:00.000Z",
  };
  let usage = 0;
  const env = {
    GOOGLE_TOKEN_ENCRYPTION_KEY: encryptionKey,
    DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              first: async () => {
                if (sql.includes("google_oauth_connections")) return connection;
                if (sql.includes("google_properties") && values[0] === "user-1" && values[1] === siteUrl) return { external_id: siteUrl };
                if (sql.includes("INSERT INTO plan_usage")) {
                  if (usage >= values[4]) return null;
                  usage += 1;
                  return { usage_count: usage };
                }
                if (sql.includes("SELECT usage_count FROM plan_usage")) return usage ? { usage_count: usage } : null;
                return null;
              },
            };
          },
        };
      },
    },
  };
  return { env, getUsage: () => usage };
}

test("Pro bulk URL inspection validates each URL and meters each Google request", async () => {
  const siteUrl = "https://example.com/";
  const { env, getUsage } = await createBatchEnv(siteUrl);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ inspectionResult: { indexStatusResult: { verdict: "PASS" } } });
  try {
    const response = await handleGoogleIntegrationRequest(
      new Request("https://orgarank.tech/api/google/inspect-urls", {
        method: "POST",
        headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
        body: JSON.stringify({ siteUrl, inspectionUrls: ["https://example.com/a", "https://example.com/b"] }),
      }),
      env,
      { user: { id: "user-1", plan: { key: "pro" } } },
    );
    const value = await response.json();
    assert.equal(response.status, 200);
    assert.equal(value.results.length, 2);
    assert.equal(value.results.every((item) => item.success), true);
    assert.equal(value.usage.used, 2);
    assert.equal(getUsage(), 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("bulk URL inspection is Pro-only and rejects batches larger than twenty", async () => {
  const siteUrl = "https://example.com/";
  const { env } = await createBatchEnv(siteUrl);
  const developerResponse = await handleGoogleIntegrationRequest(
    new Request("https://orgarank.tech/api/google/inspect-urls", {
      method: "POST",
      headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
      body: JSON.stringify({ siteUrl, inspectionUrls: ["https://example.com/a"] }),
    }),
    env,
    { user: { id: "user-1", plan: { key: "developer" } } },
  );
  assert.equal(developerResponse.status, 403);
  assert.equal((await developerResponse.json()).requiredPlan, "pro");

  const proResponse = await handleGoogleIntegrationRequest(
    new Request("https://orgarank.tech/api/google/inspect-urls", {
      method: "POST",
      headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
      body: JSON.stringify({ siteUrl, inspectionUrls: Array.from({ length: 21 }, (_, index) => `https://example.com/${index}`) }),
    }),
    env,
    { user: { id: "user-1", plan: { key: "pro" } } },
  );
  assert.equal(proResponse.status, 400);
  assert.equal((await proResponse.json()).maxBatchSize, 20);
});
)).maxBatchSize, 20);
});


test("Google token refresh failures do not consume report or URL inspection quota", async () => {
  const siteUrl = "https://example.com/";
  const encryptedRefresh = await encryptGoogleToken("expired-refresh-token", encryptionKey);
  const connection = {
    user_id: "user-1",
    access_token_ciphertext: encryptedRefresh,
    refresh_token_ciphertext: encryptedRefresh,
    expires_at: Date.now() - 60_000,
    scope: "https://www.googleapis.com/auth/webmasters.readonly",
    connected_at: "2026-12-23T00:00:00.000Z",
  };
  const env = {
    GOOGLE_TOKEN_ENCRYPTION_KEY: encryptionKey,
    GOOGLE_CLIENT_ID: "client-id",
    GOOGLE_CLIENT_SECRET: "client-secret",
    DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              first: async () => {
                if (sql.includes("google_oauth_connections")) return connection;
                if (sql.includes("google_properties")) return { external_id: values[1] };
                return null;
              },
            };
          },
        };
      },
    },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ error: "invalid_grant" }, { status: 400 });
  let inspectionQuotaCalls = 0;
  let reportQuotaCalls = 0;
  try {
    await assert.rejects(
      inspectGoogleUrl(env, "user-1", { siteUrl, inspectionUrl: "https://example.com/page" }, {
        beforeGoogleRequest: async () => { inspectionQuotaCalls += 1; },
      }),
      /google_token_refresh_failed/,
    );
    await assert.rejects(
      getGoogleAnalyticsReport(env, "user-1", {
        siteUrl,
        ga4PropertyId: "123456",
        startDate: "2026-12-01",
        endDate: "2026-12-23",
        plan: "developer",
        beforeGoogleRequest: async () => { reportQuotaCalls += 1; },
      }),
      /google_token_refresh_failed/,
    );
    assert.equal(inspectionQuotaCalls, 0);
    assert.equal(reportQuotaCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

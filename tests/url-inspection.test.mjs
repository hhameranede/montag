import test from "node:test";
import assert from "node:assert/strict";
import { encryptGoogleToken, inspectGoogleUrl } from "../server/google-integration.js";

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

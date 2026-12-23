import test from "node:test";
import assert from "node:assert/strict";
import {
  clearOAuthStateCookie,
  clearSessionCookie,
  createOAuthStateCookie,
  constantTimeEqual,
  createSessionCookie,
  isSameOriginMutation,
  parseCookies,
  sha256Hex,
  handleAuthRequest,
} from "../server/auth.js";
import { encryptGoogleToken, getGoogleAnalyticsReport } from "../server/google-integration.js";

test("SHA-256 hashes session material deterministically", async () => {
  assert.equal(
    await sha256Hex("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
});

test("constantTimeEqual accepts equal values and rejects different lengths or content", () => {
  assert.equal(constantTimeEqual("same", "same"), true);
  assert.equal(constantTimeEqual("same", "sand"), false);
  assert.equal(constantTimeEqual("same", "same!"), false);
});

test("cookie parser handles multiple cookies and encoded values", () => {
  assert.deepEqual(parseCookies("a=one; __Host-orgarank_session=abc%2F123; theme=dark"), {
    a: "one",
    "__Host-orgarank_session": "abc/123",
    theme: "dark",
  });
  assert.deepEqual(parseCookies("broken; =empty; valid=%E0%A4%A"), { valid: "%E0%A4%A" });
});

test("session cookie is host-only, secure, HttpOnly and SameSite=Lax", () => {
  const cookie = createSessionCookie("opaque-token", 900);
  assert.match(cookie, /^__Host-orgarank_session=opaque-token;/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Max-Age=900/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
});

test("logout cookie clears the same host-only session cookie", () => {
  const cookie = clearSessionCookie();
  assert.match(cookie, /^__Host-orgarank_session=;/);
  assert.match(cookie, /Max-Age=0/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
});

test("state-changing requests require an exact same-origin Origin header", () => {
  const same = new Request("https://orgarank.tech/api/auth/logout", {
    method: "POST",
    headers: { Origin: "https://orgarank.tech" },
  });
  const cross = new Request("https://orgarank.tech/api/auth/logout", {
    method: "POST",
    headers: { Origin: "https://evil.example" },
  });
  const missing = new Request("https://orgarank.tech/api/auth/logout", { method: "POST" });
  assert.equal(isSameOriginMutation(same), true);
  assert.equal(isSameOriginMutation(cross), false);
  assert.equal(isSameOriginMutation(missing), false);
});


test("auth status endpoint fails closed until D1 is configured", async () => {
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/auth/me"),
    {},
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { authenticated: false, setupRequired: true });
});

test("Google login does not start when required server configuration is missing", async () => {
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/auth/google/start"),
    {},
  );
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://orgarank.tech/login?error=not_configured");
});

test("logout rejects cross-origin requests and does not mutate a session", async () => {
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/auth/logout", {
      method: "POST",
      headers: { Origin: "https://attacker.example" },
    }),
    {},
  );
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "invalid_origin" });
});


test("OAuth state cookie is browser-bound and short-lived", () => {
  const cookie = createOAuthStateCookie("random-state");
  assert.match(cookie, /^__Host-orgarank_oauth_state=random-state;/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Max-Age=600/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /SameSite=Lax/);
});

test("OAuth state cookie is cleared after the callback", () => {
  const cookie = clearOAuthStateCookie();
  assert.match(cookie, /^__Host-orgarank_oauth_state=;/);
  assert.match(cookie, /Max-Age=0/);
});


test("OAuth callback rejects a state value not bound to this browser", async () => {
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/auth/google/callback?code=attacker-code&state=attacker-state"),
    {
      DB: {},
      GOOGLE_CLIENT_ID: "client-id",
      GOOGLE_CLIENT_SECRET: "not-used",
      GOOGLE_TOKEN_ENCRYPTION_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      GOOGLE_REDIRECT_URI: "https://orgarank.tech/api/auth/google/callback",
    },
  );
  assert.equal(response.status, 302);
  assert.match(response.headers.get("location"), /error=invalid_state/);
  assert.match(response.headers.get("set-cookie"), /__Host-orgarank_oauth_state=;/);
});

test("Google sign-in requests identity scopes only and does not require token encryption", async () => {
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            first: async () => sql.includes("oauth_start_rate_limits") ? { request_count: 1 } : null,
            run: async () => ({ success: true }),
          };
        },
      };
    },
  };
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/auth/google/start", {
      headers: { "CF-Connecting-IP": "192.0.2.10" },
    }),
    {
      DB: db,
      GOOGLE_CLIENT_ID: "client-id",
      GOOGLE_CLIENT_SECRET: "client-secret",
      GOOGLE_REDIRECT_URI: "https://orgarank.tech/api/auth/google/callback",
    },
  );
  assert.equal(response.status, 302);
  const authorization = new URL(response.headers.get("location"));
  assert.equal(authorization.searchParams.get("scope"), "openid email profile");
  assert.equal(authorization.searchParams.get("prompt"), "select_account");
  assert.equal(authorization.searchParams.has("access_type"), false);
  assert.match(response.headers.get("set-cookie"), /__Host-orgarank_oauth_state=/);
});

test("Google data connection cannot start without an authenticated OrgaRank session", async () => {
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/google/connect/start"),
    { DB: {} },
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
});

test("account sign-in setup does not depend on the analytics token encryption key", async () => {
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/auth/me"),
    {
      DB: {},
      GOOGLE_CLIENT_ID: "client-id",
      GOOGLE_CLIENT_SECRET: "client-secret",
      GOOGLE_REDIRECT_URI: "https://orgarank.tech/api/auth/google/callback",
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { authenticated: false, setupRequired: false });
});

test("Google data consent is a separate authenticated flow with user-bound state", async () => {
  const inserted = [];
  const sessionUser = {
    id: "user-123",
    email: "person@example.com",
    display_name: "Person",
    avatar_url: null,
  };
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            run: async () => {
              if (sql.includes("INSERT INTO oauth_login_states")) inserted.push(values);
              return { success: true };
            },
            first: async () => sql.includes("oauth_start_rate_limits") ? { request_count: 1 } : sql.includes("SELECT u.id, u.email") ? sessionUser : null,
            all: async () => ({ results: [] }),
          };
        },
      };
    },
  };
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/google/connect/start", {
      headers: { Cookie: "__Host-orgarank_session=opaque-token", "CF-Connecting-IP": "192.0.2.13" },
    }),
    {
      DB: db,
      GOOGLE_CLIENT_ID: "client-id",
      GOOGLE_CLIENT_SECRET: "client-secret",
      GOOGLE_REDIRECT_URI: "https://orgarank.tech/api/auth/google/callback",
      GOOGLE_TOKEN_ENCRYPTION_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    },
  );
  assert.equal(response.status, 302);
  const authorization = new URL(response.headers.get("location"));
  assert.equal(
    authorization.searchParams.get("scope"),
    "openid email profile https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly",
  );
  assert.equal(authorization.searchParams.get("access_type"), "offline");
  assert.equal(authorization.searchParams.get("prompt"), "consent select_account");
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0][3], "connect");
  assert.equal(inserted[0][4], "user-123");
});


test("Google analytics report requests daily, query, page and query-page Search Console dimensions", async () => {
  const encryptionKey = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
  const accessCiphertext = await encryptGoogleToken("test-access-token", encryptionKey);
  const connection = {
    user_id: "user-123",
    access_token_ciphertext: accessCiphertext,
    refresh_token_ciphertext: accessCiphertext,
    expires_at: Date.now() + 60 * 60 * 1000,
    scope: "webmasters.readonly analytics.readonly",
    connected_at: "2026-12-23T00:00:00.000Z",
  };
  const dimensions = [];
  const pageRequests = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.includes("searchAnalytics/query")) {
      const request = JSON.parse(init.body || "{}");
      dimensions.push(request.dimensions.join("+"));
      if (request.dimensions[0] === "page") pageRequests.push({ startDate: request.startDate, endDate: request.endDate, rowLimit: request.rowLimit });
      const rows = {
        date: [{ keys: ["20261222"], clicks: 12, impressions: 300, ctr: 0.04, position: 8.5 }],
        query: [{ keys: ["organic search tools"], clicks: 8, impressions: 120, ctr: 8 / 120, position: 5.2 }],
        page: [{ keys: ["https://example.com/seo"], clicks: 8, impressions: 120, ctr: 8 / 120, position: 5.2 }],
        "query+page": [
          { keys: ["organic search tools", "https://example.com/seo"], clicks: 5, impressions: 70, position: 5 },
          { keys: ["organic search tools", "https://example.com/tools"], clicks: 3, impressions: 50, position: 7 },
        ],
      };
      if (request.dimensions[0] === "page" && request.startDate === "2026-10-27") {
        return Response.json({ rows: [{ keys: ["https://example.com/seo"], clicks: 30, impressions: 300, ctr: 0.1, position: 8 }] });
      }
      if (request.dimensions[0] === "query" && request.startDate === "2026-10-27") {
        return Response.json({ rows: [{ keys: ["organic search tools"], clicks: 30, impressions: 300, ctr: 0.1, position: 8 }] });
      }
      return Response.json({ rows: rows[request.dimensions.join("+")] || [] });
    }
    if (url.includes("analyticsdata.googleapis.com")) {
      return Response.json({
        totals: [{ metricValues: [{ value: "40" }, { value: "35" }, { value: "0.7" }, { value: "3" }] }],
        rows: [],
      });
    }
    throw new Error("Unexpected Google API URL");
  };

  const env = {
    GOOGLE_TOKEN_ENCRYPTION_KEY: encryptionKey,
    DB: {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              first: async () => {
                if (sql.includes("FROM google_oauth_connections")) return connection;
                if (sql.includes("provider = 'search_console'")) return { external_id: values[1] };
                if (sql.includes("provider = 'analytics'")) return { external_id: values[1] };
                return null;
              },
            };
          },
        };
      },
    },
  };

  try {
    const report = await getGoogleAnalyticsReport(env, "user-123", {
      siteUrl: "https://example.com/",
      ga4PropertyId: "123456",
      startDate: "2026-11-25",
      endDate: "2026-12-23",
      plan: "developer",
    });
    assert.deepEqual(dimensions.sort(), ["date", "page", "page", "query", "query", "query+page"]);
    assert.deepEqual(pageRequests.find((item) => item.startDate === "2026-10-27"), { startDate: "2026-10-27", endDate: "2026-11-24", rowLimit: 1000 });
    assert.equal(report.searchConsole.queries[0].name, "organic search tools");
    assert.equal(report.searchConsole.queries[0].clicks, 8);
    assert.equal(report.searchConsole.pages[0].name, "https://example.com/seo");
    assert.equal(report.searchConsole.pages[0].impressions, 120);
    assert.equal(report.analytics.sessions, 40);
    assert.equal(report.cannibalization.length, 1);
    assert.equal(report.cannibalization[0].query, "organic search tools");
    assert.equal(report.cannibalization[0].pageCount, 2);
    assert.equal(report.contentDecay.findings.length, 1);
    assert.equal(report.contentDecay.findings[0].previous.impressions, 300);
    assert.equal(report.contentDecay.findings[0].current.impressions, 120);
    assert.equal(report.queryDecay.findings.length, 1);
    assert.equal(report.queryDecay.findings[0].query, "organic search tools");
    assert.equal(report.queryDecay.findings[0].previous.impressions, 300);
    await assert.rejects(() => getGoogleAnalyticsReport(env, "user-123", {
      siteUrl: "https://example.com/",
      ga4PropertyId: "123456",
      startDate: "2026-11-25",
      endDate: "2026-12-23",
      plan: "free",
    }), /plan_report_range_exceeded/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("Google OAuth start is rate-limited per client IP before creating state", async () => {
  let stateWrites = 0;
  let rateLimitSql = "";
  let rateLimitValues = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          if (sql.includes("oauth_start_rate_limits")) {
            rateLimitSql = sql;
            rateLimitValues = values;
          }
          return {
            first: async () => sql.includes("oauth_start_rate_limits") ? null : null,
            run: async () => { if (sql.includes("oauth_login_states")) stateWrites += 1; return { success: true }; },
          };
        },
      };
    },
  };
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/auth/google/start", {
      headers: { "CF-Connecting-IP": "192.0.2.11" },
    }),
    {
      DB: db,
      GOOGLE_CLIENT_ID: "client-id",
      GOOGLE_CLIENT_SECRET: "client-secret",
      GOOGLE_REDIRECT_URI: "https://orgarank.tech/api/auth/google/callback",
    },
  );
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(Number(response.headers.get("retry-after")) > 0);
  assert.deepEqual(await response.json(), {
    error: "rate_limited",
    message: "Too many Google sign-in attempts. Please try again later.",
  });
  assert.match(rateLimitSql, /request_count < \\?/);
  assert.equal(rateLimitValues.length, 3);
  assert.equal(rateLimitValues[2], 20, "the SQL guard must use the configured per-window limit");
  assert.equal(stateWrites, 0, "blocked attempts must not create OAuth state rows");
});

test("Google OAuth start fails closed when the rate-limit store is unavailable", async () => {
  const db = {
    prepare() {
      return { bind() { return { first: async () => { throw new Error("D1 unavailable"); } }; } };
    },
  };
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/auth/google/start", {
      headers: { "CF-Connecting-IP": "192.0.2.12" },
    }),
    {
      DB: db,
      GOOGLE_CLIENT_ID: "client-id",
      GOOGLE_CLIENT_SECRET: "client-secret",
      GOOGLE_REDIRECT_URI: "https://orgarank.tech/api/auth/google/callback",
    },
  );
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "oauth_rate_limit_unavailable" });
});
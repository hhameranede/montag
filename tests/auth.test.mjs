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
    prepare() {
      return { bind() { return { run: async () => ({ success: true }) }; } };
    },
  };
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/auth/google/start"),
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
            first: async () => sql.includes("SELECT u.id, u.email") ? sessionUser : null,
            all: async () => ({ results: [] }),
          };
        },
      };
    },
  };
  const response = await handleAuthRequest(
    new Request("https://orgarank.tech/api/google/connect/start", {
      headers: { Cookie: "__Host-orgarank_session=opaque-token" },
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

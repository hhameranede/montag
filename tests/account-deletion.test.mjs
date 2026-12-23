import test from "node:test";
import assert from "node:assert/strict";
import {
  ensureFreeGrantClaim,
  getGoogleSubjectHash,
  handleAccountDeletionRequest,
} from "../server/account-deletion.js";

test("Google subject abuse key is stable and does not contain the source identifier", async () => {
  const first = await getGoogleSubjectHash("google-subject-123");
  const second = await getGoogleSubjectHash("google-subject-123");
  assert.equal(first, second);
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.equal(first.includes("google-subject-123"), false);
});

test("free grant eligibility is not restored by an account recreation tombstone", async () => {
  const existing = {
    free_grant_claimed_at: null,
    account_deleted_at: "2026-12-23T12:00:00.000Z",
    retention_expires_at: "2028-12-22T12:00:00.000Z",
  };
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            run: async () => ({ success: true }),
            first: async () => sql.includes("SELECT free_grant_claimed_at") ? existing : null,
          };
        },
      };
    },
  };
  const result = await ensureFreeGrantClaim({ DB: db }, "google-subject-123");
  assert.equal(result.freeGrantEligible, false);
});

test("free grant eligibility is created once for a new Google identity", async () => {
  let claim = null;
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            run: async () => {
              if (sql.includes("INSERT OR IGNORE INTO free_grant_claims") && !claim) {
                claim = { free_grant_claimed_at: null, account_deleted_at: null, retention_expires_at: null, values };
              }
              return { success: true };
            },
            first: async () => sql.includes("SELECT free_grant_claimed_at") ? claim : null,
          };
        },
      };
    },
  };
  const result = await ensureFreeGrantClaim({ DB: db }, "google-subject-new");
  assert.equal(result.freeGrantEligible, true);
  assert.ok(claim);
});

test("account deletion rejects cross-origin requests before accessing account data", async () => {
  const response = await handleAccountDeletionRequest(
    new Request("https://orgarank.tech/api/auth/delete-account", {
      method: "POST",
      headers: { Origin: "https://attacker.example", Cookie: "__Host-orgarank_session=token" },
      body: JSON.stringify({ confirmation: "DELETE" }),
    }),
    { DB: {} },
  );
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "invalid_origin" });
});

test("account deletion requires an authenticated session", async () => {
  const response = await handleAccountDeletionRequest(
    new Request("https://orgarank.tech/api/auth/delete-account", {
      method: "POST",
      headers: { Origin: "https://orgarank.tech", "Content-Type": "application/json" },
      body: JSON.stringify({ confirmation: "DELETE" }),
    }),
    { DB: {} },
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "unauthorized" });
});

test("account deletion requires an explicit DELETE confirmation", async () => {
  let accountLookupCount = 0;
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            first: async () => {
              if (sql.includes("FROM sessions s JOIN users")) {
                accountLookupCount += 1;
                return { id: "user-1", google_sub: "google-sub-1" };
              }
              return null;
            },
          };
        },
      };
    },
  };
  const response = await handleAccountDeletionRequest(
    new Request("https://orgarank.tech/api/auth/delete-account", {
      method: "POST",
      headers: { Origin: "https://orgarank.tech", Cookie: "__Host-orgarank_session=opaque-token", "Content-Type": "application/json" },
      body: JSON.stringify({ confirmation: "delete" }),
    }),
    { DB: db },
  );
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "confirmation_required" });
  assert.equal(accountLookupCount, 1);
});

test("account deletion blocks sole-owner shared workspaces", async () => {
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            first: async () => {
              if (sql.includes("FROM sessions s JOIN users")) return { id: "user-1", google_sub: "google-sub-1" };
              if (sql.includes("SELECT wm.workspace_id")) return { workspace_id: "shared-workspace" };
              return null;
            },
          };
        },
      };
    },
  };
  const response = await handleAccountDeletionRequest(
    new Request("https://orgarank.tech/api/auth/delete-account", {
      method: "POST",
      headers: { Origin: "https://orgarank.tech", Cookie: "__Host-orgarank_session=opaque-token", "Content-Type": "application/json" },
      body: JSON.stringify({ confirmation: "DELETE" }),
    }),
    { DB: db },
  );
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), { error: "workspace_transfer_required" });
});

test("account deletion retains a pseudonymous grant record and clears the session cookie", async () => {
  const statements = [];
  const db = {
    prepare(sql) {
      return {
        sql,
        values: [],
        bind(...values) { this.values = values; return this; },
        first: async () => {
          if (sql.includes("FROM sessions s JOIN users")) return { id: "user-1", google_sub: "google-sub-1" };
          return null;
        },
      };
    },
    batch: async (items) => { statements.push(...items); return { success: true }; },
  };
  const response = await handleAccountDeletionRequest(
    new Request("https://orgarank.tech/api/auth/delete-account", {
      method: "POST",
      headers: { Origin: "https://orgarank.tech", Cookie: "__Host-orgarank_session=opaque-token", "Content-Type": "application/json" },
      body: JSON.stringify({ confirmation: "DELETE" }),
    }),
    { DB: db },
  );
  assert.equal(response.status, 200);
  assert.equal((await response.json()).deleted, true);
  assert.match(response.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal(statements.length, 4);
  assert.match(statements[0].sql, /INSERT INTO free_grant_claims/);
  assert.match(statements[0].sql, /account_deleted_at/);
  assert.match(statements[1].sql, /UPDATE plan_usage SET retention_expires_at/);
  assert.match(statements[2].sql, /DELETE FROM workspaces/);
  assert.match(statements[3].sql, /DELETE FROM users/);
});


test("an active account cannot claim the same one-time free allowance twice", async () => {
  const existing = {
    free_grant_claimed_at: "2026-12-23T12:00:00.000Z",
    account_deleted_at: null,
    retention_expires_at: null,
  };
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            run: async () => ({ success: true }),
            first: async () => sql.includes("SELECT free_grant_claimed_at") ? existing : null,
          };
        },
      };
    },
  };
  const result = await ensureFreeGrantClaim({ DB: db }, "google-subject-claimed");
  assert.equal(result.freeGrantEligible, false);
});


test("account deletion clears both the session and pending OAuth state cookies", async () => {
  const db = {
    prepare(sql) {
      return {
        bind() {
          return {
            first: async () => {
              if (sql.includes("FROM sessions s JOIN users")) return { id: "user-1", google_sub: "google-sub-1" };
              return null;
            },
          };
        },
      };
    },
    batch: async () => ({ success: true }),
  };
  const response = await handleAccountDeletionRequest(
    new Request("https://orgarank.tech/api/auth/delete-account", {
      method: "POST",
      headers: {
        Origin: "https://orgarank.tech",
        Cookie: "__Host-orgarank_session=opaque-token; __Host-orgarank_oauth_state=pending-state",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ confirmation: "DELETE" }),
    }),
    { DB: db },
  );
  assert.equal(response.status, 200);
  const cookies = response.headers.get("set-cookie") || "";
  assert.match(cookies, /__Host-orgarank_session=; Path=\/; Max-Age=0/);
  assert.match(cookies, /__Host-orgarank_oauth_state=; Path=\/; Max-Age=0/);
});

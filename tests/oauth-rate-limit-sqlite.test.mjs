import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { handleAuthRequest, sha256Hex } from "../server/auth.js";
import worker from "../worker.js";

const migrationsDirectory = fileURLToPath(new URL("../migrations/", import.meta.url));

function createD1Database() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");
  for (const filename of readdirSync(migrationsDirectory).filter((name) => name.endsWith(".sql")).sort()) {
    sqlite.exec(readFileSync(join(migrationsDirectory, filename), "utf8"));
  }

  return {
    sqlite,
    prepare(sql) {
      return {
        bind(...values) {
          return {
            first: async () => sqlite.prepare(sql).get(...values) ?? null,
            run: async () => sqlite.prepare(sql).run(...values),
            all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
          };
        },
      };
    },
    async batch(statements) {
      return statements.map((statement) => statement.run());
    },
  };
}

function oauthEnv(DB) {
  return {
    DB,
    GOOGLE_CLIENT_ID: "client-id",
    GOOGLE_CLIENT_SECRET: "client-secret",
    GOOGLE_REDIRECT_URI: "https://orgarank.tech/api/auth/google/callback",
    GOOGLE_TOKEN_ENCRYPTION_KEY: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
  };
}

async function startLogin(env, ip) {
  return handleAuthRequest(new Request("https://orgarank.tech/api/auth/google/start", {
    headers: { "CF-Connecting-IP": ip },
  }), env);
}

test("OAuth rate limit executes against SQLite: 20 allowed, 21st blocked, shared across login/connect, then resets", async () => {
  const { sqlite, ...DB } = createD1Database();
  const env = oauthEnv(DB);
  const originalNow = Date.now;
  const windowStart = 1_800_000_000_000;
  Date.now = () => windowStart;

  try {
    const token = "integration-test-session-token";
    const tokenHash = await sha256Hex(token);
    sqlite.prepare(
      `INSERT INTO users (id, google_sub, email, email_verified, display_name, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?, ?)`,
    ).run("user-1", "google-sub-1", "user@example.com", "Test User", new Date(windowStart).toISOString(), new Date(windowStart).toISOString());
    sqlite.prepare(
      `INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(tokenHash, "user-1", new Date(windowStart).toISOString(), windowStart + 86_400_000, new Date(windowStart).toISOString());

    for (let attempt = 1; attempt <= 19; attempt += 1) {
      const response = await startLogin(env, "192.0.2.25");
      assert.equal(response.status, 302, `login attempt ${attempt} should be allowed`);
    }

    const connectResponse = await handleAuthRequest(new Request("https://orgarank.tech/api/google/connect/start", {
      headers: {
        "CF-Connecting-IP": "192.0.2.25",
        Cookie: `__Host-orgarank_session=${encodeURIComponent(token)}`,
      },
    }), env);
    assert.equal(connectResponse.status, 302, "the 20th attempt through Connect must share the Login bucket");

    const blocked = await startLogin(env, "192.0.2.25");
    assert.equal(blocked.status, 429, "the 21st attempt must be rejected");
    assert.ok(Number(blocked.headers.get("retry-after")) > 0);
    assert.equal(sqlite.prepare("SELECT request_count FROM oauth_start_rate_limits").get().request_count, 20);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM oauth_login_states").get().count, 20);

    Date.now = () => windowStart + 10 * 60 * 1000;
    const nextWindow = await startLogin(env, "192.0.2.25");
    assert.equal(nextWindow.status, 302, "the first request in the next fixed window must be allowed");
    assert.equal(sqlite.prepare("SELECT request_count FROM oauth_start_rate_limits").get().request_count, 1);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM oauth_login_states").get().count, 21);
  } finally {
    Date.now = originalNow;
    sqlite.close();
  }
});

test("scheduled OAuth rate-limit cleanup deletes at the 24-hour boundary and retains newer buckets", async () => {
  const { sqlite, ...DB } = createD1Database();
  const originalNow = Date.now;
  const now = 2 * 24 * 60 * 60 * 1000;
  const cutoff = now - 24 * 60 * 60 * 1000;
  Date.now = () => now;

  try {
    sqlite.prepare(
      "INSERT INTO oauth_start_rate_limits (ip_hash, window_start, request_count) VALUES (?, ?, 1)",
    ).run("expired-at-boundary", cutoff);
    sqlite.prepare(
      "INSERT INTO oauth_start_rate_limits (ip_hash, window_start, request_count) VALUES (?, ?, 1)",
    ).run("newer-than-boundary", cutoff + 1);

    await worker.scheduled({}, { DB });

    assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM oauth_start_rate_limits WHERE ip_hash = ?").get("expired-at-boundary").count, 0);
    assert.equal(sqlite.prepare("SELECT COUNT(*) AS count FROM oauth_start_rate_limits WHERE ip_hash = ?").get("newer-than-boundary").count, 1);
  } finally {
    Date.now = originalNow;
    sqlite.close();
  }
});

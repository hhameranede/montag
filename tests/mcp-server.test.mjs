import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { handleMcpRequest, MCP_TOOLS } from "../server/mcp-server.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, "..", "migrations");
const ORIGIN = "https://orgarank.tech";
const encoder = new TextEncoder();

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function createTestD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const files = fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    sqlite.exec(fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }

  function makePrepared(sql, params = []) {
    const bound = params.map((v) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v));
    return {
      bind(...next) {
        return makePrepared(sql, next);
      },
      async first() {
        return sqlite.prepare(sql).get(...bound) ?? null;
      },
      async all() {
        return { results: sqlite.prepare(sql).all(...bound) };
      },
      async run() {
        const info = sqlite.prepare(sql).run(...bound);
        return { success: true, meta: { changes: Number(info.changes ?? 0) } };
      },
    };
  }

  return {
    sqlite,
    env: { DB: { prepare: (sql) => makePrepared(sql) } },
  };
}

async function seedFixture(db) {
  const now = new Date().toISOString();
  const expiresAt = Date.now() + 86_400_000;
  const ownerSession = "sess_owner_token_123";
  const memberSession = "sess_member_token_456";

  db.sqlite.exec(`
    INSERT INTO users (id, google_sub, email, email_verified, display_name, created_at, updated_at)
    VALUES
      ('usr_owner', 'sub_owner', 'owner@acme.test', 1, 'Owner', '${now}', '${now}'),
      ('usr_member', 'sub_member', 'member@acme.test', 1, 'Member', '${now}', '${now}'),
      ('usr_other', 'sub_other', 'other@beta.test', 1, 'Other', '${now}', '${now}');

    INSERT INTO workspaces (id, name, slug, created_at)
    VALUES
      ('ws_acme', 'Acme SEO', 'acme-seo', '${now}'),
      ('ws_beta', 'Beta SEO', 'beta-seo', '${now}');

    INSERT INTO workspace_memberships (id, workspace_id, user_id, role, created_at)
    VALUES
      ('mem_1', 'ws_acme', 'usr_owner', 'owner', '${now}'),
      ('mem_2', 'ws_acme', 'usr_member', 'member', '${now}'),
      ('mem_3', 'ws_beta', 'usr_other', 'owner', '${now}');

    INSERT INTO action_tasks (id, workspace_id, title, target_url, status, priority, assignee_email, comments_json, created_by, created_at, updated_at)
    VALUES ('tsk_other_ws_001', 'ws_beta', 'Secret Beta Task', '/secret', 'open', 'high', '', '[]', 'usr_other', '${now}', '${now}');
  `);

  db.sqlite
    .prepare(
      "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(await sha256Hex(ownerSession), "usr_owner", now, expiresAt, now);
  db.sqlite
    .prepare(
      "INSERT INTO sessions (token_hash, user_id, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?)",
    )
    .run(await sha256Hex(memberSession), "usr_member", now, expiresAt, now);

  return {
    ownerCookie: `__Host-orgarank_session=${ownerSession}`,
    memberCookie: `__Host-orgarank_session=${memberSession}`,
  };
}

function mcpRpc(env, token, body) {
  return handleMcpRequest(
    new Request(`${ORIGIN}/api/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    }),
    env,
  );
}

test("MCP discovery endpoint exposes public protocol metadata without private data", async () => {
  const { env } = createTestD1();
  const res = await handleMcpRequest(new Request(`${ORIGIN}/api/mcp`), env);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.name, "orgarank-mcp");
  assert.equal(data.protocolVersion, "2025-03-26");
  assert.equal(data.capabilities.tools, 20);
  assert.equal(data.capabilities.readTools, 11);
  assert.equal(data.capabilities.writeTools, 9);
  assert.equal(MCP_TOOLS.length, 20);
});

test("MCP rejects unauthenticated, malformed, and cross-origin requests", async () => {
  const db = createTestD1();
  const { ownerCookie } = await seedFixture(db);

  // Unauthenticated MCP POST
  const resNoAuth = await mcpRpc(db.env, null, { jsonrpc: "2.0", id: 1, method: "ping" });
  assert.equal(resNoAuth.status, 401);

  // Invalid token format
  const resBadToken = await mcpRpc(db.env, "or_mcp_invalid", { jsonrpc: "2.0", id: 1, method: "ping" });
  assert.equal(resBadToken.status, 401);

  // Unauthenticated token list
  const resList = await handleMcpRequest(new Request(`${ORIGIN}/api/workspace/mcp-tokens`), db.env);
  assert.equal(resList.status, 401);

  // Cross-origin CSRF rejected on token creation
  const resCsrf = await handleMcpRequest(
    new Request(`${ORIGIN}/api/workspace/mcp-tokens`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil.example",
        Cookie: ownerCookie,
      },
      body: JSON.stringify({ name: "Evil", scopes: ["read"] }),
    }),
    db.env,
  );
  assert.equal(resCsrf.status, 403);
});

test("MCP member role cannot mint tokens; owner token is shown once only and never hashed back", async () => {
  const db = createTestD1();
  const { ownerCookie, memberCookie } = await seedFixture(db);

  const memberRes = await handleMcpRequest(
    new Request(`${ORIGIN}/api/workspace/mcp-tokens`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        Cookie: memberCookie,
      },
      body: JSON.stringify({ name: "Member Key", scopes: ["read"] }),
    }),
    db.env,
  );
  assert.equal(memberRes.status, 403);

  const createRes = await handleMcpRequest(
    new Request(`${ORIGIN}/api/workspace/mcp-tokens`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: ORIGIN,
        Cookie: ownerCookie,
      },
      body: JSON.stringify({ name: "Read Only Agent", scopes: ["read"], expiresDays: 30 }),
    }),
    db.env,
  );
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.match(created.token, /^or_mcp_[a-f0-9]{64}$/);
  assert.equal(created.record.prefix, created.token.slice(0, 15));

  // Listing tokens must NEVER contain plaintext token or token_hash
  const listRes = await handleMcpRequest(
    new Request(`${ORIGIN}/api/workspace/mcp-tokens`, { headers: { Cookie: ownerCookie } }),
    db.env,
  );
  assert.equal(listRes.status, 200);
  const listRaw = await listRes.text();
  assert.equal(listRaw.includes(created.token), false);
  assert.equal(listRaw.includes("token_hash"), false);
});

test("Read-only token supports protocol handshake, read tools, resources, prompts, and blocks writes", async () => {
  const db = createTestD1();
  const { ownerCookie } = await seedFixture(db);

  const createRes = await handleMcpRequest(
    new Request(`${ORIGIN}/api/workspace/mcp-tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: ownerCookie },
      body: JSON.stringify({ name: "Reader", scopes: ["read"] }),
    }),
    db.env,
  );
  const { token } = await createRes.json();

  // initialize
  const initRes = await mcpRpc(db.env, token, { jsonrpc: "2.0", id: 1, method: "initialize" });
  assert.equal(initRes.status, 200);
  const initData = await initRes.json();
  assert.equal(initData.result.protocolVersion, "2025-03-26");

  // notifications/initialized -> 202 empty
  const notifRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    method: "notifications/initialized",
  });
  assert.equal(notifRes.status, 202);

  // tools/list -> 20 tools
  const toolsRes = await mcpRpc(db.env, token, { jsonrpc: "2.0", id: 2, method: "tools/list" });
  const toolsData = await toolsRes.json();
  assert.equal(toolsData.result.tools.length, 20);

  // resources/list & resources/read
  const resList = await mcpRpc(db.env, token, { jsonrpc: "2.0", id: 3, method: "resources/list" });
  const resListData = await resList.json();
  assert.equal(resListData.result.resources.length, 4);

  const resRead = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 4,
    method: "resources/read",
    params: { uri: "orgarank://workspace/overview" },
  });
  const resReadData = await resRead.json();
  const overview = JSON.parse(resReadData.result.contents[0].text);
  assert.equal(overview.counts.tasks, 0); // Isolated from ws_beta

  // prompts/list & prompts/get
  const promptsRes = await mcpRpc(db.env, token, { jsonrpc: "2.0", id: 5, method: "prompts/list" });
  assert.equal((await promptsRes.json()).result.prompts.length, 3);

  const promptGetRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 6,
    method: "prompts/get",
    params: { name: "seo_drop_investigation", arguments: { timeframe: "last 7 days" } },
  });
  assert.match((await promptGetRes.json()).result.messages[0].content.text, /last 7 days/);

  // Read tool: analyze quick wins
  const qwRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 7,
    method: "tools/call",
    params: {
      name: "orgarank_analyze_quick_wins",
      arguments: {
        queries: [{ query: "seo analytics tool", clicks: 12, impressions: 1200, position: 6.4 }],
      },
    },
  });
  const qwPayload = JSON.parse((await qwRes.json()).result.content[0].text);
  assert.equal(qwPayload.matrix.counts.quick_win, 1);

  // Read tool: parse GSC CSV
  const csvRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 8,
    method: "tools/call",
    params: {
      name: "orgarank_parse_gsc_csv",
      arguments: {
        csv: "Top queries,Clicks,Impressions,CTR,Position\norgarank,40,200,20%,1.2",
      },
    },
  });
  const csvPayload = JSON.parse((await csvRes.json()).result.content[0].text);
  assert.equal(csvPayload.ok, true);
  assert.equal(csvPayload.summary.totalClicks, 40);

  // Write tool MUST be blocked for read-only token
  const blockedRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 9,
    method: "tools/call",
    params: { name: "orgarank_create_task", arguments: { title: "Should fail" } },
  });
  const blockedResult = (await blockedRes.json()).result;
  assert.equal(blockedResult.isError, true);
  assert.equal(JSON.parse(blockedResult.content[0].text).error, "insufficient_scope");
});

test("Read+Write token performs full CRUD with tenant isolation, audit logging, and instant revocation", async () => {
  const db = createTestD1();
  const { ownerCookie } = await seedFixture(db);

  const createRes = await handleMcpRequest(
    new Request(`${ORIGIN}/api/workspace/mcp-tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: ownerCookie },
      body: JSON.stringify({ name: "Full Control Agent", scopes: ["read", "write"] }),
    }),
    db.env,
  );
  const { token, record } = await createRes.json();

  // 1. Create task
  const tCreate = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: {
      name: "orgarank_create_task",
      arguments: {
        title: "Refresh pricing page title",
        targetUrl: "https://orgarank.tech/pricing",
        priority: "high",
        assigneeEmail: "seo@acme.test",
      },
    },
  });
  const task = JSON.parse((await tCreate.json()).result.content[0].text).task;
  assert.equal(task.title, "Refresh pricing page title");

  // 2. Update & comment task
  const tUpd = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: { name: "orgarank_update_task", arguments: { id: task.id, status: "in_progress" } },
  });
  assert.equal(JSON.parse((await tUpd.json()).result.content[0].text).status, "in_progress");

  const tCmt = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: {
      name: "orgarank_add_task_comment",
      arguments: { id: task.id, text: "Drafted new meta description." },
    },
  });
  assert.equal(JSON.parse((await tCmt.json()).result.content[0].text).commentCount, 1);

  // 3. Cross-tenant delete MUST fail (task belongs to ws_beta)
  const crossDel = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "orgarank_delete_task", arguments: { id: "tsk_other_ws_001" } },
  });
  assert.equal((await crossDel.json()).result.isError, true);

  // 4. Create annotation, view, schedule, brand terms, and branding (stripping javascript: URL)
  const annRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 5,
    method: "tools/call",
    params: {
      name: "orgarank_create_annotation",
      arguments: { title: "Updated H1", target: "/pricing", category: "title_meta", status: "done" },
    },
  });
  assert.equal(JSON.parse((await annRes.json()).result.content[0].text).annotation.category, "title_meta");

  const brandRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 6,
    method: "tools/call",
    params: {
      name: "orgarank_update_branding",
      arguments: {
        agencyName: "Acme Digital",
        logoUrl: "javascript:alert(1)",
        accentColor: "#244c3c",
      },
    },
  });
  const branding = JSON.parse((await brandRes.json()).result.content[0].text).branding;
  assert.equal(branding.agencyName, "Acme Digital");
  assert.equal(branding.logoUrl, ""); // XSS URL stripped

  const termsRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 7,
    method: "tools/call",
    params: { name: "orgarank_update_brand_terms", arguments: { terms: ["Acme", "acme seo", "acme"] } },
  });
  assert.equal(JSON.parse((await termsRes.json()).result.content[0].text).count, 2);

  const viewRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 8,
    method: "tools/call",
    params: { name: "orgarank_save_view", arguments: { name: "Striking Distance", scope: "queries", filters: { minPos: 4, maxPos: 15 } } },
  });
  assert.equal(JSON.parse((await viewRes.json()).result.content[0].text).view.scope, "queries");

  const schedRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 9,
    method: "tools/call",
    params: {
      name: "orgarank_create_schedule",
      arguments: { label: "Monday AI Digest", frequency: "weekly", recipients: ["boss@acme.test"] },
    },
  });
  assert.equal(JSON.parse((await schedRes.json()).result.content[0].text).schedule.frequency, "weekly");

  // 5. Delete our created task
  const tDel = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 10,
    method: "tools/call",
    params: { name: "orgarank_delete_task", arguments: { id: task.id } },
  });
  assert.equal(JSON.parse((await tDel.json()).result.content[0].text).deleted, true);

  // 6. Audit log must contain mcp.* entries with actor mcp:<prefix>
  const auditRes = await mcpRpc(db.env, token, {
    jsonrpc: "2.0",
    id: 11,
    method: "tools/call",
    params: { name: "orgarank_get_audit_log", arguments: { limit: 20 } },
  });
  const logs = JSON.parse((await auditRes.json()).result.content[0].text).logs;
  const mcpActions = logs.filter((l) => l.actorEmail === `mcp:${record.prefix}`).map((l) => l.action);
  assert.ok(mcpActions.includes("mcp.task_created"));
  assert.ok(mcpActions.includes("mcp.task_deleted"));
  assert.ok(mcpActions.includes("mcp.annotation_created"));
  assert.ok(mcpActions.includes("mcp.branding_updated"));
  assert.ok(mcpActions.includes("mcp.brand_terms_updated"));

  // 7. Revoking token immediately blocks further MCP calls
  const revokeRes = await handleMcpRequest(
    new Request(`${ORIGIN}/api/workspace/mcp-tokens/${record.id}`, {
      method: "DELETE",
      headers: { Origin: ORIGIN, Cookie: ownerCookie },
    }),
    db.env,
  );
  assert.equal(revokeRes.status, 200);

  const afterRevoke = await mcpRpc(db.env, token, { jsonrpc: "2.0", id: 12, method: "ping" });
  assert.equal(afterRevoke.status, 401);
});

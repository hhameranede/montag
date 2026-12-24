#!/usr/bin/env node
/**
 * OrgaRank MCP Stdio-to-HTTP Bridge (Node 22+, zero dependencies)
 * Connects local AI clients (Claude Desktop, Cursor, Windsurf, Cline) to the
 * remote OrgaRank Streamable HTTP MCP server (/api/mcp).
 *
 * Usage:
 *   ORGARANK_MCP_URL="https://orgarank.tech/api/mcp" \
 *   ORGARANK_MCP_TOKEN="or_mcp_..." \
 *   node scripts/orgarank-mcp-bridge.mjs
 */

import readline from "node:readline";

const MCP_URL = process.env.ORGARANK_MCP_URL || "http://localhost:3000/api/mcp";
const MCP_TOKEN = process.env.ORGARANK_MCP_TOKEN || "";

if (!MCP_TOKEN) {
  process.stderr.write(
    "Missing ORGARANK_MCP_TOKEN environment variable. Create a scoped token in OrgaRank Strategy Lab > MCP / AI Control.\n",
  );
  process.exit(1);
}

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

function writeMessage(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    writeMessage({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error" },
    });
    return;
  }

  try {
    const res = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${MCP_TOKEN}`,
      },
      body: JSON.stringify(parsed),
    });

    // Notifications return 202 with empty body
    if (res.status === 202) return;

    const text = await res.text();
    if (!text) return;

    let body;
    try {
      body = JSON.parse(text);
    } catch {
      writeMessage({
        jsonrpc: "2.0",
        id: parsed.id ?? null,
        error: { code: -32603, message: `Unexpected HTTP ${res.status} response from MCP server.` },
      });
      return;
    }

    if (!res.ok && !body.error) {
      writeMessage({
        jsonrpc: "2.0",
        id: parsed.id ?? null,
        error: { code: -32000, message: body.message || `HTTP ${res.status}` },
      });
      return;
    }

    writeMessage(body);
  } catch (err) {
    writeMessage({
      jsonrpc: "2.0",
      id: parsed.id ?? null,
      error: { code: -32603, message: `Bridge fetch failed: ${err?.message || "network error"}` },
    });
  }
});

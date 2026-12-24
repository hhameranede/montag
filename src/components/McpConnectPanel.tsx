import { useEffect, useMemo, useState } from "react";
import {
  CheckCircleIcon,
  CopyIcon,
  LockIcon,
  ShieldCheckIcon,
  SparkIcon,
  TrashIcon,
} from "./Brand";

type McpTokenRecord = {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
};

type McpToolSummary = {
  name: string;
  scope: "read" | "write";
  summary: string;
};

const TOOL_CATALOG: McpToolSummary[] = [
  // 11 Read Tools
  { name: "orgarank_workspace_overview", scope: "read", summary: "Counts, brand terms, alert rules, branding & latest snapshot." },
  { name: "orgarank_list_tasks", scope: "read", summary: "List SEO action tasks filtered by status." },
  { name: "orgarank_list_annotations", scope: "read", summary: "List SEO change log annotations on the timeline." },
  { name: "orgarank_list_watchlist", scope: "read", summary: "List tracked queries and landing pages." },
  { name: "orgarank_list_views", scope: "read", summary: "List saved custom filter views." },
  { name: "orgarank_list_schedules", scope: "read", summary: "List automated email digest schedules." },
  { name: "orgarank_list_snapshots", scope: "read", summary: "List historical report snapshots & health scores." },
  { name: "orgarank_get_branding", scope: "read", summary: "Read white-label agency branding settings." },
  { name: "orgarank_get_audit_log", scope: "read", summary: "Read security & AI/MCP activity audit logs." },
  { name: "orgarank_analyze_quick_wins", scope: "read", summary: "Run 4-quadrant Quick-Win & snippet CTR audit on queries." },
  { name: "orgarank_parse_gsc_csv", scope: "read", summary: "Parse exported Search Console CSV into structured rows." },
  // 9 Write Tools
  { name: "orgarank_create_task", scope: "write", summary: "Create a prioritized SEO action task." },
  { name: "orgarank_update_task", scope: "write", summary: "Update task status, priority, or assignee." },
  { name: "orgarank_add_task_comment", scope: "write", summary: "Append a comment note to an existing task." },
  { name: "orgarank_delete_task", scope: "write", summary: "Delete an action task from the workspace." },
  { name: "orgarank_create_annotation", scope: "write", summary: "Log a title, content, link, or technical change." },
  { name: "orgarank_save_view", scope: "write", summary: "Save a reusable custom filter preset." },
  { name: "orgarank_create_schedule", scope: "write", summary: "Create a weekly, biweekly, or monthly digest schedule." },
  { name: "orgarank_update_branding", scope: "write", summary: "Update white-label agency name, logo, and colors." },
  { name: "orgarank_update_brand_terms", scope: "write", summary: "Replace workspace branded keyword list." },
];

type ClientSnippetTab = "claude" | "cursor" | "curl";

export function McpConnectPanel({
  onToast,
  isSandbox = false,
}: {
  onToast: (msg: string, tone?: "success" | "error" | "info") => void;
  isSandbox?: boolean;
}) {
  const [tokens, setTokens] = useState<McpTokenRecord[]>([]);
  const [endpoint, setEndpoint] = useState(() =>
    typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "https://orgarank.tech/api/mcp",
  );
  const [canManage, setCanManage] = useState(true);
  const [loading, setLoading] = useState(false);

  // Create form
  const [name, setName] = useState("");
  const [allowWrite, setAllowWrite] = useState(false);
  const [expiresDays, setExpiresDays] = useState("90");
  const [creating, setCreating] = useState(false);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);

  // Config snippets & catalog filter
  const [snippetTab, setSnippetTab] = useState<ClientSnippetTab>("claude");
  const [toolFilter, setToolFilter] = useState<"all" | "read" | "write">("all");

  useEffect(() => {
    if (isSandbox) return;
    void loadTokens();
  }, [isSandbox]);

  async function loadTokens() {
    setLoading(true);
    try {
      const res = await fetch("/api/workspace/mcp-tokens");
      if (!res.ok) return;
      const data = (await res.json()) as {
        endpoint?: string;
        canManage?: boolean;
        tokens?: McpTokenRecord[];
      };
      if (data.endpoint) setEndpoint(data.endpoint);
      if (typeof data.canManage === "boolean") setCanManage(data.canManage);
      setTokens(data.tokens || []);
    } catch {
      // Non-blocking
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault();
    if (isSandbox) {
      onToast("Sign in to generate a live workspace MCP token.", "info");
      return;
    }
    const cleanName = name.trim();
    if (!cleanName) return;

    setCreating(true);
    try {
      const scopes = allowWrite ? ["read", "write"] : ["read"];
      const res = await fetch("/api/workspace/mcp-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          scopes,
          expiresDays: expiresDays === "never" ? null : Number(expiresDays),
        }),
      });
      const data = (await res.json()) as {
        token?: string;
        record?: McpTokenRecord;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.token || !data.record) {
        onToast(data.message || "Could not create MCP token.", "error");
        return;
      }
      setRevealedToken(data.token);
      setTokens((prev) => [data.record!, ...prev]);
      setName("");
      onToast("MCP token created. Copy it now — it will not be shown again.", "success");
    } catch {
      onToast("Failed to reach server while creating MCP token.", "error");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevokeToken(tokenId: string) {
    if (isSandbox) return;
    try {
      const res = await fetch(`/api/workspace/mcp-tokens/${tokenId}`, { method: "DELETE" });
      if (!res.ok) {
        onToast("Could not revoke MCP token.", "error");
        return;
      }
      const nowIso = new Date().toISOString();
      setTokens((prev) =>
        prev.map((t) => (t.id === tokenId ? { ...t, revokedAt: nowIso } : t)),
      );
      onToast("MCP token revoked immediately.", "info");
    } catch {
      onToast("Network error while revoking token.", "error");
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} copied to clipboard.`, "success");
    } catch {
      onToast("Copy failed — select and copy manually.", "error");
    }
  }

  const displayToken = revealedToken || "<YOUR_ORGARANK_MCP_TOKEN>";

  const snippets = useMemo<Record<ClientSnippetTab, string>>(
    () => ({
      claude: JSON.stringify(
        {
          mcpServers: {
            orgarank: {
              command: "node",
              args: ["/path/to/scripts/orgarank-mcp-bridge.mjs"],
              env: {
                ORGARANK_MCP_URL: endpoint,
                ORGARANK_MCP_TOKEN: displayToken,
              },
            },
          },
        },
        null,
        2,
      ),
      cursor: JSON.stringify(
        {
          mcpServers: {
            orgarank: {
              url: endpoint,
              headers: {
                Authorization: `Bearer ${displayToken}`,
              },
            },
          },
        },
        null,
        2,
      ),
      curl: `curl -X POST "${endpoint}" \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer ${displayToken}" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`,
    }),
    [endpoint, displayToken],
  );

  const visibleTools = useMemo(
    () =>
      toolFilter === "all"
        ? TOOL_CATALOG
        : TOOL_CATALOG.filter((tool) => tool.scope === toolFilter),
    [toolFilter],
  );

  return (
    <div className="lab-grid mcp-panel-grid">
      {/* Header + Token Creation */}
      <div className="p6-chart-card">
        <div className="p6-chart-head">
          <div>
            <span className="plan-eyebrow">Model Context Protocol · v2025-03-26</span>
            <h4>AI Agent Control &amp; Scoped Tokens</h4>
          </div>
          <SparkIcon />
        </div>
        <p className="muted-copy">
          Connect Claude Desktop, Cursor, or any MCP-compatible AI agent to read SEO data and modify tasks, annotations, views, branding, and schedules under strict audit logging.
        </p>

        <div className="mcp-endpoint-row" dir="ltr">
          <span className="mcp-endpoint-label">Endpoint</span>
          <code>{endpoint}</code>
          <button
            type="button"
            className="button button-light button-xs"
            onClick={() => void copyText(endpoint, "MCP endpoint")}
          >
            <CopyIcon />
            <span>Copy</span>
          </button>
        </div>

        {revealedToken && (
          <div className="mcp-reveal-banner" role="status">
            <div className="mcp-reveal-head">
              <strong>
                <CheckCircleIcon /> Token created — shown once only
              </strong>
              <button
                type="button"
                className="button button-dark button-xs"
                onClick={() => void copyText(revealedToken, "MCP token")}
              >
                <CopyIcon />
                <span>Copy token</span>
              </button>
            </div>
            <code className="mcp-reveal-code" dir="ltr">
              {revealedToken}
            </code>
            <small>
              Store this key securely in your AI client config. Only its SHA-256 hash is saved on the server.
            </small>
          </div>
        )}

        <form className="lab-stack-form mcp-create-form" onSubmit={handleCreateToken}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Token name (e.g. Claude Desktop or Cursor)"
            maxLength={80}
            required
            disabled={!canManage && !isSandbox}
          />
          <div className="lab-two-col">
            <select
              value={allowWrite ? "read_write" : "read"}
              onChange={(e) => setAllowWrite(e.target.value === "read_write")}
              aria-label="Token permissions scope"
            >
              <option value="read">Read only (11 tools)</option>
              <option value="read_write">Read + Write (20 tools)</option>
            </select>
            <select
              value={expiresDays}
              onChange={(e) => setExpiresDays(e.target.value)}
              aria-label="Token expiration"
            >
              <option value="7">Expires in 7 days</option>
              <option value="30">Expires in 30 days</option>
              <option value="90">Expires in 90 days</option>
              <option value="365">Expires in 1 year</option>
              <option value="never">Never expires</option>
            </select>
          </div>
          <button
            type="submit"
            className="button button-dark button-sm"
            disabled={creating || (!canManage && !isSandbox)}
          >
            <LockIcon />
            <span>{creating ? "Generating..." : "Generate scoped MCP token"}</span>
          </button>
        </form>
      </div>

      {/* Quick Connect Config Snippets */}
      <div className="p6-chart-card">
        <div className="p6-chart-head">
          <div>
            <span className="plan-eyebrow">Quick connect</span>
            <h4>Client configuration</h4>
          </div>
          <button
            type="button"
            className="button button-light button-xs"
            onClick={() => void copyText(snippets[snippetTab], "Config snippet")}
          >
            <CopyIcon />
            <span>Copy snippet</span>
          </button>
        </div>

        <div className="mcp-snippet-tabs" role="tablist" aria-label="AI client setup format">
          {(
            [
              { id: "claude", label: "Claude Desktop" },
              { id: "cursor", label: "Cursor / HTTP" },
              { id: "curl", label: "cURL Test" },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={snippetTab === item.id}
              className={`mcp-chip-btn ${snippetTab === item.id ? "is-active" : ""}`}
              onClick={() => setSnippetTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <pre className="mcp-code-block" dir="ltr">
          <code>{snippets[snippetTab]}</code>
        </pre>
        <p className="muted-copy mcp-security-note">
          <ShieldCheckIcon />
          <span>
            Every write action checks scope, stays isolated to your workspace, enforces 60 req/min, and writes to the Audit Log as <code>mcp:&lt;prefix&gt;</code>.
          </span>
        </p>
      </div>

      {/* Active Tokens List */}
      <div className="p6-chart-card lab-span-2">
        <div className="p6-chart-head">
          <div>
            <span className="plan-eyebrow">Access control</span>
            <h4>Workspace MCP tokens</h4>
          </div>
          <span className="p6-mini-badge">
            {tokens.filter((t) => !t.revokedAt).length} active
          </span>
        </div>

        {isSandbox ? (
          <p className="muted-copy">
            Preview mode is active. Sign in to create, inspect, and revoke real workspace MCP tokens.
          </p>
        ) : loading ? (
          <p className="muted-copy">Loading tokens...</p>
        ) : tokens.length === 0 ? (
          <p className="muted-copy">
            No MCP tokens generated yet. Create a scoped token above to connect your AI assistant.
          </p>
        ) : (
          <div className="lab-table-wrap">
            <table className="lab-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Prefix</th>
                  <th>Scope</th>
                  <th>Last Used</th>
                  <th>Status</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {tokens.map((tok) => {
                  const hasWrite = tok.scopes.includes("write");
                  const isRevoked = Boolean(tok.revokedAt);
                  return (
                    <tr key={tok.id} className={isRevoked ? "mcp-row-revoked" : ""}>
                      <td><strong>{tok.name}</strong></td>
                      <td><code dir="ltr">{tok.prefix}…</code></td>
                      <td>
                        <span className={`sev-chip ${hasWrite ? "is-medium" : "is-low"}`}>
                          {hasWrite ? "read + write" : "read"}
                        </span>
                      </td>
                      <td className="muted-copy">
                        {tok.lastUsedAt ? tok.lastUsedAt.slice(0, 16).replace("T", " ") : "Never"}
                      </td>
                      <td>
                        <span className={`status-pill ${isRevoked ? "is-bad" : "is-ok"}`}>
                          {isRevoked ? "Revoked" : "Active"}
                        </span>
                      </td>
                      <td>
                        {!isRevoked && canManage && (
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => void handleRevokeToken(tok.id)}
                            aria-label={`Revoke ${tok.name}`}
                            title="Revoke token"
                          >
                            <TrashIcon />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 20-Tool Catalog */}
      <div className="p6-chart-card lab-span-2">
        <div className="p6-chart-head">
          <div>
            <span className="plan-eyebrow">Capabilities · 4 resources · 3 prompts</span>
            <h4>Available MCP tools ({TOOL_CATALOG.length})</h4>
          </div>
          <div className="mcp-filter-pills">
            {(
              [
                { id: "all", label: "All (20)" },
                { id: "read", label: "Read (11)" },
                { id: "write", label: "Write (9)" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                className={`mcp-chip-btn ${toolFilter === f.id ? "is-active" : ""}`}
                onClick={() => setToolFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mcp-tools-grid" dir="ltr">
          {visibleTools.map((tool) => (
            <article key={tool.name} className="mcp-tool-card">
              <div className="mcp-tool-top">
                <code>{tool.name}</code>
                <span className={`sev-chip ${tool.scope === "write" ? "is-medium" : "is-low"}`}>
                  {tool.scope}
                </span>
              </div>
              <p>{tool.summary}</p>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

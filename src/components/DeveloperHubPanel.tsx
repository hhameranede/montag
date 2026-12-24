import { useMemo, useState } from "react";
import { CopyIcon, SparkIcon } from "./Brand";

const SAMPLE_ENDPOINTS = [
  { method: "GET", path: "/api/mcp", auth: "Public", desc: "MCP protocol discovery & tool counts" },
  { method: "POST", path: "/api/mcp", auth: "Bearer or_mcp_...", desc: "JSON-RPC 2.0 endpoint (20 tools, 4 resources, 3 prompts)" },
  { method: "GET", path: "/api/workspace/goals", auth: "Session", desc: "List quarterly & YoY OKR goals" },
  { method: "POST", path: "/api/workspace/crawl", auth: "Session", desc: "Run SSRF-hardened Sitemap Mini-Crawler" },
  { method: "POST", path: "/api/workspace/watchdog", auth: "Session", desc: "Register URL for Indexation & noindex monitoring" },
  { method: "GET", path: "/api/portal/:slug", auth: "Public / Pass", desc: "White-label password-protected client portal" },
];

const RPC_PRESETS: Record<string, Record<string, unknown>> = {
  "List 20 Tools": { jsonrpc: "2.0", id: 1, method: "tools/list" },
  "Workspace Overview": { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "orgarank_workspace_overview", arguments: {} } },
  "Analyze Quick Wins": {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: {
      name: "orgarank_analyze_quick_wins",
      arguments: { queries: [{ query: "organic seo dashboard", clicks: 24, impressions: 1850, position: 6.2 }] },
    },
  },
  "Read Resource": { jsonrpc: "2.0", id: 4, method: "resources/read", params: { uri: "orgarank://workspace/overview" } },
};

export function DeveloperHubPanel({
  onToast,
}: {
  onToast: (msg: string, tone?: "success" | "error" | "info") => void;
}) {
  const [preset, setPreset] = useState("List 20 Tools");
  const [tokenInput, setTokenInput] = useState("");
  const [responseText, setResponseText] = useState("");
  const [running, setRunning] = useState(false);

  const payload = useMemo(() => JSON.stringify(RPC_PRESETS[preset], null, 2), [preset]);
  const endpoint = typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "https://orgarank.tech/api/mcp";

  async function runPlayground() {
    if (!tokenInput.trim()) {
      onToast("Paste an active MCP Bearer token (or_mcp_...) to run a live call.", "info");
      return;
    }
    setRunning(true);
    try {
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${tokenInput.trim()}`,
        },
        body: payload,
      });
      const text = await res.text();
      setResponseText(`HTTP ${res.status}\n${text}`);
    } catch {
      setResponseText("Network error calling /api/mcp");
    } finally {
      setRunning(false);
    }
  }

  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} copied.`, "success");
    } catch {
      onToast("Could not copy.", "error");
    }
  }

  return (
    <div className="lab-grid mcp-panel-grid" dir="ltr">
      <div className="p6-chart-card">
        <div className="p6-chart-head">
          <div>
            <span className="plan-eyebrow">Developer Hub</span>
            <h4>REST &amp; MCP API Reference</h4>
          </div>
          <SparkIcon />
        </div>
        <div className="devhub-endpoint-list">
          {SAMPLE_ENDPOINTS.map((ep) => (
            <div key={`${ep.method}-${ep.path}`} className="devhub-ep-row">
              <span className={`devhub-method is-${ep.method.toLowerCase()}`}>{ep.method}</span>
              <code>{ep.path}</code>
              <small>{ep.desc}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="p6-chart-card">
        <div className="p6-chart-head">
          <div>
            <span className="plan-eyebrow">Interactive Playground</span>
            <h4>Test {endpoint}</h4>
          </div>
          <button type="button" className="button button-light button-xs" onClick={() => void copy(payload, "JSON-RPC payload")}>
            <CopyIcon />
            <span>Copy</span>
          </button>
        </div>
        <div className="mcp-snippet-tabs">
          {Object.keys(RPC_PRESETS).map((key) => (
            <button
              key={key}
              type="button"
              className={`mcp-chip-btn ${preset === key ? "is-active" : ""}`}
              onClick={() => setPreset(key)}
            >
              {key}
            </button>
          ))}
        </div>
        <pre className="mcp-code-block"><code>{payload}</code></pre>
        <div className="lab-inline-form devhub-try-row">
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Bearer or_mcp_... (stays in memory only)"
          />
          <button type="button" className="button button-dark button-sm" onClick={() => void runPlayground()} disabled={running}>
            {running ? "Running..." : "Send"}
          </button>
        </div>
        {responseText && <pre className="mcp-code-block devhub-response"><code>{responseText}</code></pre>}
      </div>
    </div>
  );
}

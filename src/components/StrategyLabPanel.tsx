import { useEffect, useMemo, useState } from "react";
import {
  auditSnippetOpportunities,
  buildExcelWorkbookXml,
  buildQuickWinMatrix,
  buildRootCauseBreakdown,
  parseGscCsvImport,
  resolveCannibalization,
  type ParsedGscCsv,
} from "../lib/phase6-analytics";
import {
  CheckCircleIcon,
  ClockIcon,
  CreditCardIcon,
  DownloadIcon,
  FileSearchIcon,
  GlobeIcon,
  LinkIcon,
  PulseIcon,
  ShieldCheckIcon,
  SlidersIcon,
  TrashIcon,
} from "./Brand";
import {
  LiveSerpPreview,
  QuickWinMatrixChart,
  WorldDemandChart,
} from "./Phase6Visuals";
import { McpConnectPanel } from "./McpConnectPanel";
import { EnterpriseStudioPanel } from "./EnterpriseStudioPanel";
import { DeveloperHubPanel } from "./DeveloperHubPanel";
import { OnboardingWizard } from "./OnboardingWizard";

type LabTab = "diagnostics" | "enterprise" | "csv" | "speed" | "tasks" | "ops" | "mcp" | "devhub";

type ActionTask = {
  id: string;
  title: string;
  targetUrl: string;
  status: "open" | "in_progress" | "done";
  priority: "high" | "medium" | "low";
  assigneeEmail: string;
  comments: Array<{ id: string; authorEmail: string; text: string; createdAt: string }>;
  updatedAt: string;
};

type SavedView = {
  id: string;
  name: string;
  scope: string;
  filters: Record<string, unknown>;
  createdAt: string;
};

type ScheduleItem = {
  id: string;
  label: string;
  frequency: string;
  dayOfWeek: string;
  recipients: string[];
  enabled: boolean;
};

type AuditLog = {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  createdAt: string;
};

type CwvResult = {
  url: string;
  strategy: string;
  performanceScore: number;
  seoScore: number;
  metrics: { lcp: string; cls: string; inp: string; fcp: string; ttfb: string };
  cached?: boolean;
};

type LinkResult = { url: string; ok: boolean; status: number; error: string; ms: number };

type PaddleStatus = {
  configured: boolean;
  environment: string;
  activePlan: string;
  webhookConfigured: boolean;
  availablePlans: { developer: boolean; pro: boolean };
};

export function StrategyLabPanel({
  report,
  siteUrl,
  onToast,
  onOpenStatCard,
  isSandbox = false,
}: {
  report: Record<string, unknown> | null;
  siteUrl: string;
  onToast: (msg: string, tone?: "success" | "error" | "info") => void;
  onOpenStatCard: () => void;
  isSandbox?: boolean;
}) {
  const [tab, setTab] = useState<LabTab>("diagnostics");
  const [csvText, setCsvText] = useState("");
  const [csvParsed, setCsvParsed] = useState<ParsedGscCsv | null>(null);

  // Speed & Link Check
  const [cwvUrl, setCwvUrl] = useState(siteUrl || "https://orgarank.tech");
  const [cwvStrategy, setCwvStrategy] = useState<"mobile" | "desktop">("mobile");
  const [cwvLoading, setCwvLoading] = useState(false);
  const [cwvResult, setCwvResult] = useState<CwvResult | null>(null);
  const [linkUrlsText, setLinkUrlsText] = useState(siteUrl || "https://orgarank.tech");
  const [linkResults, setLinkResults] = useState<LinkResult[]>([]);
  const [linkLoading, setLinkLoading] = useState(false);

  // Backend Ops State
  const [tasks, setTasks] = useState<ActionTask[]>([]);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskUrl, setTaskUrl] = useState("");
  const [taskPriority, setTaskPriority] = useState<"high" | "medium" | "low">("high");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});

  const [views, setViews] = useState<SavedView[]>([]);
  const [schedules, setSchedules] = useState<ScheduleItem[]>([]);
  const [schedLabel, setSchedLabel] = useState("");
  const [schedFreq, setSchedFreq] = useState<"weekly" | "biweekly" | "monthly">("weekly");
  const [schedRecipients, setSchedRecipients] = useState("");
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [paddleStatus, setPaddleStatus] = useState<PaddleStatus | null>(null);

  useEffect(() => {
    if (siteUrl && cwvUrl === "https://orgarank.tech") setCwvUrl(siteUrl);
  }, [siteUrl, cwvUrl]);

  useEffect(() => {
    if (isSandbox) return;
    void loadOpsData();
  }, [isSandbox]);

  async function loadOpsData() {
    try {
      const [tRes, vRes, sRes, aRes, pRes] = await Promise.all([
        fetch("/api/workspace/tasks"),
        fetch("/api/workspace/views"),
        fetch("/api/workspace/schedules"),
        fetch("/api/workspace/audit-log"),
        fetch("/api/billing/paddle/status"),
      ]);
      if (tRes.ok) {
        const d = (await tRes.json()) as { tasks?: ActionTask[] };
        setTasks(d.tasks || []);
      }
      if (vRes.ok) {
        const d = (await vRes.json()) as { views?: SavedView[] };
        setViews(d.views || []);
      }
      if (sRes.ok) {
        const d = (await sRes.json()) as { schedules?: ScheduleItem[] };
        setSchedules(d.schedules || []);
      }
      if (aRes.ok) {
        const d = (await aRes.json()) as { logs?: AuditLog[] };
        setAuditLogs(d.logs || []);
      }
      if (pRes.ok) {
        const d = (await pRes.json()) as PaddleStatus;
        setPaddleStatus(d);
      }
    } catch {
      // Non-blocking initial load
    }
  }

  const gscQueries = useMemo(() => {
    if (csvParsed?.ok && csvParsed.kind === "queries") return csvParsed.rows;
    const sc = (report as { searchConsole?: { queries?: Array<Record<string, unknown>> } } | null)?.searchConsole;
    return Array.isArray(sc?.queries) ? sc.queries : [];
  }, [report, csvParsed]);

  const matrix = useMemo(() => buildQuickWinMatrix(gscQueries), [gscQueries]);
  const rootCause = useMemo(() => buildRootCauseBreakdown(report), [report]);
  const snippetAudits = useMemo(() => auditSnippetOpportunities(gscQueries), [gscQueries]);
  const cannibalItems = useMemo(() => {
    const raw = (report as { cannibalization?: unknown[] } | null)?.cannibalization;
    return resolveCannibalization(Array.isArray(raw) ? raw : []);
  }, [report]);

  function handleCsvParse(text: string) {
    setCsvText(text);
    const parsed = parseGscCsvImport(text);
    setCsvParsed(parsed);
    if (parsed.ok) {
      onToast(`Imported ${parsed.rows.length} ${parsed.kind} rows from CSV.`, "success");
    } else if (text.trim()) {
      onToast(parsed.error, "error");
    }
  }

  function handleCsvFile(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => handleCsvParse(String(reader.result || ""));
    reader.readAsText(file);
  }

  function handleExcelExport() {
    const sc = (report as { searchConsole?: { current?: Record<string, number>; queries?: Array<Record<string, unknown>>; pages?: Array<Record<string, unknown>> } } | null)?.searchConsole;
    const cur = sc?.current || {};
    const xml = buildExcelWorkbookXml(
      [
        {
          name: "Overview",
          rows: [
            ["Metric", "Value"],
            ["Site", siteUrl || "OrgaRank Export"],
            ["Clicks", Number(cur.clicks || 0)],
            ["Impressions", Number(cur.impressions || 0)],
            ["Average CTR", Number(((cur.ctr || 0) * 100).toFixed(2))],
            ["Average Position", Number((cur.position || 0).toFixed(2))],
          ],
        },
        {
          name: "Queries",
          rows: [
            ["Query", "Clicks", "Impressions", "CTR %", "Position"],
            ...gscQueries.slice(0, 200).map((q) => [
              String((q as { key?: string; query?: string }).key || (q as { query?: string }).query || ""),
              Number((q as { clicks?: number }).clicks || 0),
              Number((q as { impressions?: number }).impressions || 0),
              Number((Number((q as { ctr?: number }).ctr || 0) * 100).toFixed(2)),
              Number(Number((q as { position?: number }).position || 0).toFixed(2)),
            ]),
          ],
        },
        {
          name: "QuickWins",
          rows: [
            ["Query", "Quadrant", "Position", "Potential Clicks"],
            ...matrix.items.slice(0, 100).map((item) => [
              item.label,
              item.quadrant,
              Number(item.position.toFixed(1)),
              item.potentialClicks,
            ]),
          ],
        },
        {
          name: "SnippetAudit",
          rows: [
            ["Query", "Position", "Current CTR %", "Benchmark CTR %", "Lost Clicks", "Suggestion"],
            ...snippetAudits.map((s) => [
              s.query,
              Number(s.position.toFixed(1)),
              Number((s.ctr * 100).toFixed(2)),
              Number((s.benchmarkCtr * 100).toFixed(2)),
              s.lostClicks,
              s.suggestion,
            ]),
          ],
        },
      ],
      `OrgaRank SEO Report - ${siteUrl || "Workspace"}`,
    );
    const blob = new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `orgarank-report-${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
    onToast("Multi-sheet Excel workbook exported.", "success");
  }

  async function runCwvCheck(e: React.FormEvent) {
    e.preventDefault();
    setCwvLoading(true);
    setCwvResult(null);
    try {
      const res = await fetch("/api/workspace/cwv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: cwvUrl.trim(), strategy: cwvStrategy }),
      });
      const data = (await res.json()) as CwvResult & { message?: string; error?: string };
      if (!res.ok) {
        onToast(data.message || "Could not fetch Core Web Vitals right now.", "error");
        return;
      }
      setCwvResult(data);
      onToast(`Core Web Vitals score: ${data.performanceScore}/100`, "success");
    } catch {
      onToast("Speed check failed due to a network issue.", "error");
    } finally {
      setCwvLoading(false);
    }
  }

  async function runLinkHealthCheck(e: React.FormEvent) {
    e.preventDefault();
    const urls = linkUrlsText
      .split(/[\n,]+/)
      .map((u) => u.trim())
      .filter(Boolean)
      .slice(0, 8);
    if (!urls.length) return;
    setLinkLoading(true);
    try {
      const res = await fetch("/api/workspace/link-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls }),
      });
      const data = (await res.json()) as { results?: LinkResult[] };
      if (!res.ok) {
        onToast("Link check failed. Ensure valid HTTPS public URLs.", "error");
        return;
      }
      setLinkResults(data.results || []);
      onToast(`Checked ${urls.length} URL(s).`, "info");
    } catch {
      onToast("Link check request failed.", "error");
    } finally {
      setLinkLoading(false);
    }
  }

  async function createTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const res = await fetch("/api/workspace/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: taskTitle.trim(), targetUrl: taskUrl.trim(), priority: taskPriority, assigneeEmail: taskAssignee.trim() }),
    });
    if (!res.ok) {
      onToast("Could not create action task.", "error");
      return;
    }
    const data = (await res.json()) as { task: ActionTask };
    setTasks((prev) => [data.task, ...prev]);
    setTaskTitle("");
    setTaskUrl("");
    setTaskAssignee("");
    onToast("Action task created.", "success");
  }

  async function updateTaskStatus(taskId: string, status: ActionTask["status"]) {
    const res = await fetch(`/api/workspace/tasks/${taskId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (!res.ok) return;
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status } : t)));
  }

  async function addTaskComment(taskId: string) {
    const text = (commentDrafts[taskId] || "").trim();
    if (!text) return;
    const res = await fetch(`/api/workspace/tasks/${taskId}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { comments: ActionTask["comments"] };
    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, comments: data.comments } : t)));
    setCommentDrafts((prev) => ({ ...prev, [taskId]: "" }));
  }

  async function deleteTask(taskId: string) {
    const res = await fetch(`/api/workspace/tasks/${taskId}`, { method: "DELETE" });
    if (!res.ok) return;
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  }

  async function deleteView(viewId: string) {
    const res = await fetch(`/api/workspace/views/${viewId}`, { method: "DELETE" });
    if (!res.ok) return;
    setViews((prev) => prev.filter((v) => v.id !== viewId));
  }

  async function createSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!schedLabel.trim()) return;
    const res = await fetch("/api/workspace/schedules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: schedLabel.trim(), frequency: schedFreq, recipients: schedRecipients }),
    });
    if (!res.ok) {
      onToast("Could not save scheduled report.", "error");
      return;
    }
    const data = (await res.json()) as { schedule: ScheduleItem };
    setSchedules((prev) => [data.schedule, ...prev]);
    setSchedLabel("");
    setSchedRecipients("");
    onToast("Report schedule saved.", "success");
  }

  async function deleteSchedule(id: string) {
    const res = await fetch(`/api/workspace/schedules/${id}`, { method: "DELETE" });
    if (!res.ok) return;
    setSchedules((prev) => prev.filter((s) => s.id !== id));
  }

  async function startPaddleCheckout(plan: "developer" | "pro") {
    const res = await fetch("/api/billing/paddle/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan }),
    });
    const data = (await res.json()) as { checkoutUrl?: string; message?: string };
    if (!res.ok) {
      onToast(data.message || "Paddle Billing keys are not configured yet.", "info");
      return;
    }
    if (data.checkoutUrl) {
      window.location.assign(data.checkoutUrl);
    }
  }

  return (
    <section className="lab-shell">
      <div className="lab-top-header">
        <div>
          <span className="plan-eyebrow">Phase 6 suite</span>
          <h2>Strategy Lab &amp; Operations</h2>
          <p className="muted-copy">
            Quick-win prioritization, snippet audits, CSV import, multi-sheet Excel exports, Core Web Vitals, tasks, and Paddle billing.
          </p>
        </div>
        <div className="lab-header-actions">
          <button type="button" className="button button-light button-sm" onClick={onOpenStatCard}>
            <GlobeIcon />
            <span>Stat card</span>
          </button>
          <button type="button" className="button button-dark button-sm" onClick={handleExcelExport}>
            <DownloadIcon />
            <span>Export Excel (.xls)</span>
          </button>
        </div>
      </div>

      <OnboardingWizard
        isSandbox={isSandbox}
        onNavigateTab={(next) => setTab(next)}
      />

      <div className="lab-tabs" role="tablist" aria-label="Strategy Lab modules">
        {[
          { id: "diagnostics", label: "Diagnostics & SERP" },
          { id: "enterprise", label: "Enterprise Suite" },
          { id: "csv", label: "CSV Importer" },
          { id: "speed", label: "Speed & Links" },
          { id: "tasks", label: "Tasks & Comments" },
          { id: "ops", label: "Views, Schedules & Billing" },
          { id: "mcp", label: "MCP / AI Control" },
          { id: "devhub", label: "API & MCP Hub" },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            className={`lab-tab-btn ${tab === item.id ? "is-active" : ""}`}
            onClick={() => setTab(item.id as LabTab)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "diagnostics" && (
        <div className="lab-grid">
          <QuickWinMatrixChart items={matrix.items} />
          <WorldDemandChart countries={rootCause.countries} />
          <LiveSerpPreview initialUrl={siteUrl || "https://orgarank.tech/guides/organic-seo"} />

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Root-cause breakdown</span>
                <h4>Directory &amp; device impact</h4>
              </div>
            </div>
            <div className="root-cause-cols">
              <div>
                <h5>Top directories</h5>
                {rootCause.directories.length === 0 ? (
                  <p className="muted-copy">No page data loaded yet.</p>
                ) : (
                  rootCause.directories.slice(0, 5).map((d) => (
                    <div key={d.label} className="rc-row">
                      <code>{d.label}</code>
                      <span>{d.clicks.toLocaleString("en-US")} clicks</span>
                    </div>
                  ))
                )}
              </div>
              <div>
                <h5>Devices</h5>
                {rootCause.devices.length === 0 ? (
                  <p className="muted-copy">No device split yet.</p>
                ) : (
                  rootCause.devices.map((d) => (
                    <div key={d.label} className="rc-row">
                      <strong>{d.label}</strong>
                      <span>{d.clicks.toLocaleString("en-US")} clicks</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="p6-chart-card lab-span-2">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Snippet CTR audit</span>
                <h4>Under-performing search titles</h4>
              </div>
              <span className="p6-mini-badge">{snippetAudits.length} flagged</span>
            </div>
            {snippetAudits.length === 0 ? (
              <p className="muted-copy">Connect Search Console or import a CSV in the next tab to run snippet audits.</p>
            ) : (
              <div className="lab-table-wrap">
                <table className="lab-table">
                  <thead>
                    <tr>
                      <th>Query</th>
                      <th>Pos</th>
                      <th>CTR vs Target</th>
                      <th>Est. Lost Clicks</th>
                      <th>Recommendation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {snippetAudits.slice(0, 8).map((row) => (
                      <tr key={row.query}>
                        <td><strong>{row.query}</strong></td>
                        <td>#{row.position.toFixed(1)}</td>
                        <td>{(row.ctr * 100).toFixed(1)}% / {(row.benchmarkCtr * 100).toFixed(1)}%</td>
                        <td><span className={`sev-chip is-${row.severity}`}>+{row.lostClicks}</span></td>
                        <td className="muted-copy">{row.suggestion}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {cannibalItems.length > 0 && (
            <div className="p6-chart-card lab-span-2">
              <div className="p6-chart-head">
                <div>
                  <span className="plan-eyebrow">Cannibalization resolver</span>
                  <h4>Winning-page recommendations</h4>
                </div>
              </div>
              <div className="cannibal-grid">
                {cannibalItems.map((c) => (
                  <article key={c.query} className="cannibal-card">
                    <strong>{c.query}</strong>
                    <small>Winner: <code>{c.winnerUrl}</code> (Pos #{c.winnerPosition.toFixed(1)})</small>
                    <p>{c.recommendation}</p>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "csv" && (
        <div className="p6-chart-card">
          <div className="p6-chart-head">
            <div>
              <span className="plan-eyebrow">Works offline / before OAuth</span>
              <h4>Manual Google Search Console CSV importer</h4>
            </div>
            <FileSearchIcon />
          </div>
          <p className="muted-copy">
            Upload or paste an exported GSC CSV (<code>Top queries, Clicks, Impressions, CTR, Position</code>) to power the Quick-Win Matrix, Snippet Audit, and Excel export instantly.
          </p>
          <div className="csv-dropzone">
            <input type="file" accept=".csv,text/csv" onChange={(e) => handleCsvFile(e.target.files?.[0])} />
            <span>Choose a .csv file exported from Search Console, or paste rows below.</span>
          </div>
          <textarea
            className="csv-textarea"
            rows={7}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder={"Top queries,Clicks,Impressions,CTR,Position\norganic seo tool,120,4200,2.86%,6.2\nsearch console dashboard,85,2900,2.93%,8.4"}
          />
          <div className="csv-actions">
            <button type="button" className="button button-dark" onClick={() => handleCsvParse(csvText)}>
              Parse &amp; analyze CSV
            </button>
            {csvParsed?.ok && csvParsed.summary && (
              <span className="csv-summary-chip">
                <CheckCircleIcon />
                {csvParsed.summary.rowCount} {csvParsed.kind} · {csvParsed.summary.totalClicks.toLocaleString("en-US")} clicks · Avg #{csvParsed.summary.avgPosition.toFixed(1)}
              </span>
            )}
          </div>
        </div>
      )}

      {tab === "speed" && (
        <div className="lab-grid">
          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Core Web Vitals</span>
                <h4>PageSpeed Insights live test</h4>
              </div>
              <PulseIcon />
            </div>
            <form className="lab-inline-form" onSubmit={runCwvCheck}>
              <input value={cwvUrl} onChange={(e) => setCwvUrl(e.target.value)} placeholder="https://yourdomain.com" required />
              <select value={cwvStrategy} onChange={(e) => setCwvStrategy(e.target.value as "mobile" | "desktop")}>
                <option value="mobile">Mobile</option>
                <option value="desktop">Desktop</option>
              </select>
              <button type="submit" className="button button-dark" disabled={cwvLoading}>
                {cwvLoading ? "Testing..." : "Run check"}
              </button>
            </form>
            {cwvResult && (
              <div className="cwv-result-grid">
                <div className="cwv-score-box">
                  <strong>{cwvResult.performanceScore}</strong>
                  <span>Performance</span>
                </div>
                <div className="cwv-score-box">
                  <strong>{cwvResult.seoScore}</strong>
                  <span>SEO</span>
                </div>
                <div className="cwv-metrics-list">
                  <span>LCP: <b>{cwvResult.metrics.lcp}</b></span>
                  <span>CLS: <b>{cwvResult.metrics.cls}</b></span>
                  <span>INP/TBT: <b>{cwvResult.metrics.inp}</b></span>
                  <span>FCP: <b>{cwvResult.metrics.fcp}</b></span>
                  <span>TTFB: <b>{cwvResult.metrics.ttfb}</b></span>
                </div>
              </div>
            )}
          </div>

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">HTTP status health</span>
                <h4>Public HTTPS link checker</h4>
              </div>
              <LinkIcon />
            </div>
            <form onSubmit={runLinkHealthCheck} className="lab-stack-form">
              <textarea
                rows={4}
                value={linkUrlsText}
                onChange={(e) => setLinkUrlsText(e.target.value)}
                placeholder="One HTTPS URL per line (max 8)..."
              />
              <button type="submit" className="button button-dark" disabled={linkLoading}>
                {linkLoading ? "Checking..." : "Check URL status"}
              </button>
            </form>
            {linkResults.length > 0 && (
              <div className="link-check-list">
                {linkResults.map((r) => (
                  <div key={r.url} className="link-check-row">
                    <code>{r.url}</code>
                    <span className={`status-pill ${r.ok ? "is-ok" : "is-bad"}`}>
                      {r.status || r.error} · {r.ms}ms
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "tasks" && (
        <div className="p6-chart-card">
          <div className="p6-chart-head">
            <div>
              <span className="plan-eyebrow">Workflow</span>
              <h4>Action tasks, assignees &amp; comments</h4>
            </div>
          </div>
          <form className="task-create-form" onSubmit={createTask}>
            <input value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Fix title tag on /pricing" required />
            <input value={taskUrl} onChange={(e) => setTaskUrl(e.target.value)} placeholder="Target URL (optional)" />
            <input value={taskAssignee} onChange={(e) => setTaskAssignee(e.target.value)} placeholder="Assignee email" type="email" />
            <select value={taskPriority} onChange={(e) => setTaskPriority(e.target.value as "high" | "medium" | "low")}>
              <option value="high">High priority</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
            <button type="submit" className="button button-dark">Add task</button>
          </form>

          <div className="tasks-list">
            {tasks.length === 0 ? (
              <p className="muted-copy">No action tasks yet. Turn any SEO opportunity into an assigned task above.</p>
            ) : (
              tasks.map((task) => (
                <article key={task.id} className="task-item-card">
                  <div className="task-item-head">
                    <div>
                      <span className={`sev-chip is-${task.priority}`}>{task.priority}</span>
                      <strong>{task.title}</strong>
                      {task.assigneeEmail && <small className="muted-copy">→ {task.assigneeEmail}</small>}
                    </div>
                    <div className="task-item-actions">
                      <select
                        value={task.status}
                        onChange={(e) => void updateTaskStatus(task.id, e.target.value as ActionTask["status"])}
                        aria-label="Task status"
                      >
                        <option value="open">Open</option>
                        <option value="in_progress">In progress</option>
                        <option value="done">Done</option>
                      </select>
                      <button type="button" className="icon-btn" onClick={() => void deleteTask(task.id)} aria-label="Delete task">
                        <TrashIcon />
                      </button>
                    </div>
                  </div>
                  {task.comments.length > 0 && (
                    <div className="task-comments">
                      {task.comments.map((c) => (
                        <div key={c.id} className="task-comment-line">
                          <b>{c.authorEmail.split("@")[0]}:</b> {c.text}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="task-comment-add">
                    <input
                      value={commentDrafts[task.id] || ""}
                      onChange={(e) => setCommentDrafts((prev) => ({ ...prev, [task.id]: e.target.value }))}
                      placeholder="Write a comment..."
                    />
                    <button type="button" className="button button-light button-xs" onClick={() => void addTaskComment(task.id)}>
                      Comment
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {tab === "ops" && (
        <div className="lab-grid">
          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Saved filters</span>
                <h4>Custom views</h4>
              </div>
              <SlidersIcon />
            </div>
            {views.length === 0 ? (
              <p className="muted-copy">Use the filter chip bar in Queries to save reusable custom views here.</p>
            ) : (
              <div className="ops-list">
                {views.map((v) => (
                  <div key={v.id} className="ops-row">
                    <div>
                      <strong>{v.name}</strong>
                      <small className="muted-copy">Scope: {v.scope}</small>
                    </div>
                    <button type="button" className="icon-btn" onClick={() => void deleteView(v.id)} aria-label="Delete view">
                      <TrashIcon />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Automation</span>
                <h4>Scheduled reports</h4>
              </div>
              <ClockIcon />
            </div>
            <form className="lab-stack-form" onSubmit={createSchedule}>
              <input value={schedLabel} onChange={(e) => setSchedLabel(e.target.value)} placeholder="Monday Executive Digest" required />
              <div className="lab-two-col">
                <select value={schedFreq} onChange={(e) => setSchedFreq(e.target.value as "weekly" | "biweekly" | "monthly")}>
                  <option value="weekly">Weekly</option>
                  <option value="biweekly">Bi-weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
                <input value={schedRecipients} onChange={(e) => setSchedRecipients(e.target.value)} placeholder="client@company.com" />
              </div>
              <button type="submit" className="button button-dark button-sm">Save schedule</button>
            </form>
            <div className="ops-list">
              {schedules.map((s) => (
                <div key={s.id} className="ops-row">
                  <div>
                    <strong>{s.label}</strong>
                    <small className="muted-copy">{s.frequency} · {s.recipients.length} recipient(s)</small>
                  </div>
                  <button type="button" className="icon-btn" onClick={() => void deleteSchedule(s.id)} aria-label="Delete schedule">
                    <TrashIcon />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Paddle Billing v1</span>
                <h4>Subscription checkout</h4>
              </div>
              <CreditCardIcon />
            </div>
            <p className="muted-copy">
              Active plan: <strong>{paddleStatus?.activePlan || "free"}</strong> · Environment: <code>{paddleStatus?.environment || "sandbox"}</code>
            </p>
            <div className="paddle-status-line">
              <span className={`status-pill ${paddleStatus?.configured ? "is-ok" : "is-warn"}`}>
                {paddleStatus?.configured ? "Paddle API configured" : "Awaiting server Paddle keys"}
              </span>
              <span className={`status-pill ${paddleStatus?.webhookConfigured ? "is-ok" : "is-warn"}`}>
                {paddleStatus?.webhookConfigured ? "Webhook HMAC active" : "Webhook secret unset"}
              </span>
            </div>
            <div className="paddle-btn-row">
              <button type="button" className="button button-light button-sm" onClick={() => void startPaddleCheckout("developer")}>
                Upgrade Developer
              </button>
              <button type="button" className="button button-dark button-sm" onClick={() => void startPaddleCheckout("pro")}>
                Upgrade Pro
              </button>
            </div>
          </div>

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Security</span>
                <h4>Workspace audit log</h4>
              </div>
              <ShieldCheckIcon />
            </div>
            {auditLogs.length === 0 ? (
              <p className="muted-copy">Actions inside your workspace are recorded here automatically.</p>
            ) : (
              <div className="audit-list">
                {auditLogs.slice(0, 12).map((log) => (
                  <div key={log.id} className="audit-row">
                    <code>{log.action}</code>
                    <span>{log.actorEmail}</span>
                    <small>{log.createdAt.slice(0, 16).replace("T", " ")}</small>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === "mcp" && <McpConnectPanel onToast={onToast} isSandbox={isSandbox} />}

      {tab === "enterprise" && (
        <EnterpriseStudioPanel report={report} siteUrl={siteUrl} onToast={onToast} isSandbox={isSandbox} />
      )}

      {tab === "devhub" && <DeveloperHubPanel onToast={onToast} />}
    </section>
  );
}

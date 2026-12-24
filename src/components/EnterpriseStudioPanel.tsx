import { useEffect, useMemo, useState } from "react";
import {
  buildSafeCsv,
  calculateSeoRoi,
  clusterKeywords,
  correlateUpdatesWithTrends,
  diagnoseTrafficDrop,
  generateContentBrief,
  generateSchemaJsonLd,
  generateTitleMetaVariants,
  GOOGLE_ALGORITHM_UPDATES,
  validateSchemaJsonLd,
} from "../lib/enterprise-analytics";
import {
  CheckCircleIcon,
  CopyIcon,
  DownloadIcon,
  GlobeIcon,
  LockIcon,
  MaximizeIcon,
  PrinterIcon,
  PulseIcon,
  ShieldCheckIcon,
  SparkIcon,
  TrashIcon,
} from "./Brand";
import { ExecutiveDeckModal, type DeckGoal } from "./ExecutiveDeckModal";
import { LiveTvMode } from "./LiveTvMode";

type EntSubTab = "intelligence" | "growth" | "radar" | "technical" | "agency";

type PortalItem = {
  id: string;
  slug: string;
  url: string;
  title: string;
  siteLabel: string;
  customDomain: string;
  brandName: string;
  hasPassword: boolean;
  viewCount: number;
  revokedAt: string | null;
};

type WatchdogItem = {
  id: string;
  url: string;
  label: string;
  lastStatus: number | null;
  isIndexed: boolean | null;
  hasNoindex: boolean;
  canonicalUrl: string;
  titleTag: string;
  lastCheckedAt: string | null;
};

type CrawlPage = {
  url: string;
  status: number;
  ms: number;
  title: string;
  hasNoindex: boolean;
  issues: string[];
};

const SAMPLE_QUERIES = [
  { key: "organic seo dashboard", clicks: 68, impressions: 2450, position: 6.2 },
  { key: "seo analytics dashboard tool", clicks: 41, impressions: 1820, position: 7.4 },
  { key: "search console dashboard template", clicks: 29, impressions: 1390, position: 8.1 },
  { key: "seo cannibalization checker", clicks: 35, impressions: 1620, position: 5.8 },
  { key: "how to fix keyword cannibalization", clicks: 22, impressions: 1210, position: 9.3 },
  { key: "agency seo reporting pdf", clicks: 18, impressions: 980, position: 10.6 },
  { key: "white label seo report portal", clicks: 15, impressions: 740, position: 11.2 },
];

export function EnterpriseStudioPanel({
  report,
  siteUrl,
  onToast,
  isSandbox = false,
}: {
  report: Record<string, unknown> | null;
  siteUrl: string;
  onToast: (msg: string, tone?: "success" | "error" | "info") => void;
  isSandbox?: boolean;
}) {
  const [subTab, setSubTab] = useState<EntSubTab>("intelligence");
  const [deckOpen, setDeckOpen] = useState(false);
  const [tvOpen, setTvOpen] = useState(false);

  // Intelligence inputs
  const [briefQuery, setBriefQuery] = useState("organic seo dashboard");
  const [brandLabel, setBrandLabel] = useState("OrgaRank");

  // ROI inputs
  const [roiConvRate, setRoiConvRate] = useState(2.8);
  const [roiAov, setRoiAov] = useState(140);
  const [roiCloseRate, setRoiCloseRate] = useState(65);
  const [roiMonthlyCost, setRoiMonthlyCost] = useState(800);

  // Goals (OKR)
  const [goals, setGoals] = useState<DeckGoal[]>([]);
  const [goalLabel, setGoalLabel] = useState("");
  const [goalMetric, setGoalMetric] = useState("clicks");
  const [goalTarget, setGoalTarget] = useState("5000");
  const [goalCurrent, setGoalCurrent] = useState("1850");
  const [goalPeriod, setGoalPeriod] = useState("Q1 2027");
  const [goalYoy, setGoalYoy] = useState("32");

  // Crawler
  const [sitemapUrl, setSitemapUrl] = useState("https://orgarank.tech/sitemap.xml");
  const [crawling, setCrawling] = useState(false);
  const [crawlPages, setCrawlPages] = useState<CrawlPage[]>([]);

  // Watchdog
  const [watchUrl, setWatchUrl] = useState("");
  const [watchLabel, setWatchLabel] = useState("");
  const [watchItems, setWatchItems] = useState<WatchdogItem[]>([]);

  // Schema Studio
  const [schemaType, setSchemaType] = useState<"Article" | "FAQPage" | "Product" | "LocalBusiness">("FAQPage");
  const [schemaName, setSchemaName] = useState("OrgaRank Pro SEO Suite");
  const [schemaDesc, setSchemaDesc] = useState("Organic search intelligence, MCP AI control, and client reporting.");
  const [schemaPrice, setSchemaPrice] = useState("29");
  const [schemaEditor, setSchemaEditor] = useState(() =>
    generateSchemaJsonLd("FAQPage", {
      faqs: [{ q: "What is OrgaRank?", a: "A Search Console & GA4 intelligence workspace with built-in MCP control." }],
    }),
  );

  // Agency Portals & Sheets
  const [portals, setPortals] = useState<PortalItem[]>([]);
  const [portalTitle, setPortalTitle] = useState("");
  const [portalPassword, setPortalPassword] = useState("");
  const [portalDomain, setPortalDomain] = useState("");
  const [portalBrand, setPortalBrand] = useState("");
  const [sheetUrl, setSheetUrl] = useState("");
  const [sheetTab, setSheetTab] = useState("OrgaRank_Data");
  const [sheetFreq, setSheetFreq] = useState("daily");

  useEffect(() => {
    if (isSandbox) {
      setGoals([
        { id: "sample_g1", label: "Grow non-branded organic clicks", metric: "clicks", targetValue: 12000, currentValue: 7450, periodLabel: "Q1 2027", yoyDeltaPct: 38 },
        { id: "sample_g2", label: "Reach top-5 on core cluster", metric: "position", targetValue: 5, currentValue: 6.8, periodLabel: "Q1 2027", yoyDeltaPct: 19 },
      ]);
      return;
    }
    void Promise.all([
      fetch("/api/workspace/goals").then((r) => (r.ok ? r.json() : null)).then((d: { goals?: DeckGoal[] } | null) => d?.goals && setGoals(d.goals)),
      fetch("/api/workspace/portals").then((r) => (r.ok ? r.json() : null)).then((d: { portals?: PortalItem[] } | null) => d?.portals && setPortals(d.portals)),
      fetch("/api/workspace/watchdog").then((r) => (r.ok ? r.json() : null)).then((d: { items?: WatchdogItem[] } | null) => d?.items && setWatchItems(d.items)),
      fetch("/api/workspace/sheets-sync").then((r) => (r.ok ? r.json() : null)).then((d: { config?: { spreadsheetUrl?: string; sheetTab?: string; syncFrequency?: string } } | null) => {
        if (d?.config) {
          setSheetUrl(d.config.spreadsheetUrl || "");
          setSheetTab(d.config.sheetTab || "OrgaRank_Data");
          setSheetFreq(d.config.syncFrequency || "daily");
        }
      }),
    ]).catch(() => {});
  }, [isSandbox]);

  const activeQueries = useMemo<Array<Record<string, unknown>>>(() => {
    const sc = (report as { searchConsole?: { queries?: Array<Record<string, unknown>> } } | null)?.searchConsole;
    return Array.isArray(sc?.queries) && sc.queries.length > 0 ? sc.queries : SAMPLE_QUERIES;
  }, [report]);

  const effectiveReport = useMemo(() => {
    if (report) return report;
    return {
      searchConsole: {
        current: { clicks: 2840, impressions: 68400, ctr: 0.0415, position: 7.4 },
        previous: { clicks: 3420, impressions: 69900, ctr: 0.0489, position: 6.1 },
        queries: SAMPLE_QUERIES,
        daily: [],
      },
    };
  }, [report]);

  const diagnosis = useMemo(() => diagnoseTrafficDrop(effectiveReport), [effectiveReport]);
  const variants = useMemo(() => generateTitleMetaVariants(briefQuery, 0.021, 7.2, brandLabel), [briefQuery, brandLabel]);
  const brief = useMemo(
    () => generateContentBrief(briefQuery, activeQueries.map((q) => String(q.key || q.query || "")), siteUrl ? `${siteUrl}/guides` : ""),
    [briefQuery, activeQueries, siteUrl],
  );
  const clusters = useMemo(() => clusterKeywords(activeQueries), [activeQueries]);
  const totalCurrentClicks = useMemo(
    () => Number((effectiveReport as { searchConsole?: { current?: { clicks?: number } } }).searchConsole?.current?.clicks || 2840),
    [effectiveReport],
  );
  const roi = useMemo(
    () =>
      calculateSeoRoi({
        currentClicks: totalCurrentClicks,
        potentialClicks: Math.round(totalCurrentClicks * 0.45),
        conversionRatePct: roiConvRate,
        avgOrderValue: roiAov,
        closeRatePct: roiCloseRate,
        monthlyCost: roiMonthlyCost,
      }),
    [totalCurrentClicks, roiConvRate, roiAov, roiCloseRate, roiMonthlyCost],
  );
  const radarMatches = useMemo(() => {
    const daily = ((effectiveReport as { searchConsole?: { daily?: Array<Record<string, unknown>> } }).searchConsole?.daily) || [];
    return correlateUpdatesWithTrends(daily);
  }, [effectiveReport]);

  const schemaValidation = useMemo(() => validateSchemaJsonLd(schemaEditor), [schemaEditor]);

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${label} copied.`, "success");
    } catch {
      onToast("Copy failed.", "error");
    }
  }

  function rebuildSchema(nextType: "Article" | "FAQPage" | "Product" | "LocalBusiness") {
    setSchemaType(nextType);
    setSchemaEditor(
      generateSchemaJsonLd(nextType, {
        name: schemaName,
        description: schemaDesc,
        url: siteUrl || "https://orgarank.tech",
        price: Number(schemaPrice) || 29,
        faqs: [{ q: "What is OrgaRank?", a: schemaDesc }],
      }),
    );
  }

  async function addGoal(e: React.FormEvent) {
    e.preventDefault();
    if (!goalLabel.trim()) return;
    if (isSandbox) {
      setGoals((prev) => [{ id: `local_${Date.now()}`, label: goalLabel.trim(), metric: goalMetric, targetValue: Number(goalTarget) || 1000, currentValue: Number(goalCurrent) || 0, periodLabel: goalPeriod, yoyDeltaPct: Number(goalYoy) || 0 }, ...prev]);
      setGoalLabel("");
      onToast("Preview OKR added (sign in to persist).", "info");
      return;
    }
    const res = await fetch("/api/workspace/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: goalLabel.trim(), metric: goalMetric, targetValue: Number(goalTarget), currentValue: Number(goalCurrent), periodLabel: goalPeriod, yoyDeltaPct: goalYoy }),
    });
    if (!res.ok) {
      onToast("Could not create OKR goal.", "error");
      return;
    }
    const data = (await res.json()) as { goal: DeckGoal };
    setGoals((prev) => [data.goal, ...prev]);
    setGoalLabel("");
    onToast("OKR goal saved.", "success");
  }

  async function deleteGoal(id: string) {
    setGoals((prev) => prev.filter((g) => g.id !== id));
    if (isSandbox) return;
    await fetch(`/api/workspace/goals/${id}`, { method: "DELETE" });
  }

  async function runSitemapCrawl(e: React.FormEvent) {
    e.preventDefault();
    if (isSandbox) {
      onToast("Sign in to run live SSRF-safe sitemap crawls.", "info");
      return;
    }
    setCrawling(true);
    try {
      const res = await fetch("/api/workspace/crawl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sitemapUrl: sitemapUrl.trim() }),
      });
      const data = (await res.json()) as { run?: { pagesScanned: number; issuesCount: number; summary?: { pages?: CrawlPage[] } }; message?: string };
      if (!res.ok || !data.run) {
        onToast(data.message || "Sitemap crawl failed.", "error");
        return;
      }
      setCrawlPages(data.run.summary?.pages || []);
      onToast(`Crawled ${data.run.pagesScanned} URLs · ${data.run.issuesCount} issue(s).`, "success");
    } finally {
      setCrawling(false);
    }
  }

  async function addWatchdog(e: React.FormEvent) {
    e.preventDefault();
    if (isSandbox) {
      onToast("Sign in to monitor live URL indexation.", "info");
      return;
    }
    const res = await fetch("/api/workspace/watchdog", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: watchUrl.trim(), label: watchLabel.trim() }),
    });
    const data = (await res.json()) as { item?: WatchdogItem; message?: string };
    if (!res.ok || !data.item) {
      onToast(data.message || "Invalid public HTTPS URL.", "error");
      return;
    }
    setWatchItems((prev) => [data.item!, ...prev]);
    setWatchUrl("");
    setWatchLabel("");
    onToast("Added URL to Indexation Watchdog.", "success");
  }

  async function checkWatchdog(id: string) {
    const res = await fetch(`/api/workspace/watchdog/${id}/check`, { method: "POST" });
    const data = (await res.json()) as WatchdogItem & { message?: string };
    if (!res.ok) {
      onToast(data.message || "Check failed.", "error");
      return;
    }
    setWatchItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...data } : it)));
    onToast(data.hasNoindex ? "Alert: noindex detected!" : `Status HTTP ${data.lastStatus} · Indexable`, data.hasNoindex ? "error" : "success");
  }

  async function createPortal(e: React.FormEvent) {
    e.preventDefault();
    if (isSandbox) {
      onToast("Sign in to create live password-protected portals.", "info");
      return;
    }
    const cur = ((effectiveReport as { searchConsole?: { current?: Record<string, number> } }).searchConsole?.current) || {};
    const res = await fetch("/api/workspace/portals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: portalTitle.trim(),
        siteLabel: siteUrl || "OrgaRank Workspace",
        password: portalPassword,
        customDomain: portalDomain.trim(),
        brandName: portalBrand.trim(),
        expiresDays: 30,
        snapshot: { clicks: cur.clicks || 0, impressions: cur.impressions || 0, ctr: cur.ctr || 0, position: cur.position || 0, notes: diagnosis.headline },
      }),
    });
    const data = (await res.json()) as { portal?: PortalItem; message?: string };
    if (!res.ok || !data.portal) {
      onToast(data.message || "Could not create client portal.", "error");
      return;
    }
    setPortals((prev) => [data.portal!, ...prev]);
    setPortalTitle("");
    setPortalPassword("");
    onToast("Password-protected portal created.", "success");
  }

  async function revokePortal(id: string) {
    const res = await fetch(`/api/workspace/portals/${id}`, { method: "DELETE" });
    if (res.ok) {
      setPortals((prev) => prev.map((p) => (p.id === id ? { ...p, revokedAt: new Date().toISOString() } : p)));
      onToast("Client portal revoked.", "info");
    }
  }

  async function saveSheetsConfig(e: React.FormEvent) {
    e.preventDefault();
    if (isSandbox) {
      onToast("Sign in to save Google Sheets sync settings.", "info");
      return;
    }
    const res = await fetch("/api/workspace/sheets-sync", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ spreadsheetUrl: sheetUrl.trim(), sheetTab: sheetTab.trim(), syncFrequency: sheetFreq }),
    });
    const data = (await res.json()) as { message?: string };
    if (!res.ok) {
      onToast(data.message || "Invalid Google Sheets URL.", "error");
      return;
    }
    onToast("Google Sheets sync settings saved.", "success");
  }

  function downloadSheetsCsv() {
    const csv = buildSafeCsv(
      ["Query", "Clicks", "Impressions", "Position"],
      activeQueries.map((q) => [q.key || q.query || "", q.clicks || 0, q.impressions || 0, q.position || 0]),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `orgarank-sheets-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onToast("Formula-safe CSV ready for Google Sheets.", "success");
  }

  return (
    <div className="ent-studio" dir="ltr">
      <div className="ent-top-bar">
        <div className="mcp-snippet-tabs" role="tablist" aria-label="Enterprise Studio modules">
          {[
            { id: "intelligence", label: "Diagnostics & Briefs" },
            { id: "growth", label: "Clustering & ROI" },
            { id: "radar", label: "Update Radar & OKR" },
            { id: "technical", label: "Crawler, Watchdog & Schema" },
            { id: "agency", label: "Portals & Sheets" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={subTab === item.id}
              className={`mcp-chip-btn ${subTab === item.id ? "is-active" : ""}`}
              onClick={() => setSubTab(item.id as EntSubTab)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="ent-launch-btns">
          <button type="button" className="button button-light button-xs" onClick={() => setDeckOpen(true)}>
            <PrinterIcon />
            <span>PDF Deck</span>
          </button>
          <button type="button" className="button button-dark button-xs" onClick={() => setTvOpen(true)}>
            <MaximizeIcon />
            <span>Live TV</span>
          </button>
        </div>
      </div>

      {/* 1. AI Diagnostics, CTR Titles & Content Briefs */}
      {subTab === "intelligence" && (
        <div className="lab-grid">
          <div className="p6-chart-card lab-span-2">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Automated Drop Diagnostics</span>
                <h4>{diagnosis.headline}</h4>
              </div>
              <span className={`sev-chip is-${diagnosis.severity === "critical" || diagnosis.severity === "high" ? "high" : "low"}`}>
                {diagnosis.clickDeltaPct >= 0 ? `+${diagnosis.clickDeltaPct}%` : `${diagnosis.clickDeltaPct}%`} clicks
              </span>
            </div>
            <div className="ent-diag-cols">
              <div>
                <h5>Detected signals</h5>
                <ul>{diagnosis.signals.map((s) => <li key={s}>{s}</li>)}</ul>
              </div>
              <div>
                <h5>Recommended recovery actions</h5>
                <ol>{diagnosis.actions.map((a) => <li key={a}>{a}</li>)}</ol>
              </div>
            </div>
          </div>

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">CTR Headline Studio</span>
                <h4>5 Title &amp; Meta Variants</h4>
              </div>
              <SparkIcon />
            </div>
            <div className="lab-two-col">
              <input value={briefQuery} onChange={(e) => setBriefQuery(e.target.value)} placeholder="Target keyword..." />
              <input value={brandLabel} onChange={(e) => setBrandLabel(e.target.value)} placeholder="Brand suffix" />
            </div>
            <div className="ent-variants-list">
              {variants.map((v) => (
                <article key={v.angle} className="ent-variant-card">
                  <div className="ent-variant-top">
                    <span className="plan-eyebrow">{v.angle}</span>
                    <button type="button" className="icon-btn" onClick={() => void copyText(`${v.title}\n${v.meta}`, "Snippet variant")} aria-label="Copy variant">
                      <CopyIcon />
                    </button>
                  </div>
                  <strong>{v.title}</strong>
                  <p>{v.meta}</p>
                  <small>Fit {v.fitScore}/100 · {v.titleLength}ch title · {v.metaLength}ch meta</small>
                </article>
              ))}
            </div>
          </div>

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Content Brief Generator</span>
                <h4>{brief.intent} · ~{brief.recommendedWordCount} words</h4>
              </div>
              <button
                type="button"
                className="button button-light button-xs"
                onClick={() => void copyText(`# ${brief.h1}\n\n${brief.outline.map((o) => `${o.level}: ${o.text}`).join("\n")}\n\nFAQ:\n${brief.faqIdeas.map((f) => `- ${f}`).join("\n")}`, "Content brief")}
              >
                <CopyIcon />
                <span>Copy Brief</span>
              </button>
            </div>
            <div className="ent-brief-box">
              <strong>H1: {brief.h1}</strong>
              <small>Suggested URL: <code>{brief.targetUrl}</code></small>
              <ul className="ent-outline-list">
                {brief.outline.map((o) => (
                  <li key={o.text} className={o.level === "H3" ? "is-sub" : ""}>
                    <b>{o.level}</b> {o.text}
                  </li>
                ))}
              </ul>
              <p className="muted-copy">{brief.internalLinkTip}</p>
            </div>
          </div>
        </div>
      )}

      {/* 2. Keyword Clustering & ROI Calculator */}
      {subTab === "growth" && (
        <div className="lab-grid">
          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Financial Forecast</span>
                <h4>SEO ROI Calculator</h4>
              </div>
              <PulseIcon />
            </div>
            <div className="lab-stack-form ent-roi-inputs">
              <label>Conversion rate (%) <input type="number" step="0.1" value={roiConvRate} onChange={(e) => setRoiConvRate(Number(e.target.value))} /></label>
              <label>Avg. order / deal value ($) <input type="number" value={roiAov} onChange={(e) => setRoiAov(Number(e.target.value))} /></label>
              <label>Lead close rate (%) <input type="number" value={roiCloseRate} onChange={(e) => setRoiCloseRate(Number(e.target.value))} /></label>
              <label>Monthly SEO budget ($) <input type="number" value={roiMonthlyCost} onChange={(e) => setRoiMonthlyCost(Number(e.target.value))} /></label>
            </div>
            <div className="ent-deck-kpis ent-roi-out">
              <div><small>Est. Monthly Lift</small><strong>${roi.incrementalMonthlyRevenue.toLocaleString("en-US")}</strong></div>
              <div><small>Annualized Lift</small><strong>${roi.annualRevenueLift.toLocaleString("en-US")}</strong></div>
              <div><small>Projected ROI</small><strong>{roi.roiPct}%</strong></div>
              <div><small>Break-even Clicks</small><strong>{roi.breakEvenClicks.toLocaleString("en-US")}</strong></div>
            </div>
          </div>

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Topic Architecture</span>
                <h4>Keyword Clustering ({clusters.length})</h4>
              </div>
              <span className="p6-mini-badge">{activeQueries.length} queries grouped</span>
            </div>
            <div className="ent-cluster-list">
              {clusters.slice(0, 8).map((c) => (
                <article key={c.id} className="ent-cluster-card">
                  <div className="ent-variant-top">
                    <strong>{c.pillar}</strong>
                    <span className={`sev-chip is-${c.cannibalRisk}`}>{c.cannibalRisk} risk</span>
                  </div>
                  <small>
                    <code>{c.suggestedSlug}</code> · {c.keywordCount} kw · {c.totalImpressions.toLocaleString("en-US")} imp · Pos #{c.avgPosition}
                  </small>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 3. Google Algorithm Radar & OKR Goals */}
      {subTab === "radar" && (
        <div className="lab-grid">
          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Algorithm Timeline</span>
                <h4>Google Update Radar</h4>
              </div>
              <GlobeIcon />
            </div>
            <div className="ent-radar-list">
              {GOOGLE_ALGORITHM_UPDATES.map((u) => {
                const match = radarMatches.find((m) => m.id === u.id);
                return (
                  <div key={u.id} className="ent-radar-row">
                    <div>
                      <span className="ent-radar-date">{u.date}</span>
                      <strong>{u.name}</strong>
                      <p>{u.note}</p>
                    </div>
                    <span className={`sev-chip is-${match?.impact === "drop" ? "high" : u.severity === "high" ? "medium" : "low"}`}>
                      {match ? `${match.pctChange > 0 ? "+" : ""}${match.pctChange}%` : u.type}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Quarterly &amp; YoY Targets</span>
                <h4>SEO OKR Goals</h4>
              </div>
              <CheckCircleIcon />
            </div>
            <form className="lab-stack-form" onSubmit={addGoal}>
              <input value={goalLabel} onChange={(e) => setGoalLabel(e.target.value)} placeholder="Goal (e.g. Hit 15k monthly organic clicks)" required />
              <div className="lab-two-col">
                <select value={goalMetric} onChange={(e) => setGoalMetric(e.target.value)}>
                  <option value="clicks">Clicks</option>
                  <option value="impressions">Impressions</option>
                  <option value="conversions">Conversions</option>
                  <option value="position">Position</option>
                </select>
                <input value={goalPeriod} onChange={(e) => setGoalPeriod(e.target.value)} placeholder="Q1 2027" />
              </div>
              <div className="lab-two-col">
                <input type="number" value={goalCurrent} onChange={(e) => setGoalCurrent(e.target.value)} placeholder="Current" />
                <input type="number" value={goalTarget} onChange={(e) => setGoalTarget(e.target.value)} placeholder="Target" />
              </div>
              <input type="number" value={goalYoy} onChange={(e) => setGoalYoy(e.target.value)} placeholder="YoY change %" />
              <button type="submit" className="button button-dark button-sm">Add OKR goal</button>
            </form>
            <div className="ent-goals-list">
              {goals.map((g) => {
                const pct = Math.min(100, Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100));
                return (
                  <div key={g.id} className="ent-goal-card">
                    <div className="ent-variant-top">
                      <strong>{g.label}</strong>
                      <button type="button" className="icon-btn" onClick={() => void deleteGoal(g.id)} aria-label="Delete goal"><TrashIcon /></button>
                    </div>
                    <div className="ent-progress-track"><div style={{ width: `${pct}%` }} /></div>
                    <small>{g.currentValue.toLocaleString("en-US")} / {g.targetValue.toLocaleString("en-US")} ({pct}%) · {g.periodLabel} {g.yoyDeltaPct !== null ? `· YoY ${g.yoyDeltaPct >= 0 ? "+" : ""}${g.yoyDeltaPct}%` : ""}</small>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 4. Sitemap Mini-Crawler, Indexation Watchdog & Schema Studio */}
      {subTab === "technical" && (
        <div className="lab-grid">
          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Technical SEO · SSRF-guarded</span>
                <h4>Sitemap Mini-Crawler</h4>
              </div>
              <GlobeIcon />
            </div>
            <form className="lab-inline-form" onSubmit={runSitemapCrawl}>
              <input value={sitemapUrl} onChange={(e) => setSitemapUrl(e.target.value)} placeholder="https://yourdomain.com/sitemap.xml" required />
              <button type="submit" className="button button-dark button-sm" disabled={crawling}>
                {crawling ? "Crawling..." : "Scan sitemap"}
              </button>
            </form>
            {crawlPages.length > 0 && (
              <div className="lab-table-wrap ent-crawl-table">
                <table className="lab-table">
                  <thead><tr><th>URL</th><th>Status</th><th>Issues</th></tr></thead>
                  <tbody>
                    {crawlPages.map((p) => (
                      <tr key={p.url}>
                        <td><code>{p.url}</code></td>
                        <td>{p.status || "ERR"}</td>
                        <td>{p.issues.length ? p.issues.join(", ") : "Clean"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Robots &amp; Canonical monitor</span>
                <h4>Indexation Watchdog</h4>
              </div>
              <ShieldCheckIcon />
            </div>
            <form className="lab-stack-form" onSubmit={addWatchdog}>
              <input value={watchUrl} onChange={(e) => setWatchUrl(e.target.value)} placeholder="https://yourdomain.com/pricing" required />
              <input value={watchLabel} onChange={(e) => setWatchLabel(e.target.value)} placeholder="Label (e.g. Pricing Page)" />
              <button type="submit" className="button button-dark button-sm">Watch URL</button>
            </form>
            <div className="ops-list">
              {watchItems.map((it) => (
                <div key={it.id} className="ops-row">
                  <div>
                    <strong>{it.label || it.url}</strong>
                    <small className="muted-copy">
                      {it.lastStatus ? `HTTP ${it.lastStatus} · ${it.hasNoindex ? "NOINDEX!" : "Indexable"}` : "Not checked yet"}
                    </small>
                  </div>
                  <button type="button" className="button button-light button-xs" onClick={() => void checkWatchdog(it.id)}>Check</button>
                </div>
              ))}
            </div>
          </div>

          <div className="p6-chart-card lab-span-2">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Structured Data</span>
                <h4>JSON-LD Schema Studio</h4>
              </div>
              <button type="button" className="button button-light button-xs" onClick={() => void copyText(schemaEditor, "JSON-LD schema")}>
                <CopyIcon />
                <span>Copy JSON-LD</span>
              </button>
            </div>
            <div className="mcp-snippet-tabs">
              {(["FAQPage", "Article", "Product", "LocalBusiness"] as const).map((t) => (
                <button key={t} type="button" className={`mcp-chip-btn ${schemaType === t ? "is-active" : ""}`} onClick={() => rebuildSchema(t)}>
                  {t}
                </button>
              ))}
            </div>
            <div className="lab-two-col ent-schema-inputs">
              <input value={schemaName} onChange={(e) => setSchemaName(e.target.value)} placeholder="Name / Headline" />
              <input value={schemaDesc} onChange={(e) => setSchemaDesc(e.target.value)} placeholder="Description" />
            </div>
            {schemaType === "Product" && (
              <input className="ent-schema-price" value={schemaPrice} onChange={(e) => setSchemaPrice(e.target.value)} placeholder="Price (e.g. 29)" />
            )}
            <textarea className="csv-textarea ent-schema-area" rows={9} value={schemaEditor} onChange={(e) => setSchemaEditor(e.target.value)} />
            <div className="ent-schema-status">
              <span className={`status-pill ${schemaValidation.valid ? "is-ok" : "is-bad"}`}>
                {schemaValidation.valid ? "Valid Schema.org JSON-LD" : `${schemaValidation.errors.length} error(s)`}
              </span>
              {schemaValidation.errors.map((err) => <small key={err} className="ent-err-text">{err}</small>)}
            </div>
          </div>
        </div>
      )}

      {/* 5. Agency Client Portals, RBAC Matrix & Google Sheets Sync */}
      {subTab === "agency" && (
        <div className="lab-grid">
          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">PBKDF2 Password-Protected</span>
                <h4>Client Report Portals</h4>
              </div>
              <LockIcon />
            </div>
            <form className="lab-stack-form" onSubmit={createPortal}>
              <input value={portalTitle} onChange={(e) => setPortalTitle(e.target.value)} placeholder="Acme Corp — Monthly SEO Report" required />
              <div className="lab-two-col">
                <input value={portalBrand} onChange={(e) => setPortalBrand(e.target.value)} placeholder="Agency brand name" />
                <input value={portalDomain} onChange={(e) => setPortalDomain(e.target.value)} placeholder="seo.agency.com (optional)" />
              </div>
              <input type="password" value={portalPassword} onChange={(e) => setPortalPassword(e.target.value)} placeholder="Access password (min 6 chars, optional)" />
              <button type="submit" className="button button-dark button-sm">Create client portal</button>
            </form>
            <div className="ops-list">
              {portals.map((p) => (
                <div key={p.id} className={`ops-row ${p.revokedAt ? "mcp-row-revoked" : ""}`}>
                  <div>
                    <strong>{p.title}</strong>
                    <small className="muted-copy">{p.hasPassword ? "Password locked" : "Open link"} · {p.viewCount} views</small>
                  </div>
                  <div className="ent-row-actions">
                    {!p.revokedAt && (
                      <>
                        <button type="button" className="button button-light button-xs" onClick={() => void copyText(p.url, "Portal link")}>Copy</button>
                        <button type="button" className="icon-btn" onClick={() => void revokePortal(p.id)} aria-label="Revoke portal"><TrashIcon /></button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p6-chart-card">
            <div className="p6-chart-head">
              <div>
                <span className="plan-eyebrow">Data Pipeline</span>
                <h4>Google Sheets Live Sync</h4>
              </div>
              <DownloadIcon />
            </div>
            <form className="lab-stack-form" onSubmit={saveSheetsConfig}>
              <input value={sheetUrl} onChange={(e) => setSheetUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/..." />
              <div className="lab-two-col">
                <input value={sheetTab} onChange={(e) => setSheetTab(e.target.value)} placeholder="Sheet tab name" />
                <select value={sheetFreq} onChange={(e) => setSheetFreq(e.target.value)}>
                  <option value="manual">Manual</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>
              <div className="ent-launch-btns">
                <button type="submit" className="button button-dark button-sm">Save config</button>
                <button type="button" className="button button-light button-sm" onClick={downloadSheetsCsv}>Download safe CSV</button>
              </div>
            </form>
            <div className="ent-rbac-box">
              <h5>RBAC Role Permissions</h5>
              <div className="ent-rbac-row"><b>Owner</b><span>Full billing, MCP tokens, portals &amp; team</span></div>
              <div className="ent-rbac-row"><b>Admin</b><span>Portals, MCP tokens, branding &amp; alerts</span></div>
              <div className="ent-rbac-row"><b>Member</b><span>Tasks, annotations, crawls &amp; OKR goals</span></div>
              <div className="ent-rbac-row"><b>Viewer (Portal)</b><span>Read-only white-label client report</span></div>
            </div>
          </div>
        </div>
      )}

      <ExecutiveDeckModal
        open={deckOpen}
        onClose={() => setDeckOpen(false)}
        siteUrl={siteUrl}
        brandName={brandLabel}
        report={effectiveReport}
        diagnosis={diagnosis}
        clusters={clusters}
        goals={goals}
      />
      <LiveTvMode
        open={tvOpen}
        onClose={() => setTvOpen(false)}
        siteUrl={siteUrl}
        report={effectiveReport}
        clusters={clusters}
        goals={goals}
      />
    </div>
  );
}

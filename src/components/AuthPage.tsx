import { useEffect, useState } from "react";
import { ArrowIcon, Brand, CheckIcon, GridIcon } from "./Brand";
import { buildDailyTrend } from "../lib/daily-trends.js";
import { buildCsv } from "../lib/report-export.js";

type PlanEntitlements = {
  key: "free" | "developer" | "pro";
  name: string;
  maxReportDays: number;
  limits: {
    queryRows: number;
    pageRows: number;
    queryPageRows: number;
    reportsPerMonth: number;
    urlInspectionsPerMonth: number;
    sitemapAuditsPerMonth: number;
  };
  features: {
    seoOpportunities: boolean;
    keywordCannibalization: boolean;
    contentDecay: boolean;
    queryDecay: boolean;
    csvExport: boolean;
    urlInspection: boolean;
    bulkUrlInspection: boolean;
    searchIntent: boolean;
    countryDeviceBreakdown: boolean;
    technicalSeoAudit: boolean;
  };
};
type PlanUsage = {
  plan: PlanEntitlements;
  usage: {
    reports: { used: number; limit: number; remaining: number; resetsAt: string };
    urlInspections: { used: number; limit: number; remaining: number; resetsAt: string };
    sitemapAudits: { used: number; limit: number; remaining: number; resetsAt: string };
  };
};
type AuthState = {
  authenticated: boolean;
  setupRequired?: boolean;
  user?: { id: string; email: string; name: string; picture: string | null; freeGrantEligible?: boolean; plan?: PlanEntitlements };
  workspaces?: Array<{ id: string; name: string; slug: string; role: string }>;
};

type GoogleProperty = { external_id?: string; display_name?: string; permission_level?: string; propertyId?: string; displayName?: string; permissionLevel?: string };
type GoogleStatus = {
  connected: boolean;
  connectedAt?: string;
  searchConsoleProperties: GoogleProperty[];
  analyticsProperties: GoogleProperty[];
  error?: string;
};
type GoogleSearchBreakdown = { name: string; clicks: number; impressions: number; ctr: number; position: number };
type SeoOpportunity = {
  id: string;
  type: "striking_distance" | "ctr_review" | "page_visibility";
  priority: "high" | "medium";
  target: string;
  evidence: { clicks: number; impressions: number; ctr: number; position: number; propertyCtr?: number };
  reason: string;
  nextStep: string;
};
type CannibalizationFinding = {
  id: string;
  query: string;
  totalImpressions: number;
  totalClicks: number;
  pageCount: number;
  signal: "stronger" | "review";
  reason: string;
  pages: Array<{ url: string; clicks: number; impressions: number; ctr: number; position: number }>;
  distribution: { leadingPageShare: number; secondPageShare: number };
  recommendation: string;
};
type ContentDecayFinding = {
  id: string;
  url: string;
  signal: "stronger" | "review";
  previous: { clicks: number; impressions: number; position: number };
  current: { clicks: number; impressions: number; position: number };
  changes: { clicksPercent: number | null; impressionsPercent: number; positionDelta: number | null };
  reason: string;
  recommendation: string;
};
type QueryDecayFinding = {
  id: string;
  query: string;
  signal: "stronger" | "review";
  previous: { clicks: number; impressions: number; position: number };
  current: { clicks: number; impressions: number; position: number };
  changes: { clicksPercent: number | null; impressionsPercent: number; positionDelta: number | null };
  reason: string;
  recommendation: string;
};
type UrlInspectionResult = {
  inspectionUrl: string;
  inspectionResultLink: string | null;
  indexStatus: {
    verdict: string;
    coverageState: string | null;
    robotsTxtState: string | null;
    indexingState: string | null;
    pageFetchState: string | null;
    googleCanonical: string | null;
    userCanonical: string | null;
    lastCrawlTime: string | null;
  };
  richResultsVerdict: string | null;
};
type TechnicalAudit = {
  siteUrl: string;
  generatedAt: string;
  scopeNote: string;
  sitemapSummary: { count: number; errors: number; warnings: number; pending: number; submitted: number; indexed: number };
  inspectedUrlCount: number;
  failedInspectionCount: number;
  findings: Array<{ id: string; severity: string; title: string; target?: string; evidence: string; recommendation: string }>;
  sitemaps: Array<{ path: string; lastSubmitted: string | null; lastDownloaded: string | null; isPending: boolean; warnings: number; errors: number; contents: Array<{ type: string; submitted: number; indexed: number }> }>;
  inspections: Array<{ url: string; success: boolean; verdict: string; coverageState: string | null; robotsTxtState: string | null; indexingState: string | null; pageFetchState: string | null; googleCanonical: string | null; userCanonical: string | null; error: string | null }>;
};
type GoogleReport = {
  range: { startDate: string; endDate: string };
  searchConsole: {
    clicks: number;
    impressions: number;
    ctr: number;
    averagePosition: number;
    queries: GoogleSearchBreakdown[];
    pages: GoogleSearchBreakdown[];
    daily: Array<{ date: string; clicks: number; impressions: number; ctr: number; position: number }>;
    countryBreakdown: GoogleSearchBreakdown[];
    deviceBreakdown: GoogleSearchBreakdown[];
  };
  analytics: {
    sessions: number;
    users: number;
    engagementRate: number;
    conversions: number;
    daily: Array<{ date: string; sessions: number; users: number; engagementRate: number; conversions: number }>;
  };
  opportunities: SeoOpportunity[];
  cannibalization: CannibalizationFinding[];
  contentDecay: {
    previousRange: { startDate: string; endDate: string };
    findings: ContentDecayFinding[];
    coverageNote: string;
  };
  queryDecay: {
    previousRange: { startDate: string; endDate: string };
    findings: QueryDecayFinding[];
    coverageNote: string;
  };
  intentGroups: Array<{ intent: string; queryCount: number; clicks: number; impressions: number; averagePosition: number; examples: string[] }>;
  plan: PlanEntitlements;
  usage: { reports: { used: number; limit: number; remaining: number; resetsAt: string } | null };
};

const DEFAULT_PLAN: PlanEntitlements = {
  key: "free", name: "Free", maxReportDays: 28,
  limits: { queryRows: 25, pageRows: 100, queryPageRows: 0, reportsPerMonth: 30, urlInspectionsPerMonth: 0, sitemapAuditsPerMonth: 0 },
  features: { seoOpportunities: true, keywordCannibalization: false, contentDecay: false, queryDecay: false, csvExport: false, urlInspection: false, bulkUrlInspection: false, searchIntent: false, countryDeviceBreakdown: false, technicalSeoAudit: false },
};
const PLAN_CARDS = [
  { key: "free", name: "Free", range: "28 days", rows: "25 queries · 100 pages", reports: "30 report refreshes / month", features: "SEO opportunities and core Search Console + GA4 overview" },
  { key: "developer", name: "Developer", range: "90 days", rows: "1,000 query and page rows", reports: "300 reports · 25 URL inspections · 5 technical audits / month", features: "Cannibalization, content/query decline, sitemap health audit and CSV exports" },
  { key: "pro", name: "Pro", range: "16 months", rows: "Up to 25,000 rows", reports: "2,000 reports · 500 URL inspections · 30 technical audits / month", features: "Everything in Developer plus 20-URL audits, bulk URL Inspection, Search Intent and country/device analysis" },
] as const;

export default function AuthPage() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [googleStatus, setGoogleStatus] = useState<GoogleStatus | null>(null);
  const [planUsage, setPlanUsage] = useState<PlanUsage | null>(null);
  const [discovering, setDiscovering] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [selectedSite, setSelectedSite] = useState("");
  const [selectedAnalytics, setSelectedAnalytics] = useState("");
  const [report, setReport] = useState<GoogleReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [reportWindow, setReportWindow] = useState("28");
  const [trendMetric, setTrendMetric] = useState<"clicks" | "impressions" | "sessions">("clicks");
  const [queryFilter, setQueryFilter] = useState("");
  const [pageFilter, setPageFilter] = useState("");
  const [querySort, setQuerySort] = useState<"clicks" | "impressions" | "ctr" | "position">("clicks");
  const [pageSort, setPageSort] = useState<"clicks" | "impressions" | "ctr" | "position">("clicks");
  const [inspectingUrl, setInspectingUrl] = useState("");
  const [urlInspections, setUrlInspections] = useState<Record<string, UrlInspectionResult>>({});
  const [selectedInspectionUrls, setSelectedInspectionUrls] = useState<string[]>([]);
  const [inspectionError, setInspectionError] = useState("");
  const [technicalAudit, setTechnicalAudit] = useState<TechnicalAudit | null>(null);
  const [runningTechnicalAudit, setRunningTechnicalAudit] = useState(false);
  const [technicalAuditError, setTechnicalAuditError] = useState("");
  const params = new URLSearchParams(window.location.search);
  const error = params.get("error");
  const googleNotice = params.get("google");

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("auth_status_unavailable");
        return response.json() as Promise<AuthState>;
      })
      .then((value) => { if (active) setAuth(value); })
      .catch(() => { if (active) setAuth({ authenticated: false, setupRequired: true }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!auth?.authenticated) return;
    let active = true;
    fetch("/api/google/usage", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("plan_usage_unavailable");
        return response.json() as Promise<PlanUsage>;
      })
      .then((value) => { if (active) setPlanUsage(value); })
      .catch(() => { if (active) setPlanUsage(null); });
    fetch("/api/google/status", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("google_status_unavailable");
        return response.json() as Promise<GoogleStatus>;
      })
      .then((value) => { if (active) setGoogleStatus(value); })
      .catch(() => { if (active) setGoogleStatus({ connected: false, searchConsoleProperties: [], analyticsProperties: [], error: "Google connection status is unavailable." }); });
    return () => { active = false; };
  }, [auth?.authenticated]);

  useEffect(() => {
    if (!googleStatus?.connected) return;
    const firstSite = googleStatus.searchConsoleProperties[0];
    const firstAnalytics = googleStatus.analyticsProperties[0];
    if (!selectedSite && firstSite) setSelectedSite(firstSite.external_id || firstSite.propertyId || "");
    if (!selectedAnalytics && firstAnalytics) setSelectedAnalytics(firstAnalytics.external_id || firstAnalytics.propertyId || "");
  }, [googleStatus, selectedSite, selectedAnalytics]);

  function getReportDateRange() {
    const end = new Date();
    end.setUTCDate(end.getUTCDate() - 1);
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - (Number(reportWindow) - 1));
    return {
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
    };
  }

  async function loadReport() {
    if (!selectedSite || !selectedAnalytics) return;
    setLoadingReport(true);
    try {
      const query = new URLSearchParams({ site: selectedSite, property: selectedAnalytics, ...getReportDateRange() });
      const response = await fetch(`/api/google/report?${query.toString()}`, { credentials: "same-origin", cache: "no-store" });
      const value = await response.json() as GoogleReport & { error?: string };
      if (!response.ok) throw new Error(value.error || "google_report_failed");
      setReport(value);
      fetch("/api/google/usage", { credentials: "same-origin", cache: "no-store" }).then((result) => result.ok ? result.json() as Promise<PlanUsage> : null).then((usage) => { if (usage) setPlanUsage(usage); }).catch(() => {});
    } catch (error) {
      const code = error instanceof Error ? error.message : "google_report_failed";
      const message = code === "plan_report_range_exceeded" ? `This reporting range is not included in ${activePlan.name}. Choose a shorter period or a higher plan.`
        : code === "monthly_quota_exceeded" ? "Your monthly report refresh allowance has been used. It resets at the start of next month."
          : "Could not load live analytics. Confirm both APIs are enabled and the selected properties are accessible.";
      setGoogleStatus((current) => current ? { ...current, error: message } : null);
    } finally {
      setLoadingReport(false);
    }
  }

  function downloadCsv(filename: string, rows: GoogleSearchBreakdown[]) {
    const columns: Array<{ key: keyof GoogleSearchBreakdown; label: string }> = [
      { key: "name", label: "Query or page" },
      { key: "clicks", label: "Clicks" },
      { key: "impressions", label: "Impressions" },
      { key: "ctr", label: "CTR" },
      { key: "position", label: "Average position" },
    ];
    const csv = buildCsv(rows, columns);
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(objectUrl);
  }

  async function inspectUrl(url: string) {
    if (!selectedSite || !url) return;
    setInspectingUrl(url);
    setInspectionError("");
    try {
      const response = await fetch("/api/google/inspect-url", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteUrl: selectedSite, inspectionUrl: url }),
      });
      const value = await response.json() as UrlInspectionResult & { error?: string };
      if (!response.ok) throw new Error(value.error || "google_url_inspection_failed");
      setUrlInspections((current) => ({ ...current, [url]: value }));
      fetch("/api/google/usage", { credentials: "same-origin", cache: "no-store" }).then((result) => result.ok ? result.json() as Promise<PlanUsage> : null).then((usage) => { if (usage) setPlanUsage(usage); }).catch(() => {});
    } catch (error) {
      const code = error instanceof Error ? error.message : "google_url_inspection_failed";
      setInspectionError(code === "monthly_quota_exceeded" ? "Your monthly URL Inspection allowance has been used."
        : code === "feature_not_in_plan" ? "URL Inspection is available on Developer and Pro."
          : "Google URL inspection failed. Check the selected property and try again.");
    } finally {
      setInspectingUrl("");
    }
  }

  async function inspectSelectedUrls() {
    if (!activePlan.features.bulkUrlInspection || !selectedSite || !selectedInspectionUrls.length || selectedInspectionUrls.length > 20) return;
    setInspectingUrl("__bulk__");
    setInspectionError("");
    try {
      const response = await fetch("/api/google/inspect-urls", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteUrl: selectedSite, inspectionUrls: selectedInspectionUrls }),
      });
      const value = await response.json() as {
        error?: string;
        results?: Array<{ inspectionUrl: string; success: boolean; result?: UrlInspectionResult; error?: string }>;
      };
      if (!response.ok) throw new Error(value.error || "google_bulk_inspection_failed");
      const successful = (value.results || []).filter((item) => item.success && item.result);
      setUrlInspections((current) => ({
        ...current,
        ...Object.fromEntries(successful.map((item) => [item.inspectionUrl, item.result as UrlInspectionResult])),
      }));
      const failed = (value.results || []).filter((item) => !item.success);
      setInspectionError(failed.length ? `${successful.length} inspected; ${failed.length} could not be inspected. ${failed[0].error || "Check property access and monthly quota."}` : "");
      setSelectedInspectionUrls([]);
      fetch("/api/google/usage", { credentials: "same-origin", cache: "no-store" }).then((result) => result.ok ? result.json() as Promise<PlanUsage> : null).then((usage) => { if (usage) setPlanUsage(usage); }).catch(() => {});
    } catch {
      setInspectionError("Bulk URL Inspection could not be completed. Check the selected property and monthly allowance.");
    } finally {
      setInspectingUrl("");
    }
  }

  async function runTechnicalAudit() {
    const maxUrls = activePlan.key === "pro" ? 20 : 10;
    const inspectionUrls = sortedPages.slice(0, maxUrls).map((item) => item.name);
    if (!activePlan.features.technicalSeoAudit || !selectedSite || !inspectionUrls.length || runningTechnicalAudit || inspectingUrl) return;
    setRunningTechnicalAudit(true);
    setTechnicalAuditError("");
    try {
      const response = await fetch("/api/google/technical-audit", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ siteUrl: selectedSite, inspectionUrls }),
      });
      const value = await response.json() as { error?: string; audit?: TechnicalAudit };
      if (!response.ok || !value.audit) throw new Error(value.error || "technical_seo_audit_failed");
      setTechnicalAudit(value.audit);
      fetch("/api/google/usage", { credentials: "same-origin", cache: "no-store" })
        .then((result) => result.ok ? result.json() as Promise<PlanUsage> : null)
        .then((usage) => { if (usage) setPlanUsage(usage); }).catch(() => {});
    } catch (error) {
      const code = error instanceof Error ? error.message : "technical_seo_audit_failed";
      setTechnicalAuditError(code === "monthly_quota_exceeded"
        ? "Your monthly technical audit allowance has been used."
        : code === "feature_not_in_plan"
          ? "Technical SEO Audit is available on Developer and Pro."
          : "Technical SEO Audit could not be completed. Check your Search Console property and URL Inspection allowance.");
    } finally {
      setRunningTechnicalAudit(false);
    }
  }

  async function discoverProperties() {
    setDiscovering(true);
    try {
      const response = await fetch("/api/google/discover", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      const value = await response.json() as GoogleStatus;
      if (!response.ok) throw new Error(value.error || "google_property_discovery_failed");
      setGoogleStatus(value);
    } catch {
      setGoogleStatus((current) => current ? { ...current, error: "Could not load Google properties. Check API access and try again." } : null);
    } finally {
      setDiscovering(false);
    }
  }

  async function disconnectGoogle() {
    setDisconnecting(true);
    try {
      const response = await fetch("/api/google/disconnect", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) throw new Error("google_disconnect_failed");
      setGoogleStatus({ connected: false, searchConsoleProperties: [], analyticsProperties: [] });
    } finally {
      setDisconnecting(false);
    }
  }

  async function signOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      window.location.assign("/");
    } finally {
      setSigningOut(false);
    }
  }

  async function deleteAccount() {
    if (deleteConfirmation !== "DELETE") return;
    setDeletingAccount(true);
    setDeleteError("");
    try {
      const response = await fetch("/api/auth/delete-account", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmation: "DELETE" }),
      });
      const value = await response.json() as { error?: string; deleted?: boolean };
      if (!response.ok) {
        if (value.error === "workspace_transfer_required") {
          throw new Error("You are the only owner of a shared workspace. Transfer ownership or contact support before deleting this account.");
        }
        throw new Error("Account deletion could not be completed. Please try again or contact support.");
      }
      window.location.assign("/");
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Account deletion failed.");
      setDeletingAccount(false);
    }
  }

  const errorMessages: Record<string, string> = {
    not_configured: "Google sign-in is not configured yet. The account authentication configuration must be completed first.",
    google_denied: "Google authorization was cancelled.",
    invalid_state: "This authorization link expired or was already used. Please try again.",
    invalid_callback: "Google returned an incomplete authorization response. Please try again.",
    invalid_origin: "This authorization request came from an unrecognized domain.",
    authentication_failed: "We could not complete sign-in. Please try again.",
    google_required_scopes_missing: "Please approve the requested read-only Search Console and Analytics access.",
    google_refresh_token_missing: "Google did not provide offline access. Please try connecting again.",
    google_token_encryption_not_configured: "Secure Google token storage is not configured yet.",
    google_connected: "Google Search Console and Analytics are now connected.",
    google_account_mismatch: "Connect the same Google account you use to sign in to OrgaRank.",
    google_connect_failed: "Google data connection could not be completed. Please try again.",
  };
  const workspace = auth?.workspaces?.[0];
  const activePlan = auth?.user?.plan || DEFAULT_PLAN;
  const trendData = report ? buildDailyTrend({
    range: report.range,
    searchConsoleDaily: report.searchConsole.daily,
    analyticsDaily: report.analytics.daily,
    metric: trendMetric,
  }) : [];
  const trendMax = Math.max(1, ...trendData.map((point) => point.value));
  const trendPoints = trendData.map((point, index) => {
    const x = trendData.length < 2 ? 360 : 18 + (index / (trendData.length - 1)) * 684;
    const y = 144 - (point.value / trendMax) * 112;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const trendLabel = trendMetric === "clicks" ? "Search clicks" : trendMetric === "impressions" ? "Search impressions" : "GA4 sessions";
  const sortedQueries = report ? [...report.searchConsole.queries]
    .filter((item) => item.name.toLowerCase().includes(queryFilter.trim().toLowerCase()))
    .sort((a, b) => (querySort === "position" ? a.position - b.position : b[querySort] - a[querySort]) || a.name.localeCompare(b.name)) : [];
  const sortedPages = report ? [...report.searchConsole.pages]
    .filter((item) => item.name.toLowerCase().includes(pageFilter.trim().toLowerCase()))
    .sort((a, b) => (pageSort === "position" ? a.position - b.position : b[pageSort] - a[pageSort]) || a.name.localeCompare(b.name)) : [];

  return (
    <main className="auth-page">
      <div className="auth-top"><a href="/"><Brand /></a><a className="auth-back" href="/">Back to website <ArrowIcon /></a></div>
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-card-mark"><Brand compact /></div>
        {loading ? (
          <div className="auth-loading" role="status">Checking your session…</div>
        ) : auth?.authenticated ? (
          <>
            <div className="auth-eyebrow"><span /> ACCOUNT READY</div>
            <h1 id="auth-title">Welcome to your workspace.</h1>
            <p className="auth-description">You are signed in as <strong>{auth.user?.email}</strong>.</p>
            {auth.user?.freeGrantEligible === false && <p className="account-retention-note" role="status">The one-time free allowance linked to this Google account has already been claimed. Deleting and recreating the account will not renew it.</p>}
            <div className="workspace-summary">
              <span className="workspace-icon"><GridIcon /></span>
              <span><b>{workspace?.name || "Your workspace"}</b><small>{workspace?.role || "member"} · Personal workspace</small></span>
              <span className="workspace-status"><CheckIcon /> Ready</span>
            </div>
            <section className="plan-overview" aria-labelledby="plan-overview-title">
              <div className="plan-overview-heading">
                <div><span className="plan-eyebrow">ACCOUNT PLAN</span><h2 id="plan-overview-title">{activePlan.name}</h2><p>Your feature access is enforced by the OrgaRank API.</p></div>
                <span className="plan-current-badge">Current plan</span>
              </div>
              <div className="plan-usage-grid">
                <div><small>Report refreshes this month</small><b>{planUsage?.usage.reports.used ?? 0} / {activePlan.limits.reportsPerMonth}</b><span>{planUsage?.usage.reports.remaining ?? activePlan.limits.reportsPerMonth} remaining</span></div>
                <div><small>URL inspections this month</small><b>{planUsage?.usage.urlInspections.used ?? 0} / {activePlan.limits.urlInspectionsPerMonth}</b><span>{activePlan.limits.urlInspectionsPerMonth === 0 ? "Developer plan required" : `${planUsage?.usage.urlInspections.remaining ?? activePlan.limits.urlInspectionsPerMonth} remaining`}</span></div>
                <div><small>Technical audits this month</small><b>{planUsage?.usage.sitemapAudits.used ?? 0} / {activePlan.limits.sitemapAuditsPerMonth}</b><span>{activePlan.limits.sitemapAuditsPerMonth === 0 ? "Developer plan required" : `${planUsage?.usage.sitemapAudits.remaining ?? activePlan.limits.sitemapAuditsPerMonth} remaining`}</span></div>
              </div>
              <div className="plan-comparison-grid">
                {PLAN_CARDS.map((tier) => (
                  <article className={`plan-tier-card ${activePlan.key === tier.key ? "is-current" : ""}`} key={tier.key}>
                    <div><b>{tier.name}</b>{activePlan.key === tier.key && <span>ACTIVE</span>}</div>
                    <strong>{tier.range}</strong>
                    <small>{tier.rows}</small>
                    <small>{tier.reports}</small>
                    <p>{tier.features}</p>
                  </article>
                ))}
              </div>
              <small className="plan-provisioning-note">Paid-plan access is not sold or activated in this build. Developer and Pro entitlements must be granted by a verified subscription system; there is no client-side plan switch.</small>
            </section>
            <div className="connection-placeholder integration-panel">
              <div className="connection-heading"><span className="google-mark">G</span><span><b>Google data sources</b><small>One secure connection for Search Console and Analytics 4</small></span></div>
              {googleNotice && <p className={googleNotice === "google_connected" ? "integration-success" : "integration-error"} role="status">{errorMessages[googleNotice] || "Google data connection needs attention."}</p>}
              {!googleStatus ? (
                <p>Checking your Google data connection…</p>
              ) : !googleStatus.connected ? (
                <>
                  <span className="connection-state">NOT CONNECTED</span>
                  <p>Your account is ready. Connect Google separately when you want to import your Search Console sites and GA4 properties. This requests read-only data access and is not required to create an account.</p>
                  <a className="auth-primary integration-connect" href="/api/google/connect/start"><span className="google-mark">G</span> Connect Google data <ArrowIcon /></a>
                </>
              ) : (
                <>
                  <span className="connection-state integration-connected">CONNECTED</span>
                  <div className="integration-source">
                    <b>Google Search Console</b>
                    <span>{googleStatus.searchConsoleProperties.length} properties discovered</span>
                    <select aria-label="Select Search Console property" value={selectedSite} onChange={(event) => { setSelectedSite(event.target.value); setReport(null); setUrlInspections({}); setSelectedInspectionUrls([]); setInspectionError(""); }}>
                      <option value="">Select a Search Console property</option>
                      {googleStatus.searchConsoleProperties.map((property) => {
                        const id = property.external_id || property.propertyId || "";
                        return <option key={id} value={id}>{property.display_name || property.displayName || id}</option>;
                      })}
                    </select>
                  </div>
                  <div className="integration-source">
                    <b>Google Analytics 4</b>
                    <span>{googleStatus.analyticsProperties.length} properties discovered</span>
                    <select aria-label="Select Google Analytics 4 property" value={selectedAnalytics} onChange={(event) => { setSelectedAnalytics(event.target.value); setReport(null); }}>
                      <option value="">Select a GA4 property</option>
                      {googleStatus.analyticsProperties.map((property) => {
                        const id = property.external_id || property.propertyId || "";
                        return <option key={id} value={id}>{property.display_name || property.displayName || id} · {id}</option>;
                      })}
                    </select>
                  </div>
                  <div className="integration-report-controls">
                    <label htmlFor="report-window">Reporting period</label>
                    <select id="report-window" value={reportWindow} onChange={(event) => { setReportWindow(event.target.value); setReport(null); }}>
                      <option value="7">Last 7 completed days</option>
                      <option value="28">Last 28 completed days</option>
                      <option value="90" disabled={activePlan.maxReportDays < 90}>Last 90 completed days · Developer</option>
                      <option value="180" disabled={activePlan.maxReportDays < 180}>Last 180 completed days · Pro</option>
                      <option value="365" disabled={activePlan.maxReportDays < 365}>Last 365 completed days · Pro</option>
                      <option value="487" disabled={activePlan.maxReportDays < 487}>Last 16 months · Pro</option>
                    </select>
                    <button className="auth-secondary integration-report-button" type="button" onClick={loadReport} disabled={loadingReport || !selectedSite || !selectedAnalytics}>{loadingReport ? "Loading analytics…" : "Load live report"}</button>
                  </div>
                  {report && <div className="integration-report">
                    <div><b>Search Console</b><span>{report.searchConsole.clicks.toLocaleString()} clicks</span><small>{report.searchConsole.impressions.toLocaleString()} impressions · {(report.searchConsole.ctr * 100).toFixed(1)}% CTR · position {report.searchConsole.averagePosition.toFixed(1)}</small></div>
                    <div><b>Google Analytics 4</b><span>{report.analytics.sessions.toLocaleString()} sessions</span><small>{report.analytics.users.toLocaleString()} users · {(report.analytics.engagementRate * 100).toFixed(1)}% engagement · {report.analytics.conversions.toLocaleString()} conversions</small></div>
                    <section className="trend-panel" aria-labelledby="trend-panel-title">
                      <div className="trend-panel-heading">
                        <div><b id="trend-panel-title">Performance trend</b><small>Daily activity across the selected reporting period.</small></div>
                        <div className="trend-metric-switch" role="group" aria-label="Choose trend metric">
                          <button type="button" aria-pressed={trendMetric === "clicks"} onClick={() => setTrendMetric("clicks")}>Clicks</button>
                          <button type="button" aria-pressed={trendMetric === "impressions"} onClick={() => setTrendMetric("impressions")}>Impressions</button>
                          <button type="button" aria-pressed={trendMetric === "sessions"} onClick={() => setTrendMetric("sessions")}>Sessions</button>
                        </div>
                      </div>
                      <div className="trend-chart-summary"><b>{trendLabel}</b><span>{trendData.reduce((sum, point) => sum + point.value, 0).toLocaleString()} total</span></div>
                      {trendData.length ? (
                        <svg className="trend-chart" viewBox="0 0 720 172" role="img" aria-label={`${trendLabel} daily trend from ${trendData[0].date} to ${trendData[trendData.length - 1].date}`}>
                          <line x1="18" y1="32" x2="702" y2="32" />
                          <line x1="18" y1="88" x2="702" y2="88" />
                          <line x1="18" y1="144" x2="702" y2="144" />
                          <polyline points={trendPoints} />
                        </svg>
                      ) : <p className="trend-empty">No daily data is available for this metric in the selected period.</p>}
                      {trendData.length > 0 && <div className="trend-chart-dates"><span>{new Date(`${trendData[0].date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</span><span>{new Date(`${trendData[trendData.length - 1].date}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</span></div>}
                      <small className="trend-chart-note">Dates without a returned Google row are shown as zero. Use the metric switch to compare Search Console and GA4 trends.</small>
                    </section>
                    {activePlan.features.searchIntent && (
                      <section className="plan-insight-panel" aria-labelledby="intent-panel-title">
                        <div className="seo-opportunities-heading"><div><b id="intent-panel-title">Search intent groups</b><span>Rule-based query classification to help prioritize content types; labels are heuristic, not definitive intent.</span></div><span>{report.intentGroups.length} groups</span></div>
                        <div className="plan-insight-grid">
                          {report.intentGroups.map((group) => <article key={group.intent}><b>{group.intent.replaceAll("_", " ")}</b><strong>{group.impressions.toLocaleString()} impressions</strong><small>{group.queryCount} queries · {group.clicks.toLocaleString()} clicks · position {group.averagePosition.toFixed(1)}</small><span>{group.examples.join(" · ")}</span></article>)}
                        </div>
                      </section>
                    )}
                    {activePlan.features.countryDeviceBreakdown && (
                      <section className="plan-insight-panel" aria-labelledby="segment-panel-title">
                        <div className="seo-opportunities-heading"><div><b id="segment-panel-title">Audience search segments</b><span>Search Console country and device performance.</span></div></div>
                        <div className="plan-insight-grid">
                          <article><b>Top countries</b>{report.searchConsole.countryBreakdown.slice(0, 5).map((item) => <span key={item.name}>{item.name} · {item.impressions.toLocaleString()} impressions · {item.clicks.toLocaleString()} clicks</span>)}</article>
                          <article><b>Devices</b>{report.searchConsole.deviceBreakdown.map((item) => <span key={item.name}>{item.name} · {item.impressions.toLocaleString()} impressions · {item.clicks.toLocaleString()} clicks</span>)}</article>
                        </div>
                      </section>
                    )}
                    <div className="integration-breakdowns">
                      <section className="integration-breakdown">
                        <div className="integration-breakdown-heading">
                          <div><b>Top search queries</b><small>Showing {Math.min(25, sortedQueries.length)} of {sortedQueries.length} filtered rows</small></div>
                          {activePlan.features.csvExport ? <button className="report-export-button" type="button" onClick={() => downloadCsv("orgarank-search-queries.csv", sortedQueries)} disabled={!sortedQueries.length}>Export all CSV</button> : <span className="plan-locked-label">Developer feature</span>}
                        </div>
                        <div className="report-table-controls">
                          <input type="search" aria-label="Filter search queries" placeholder="Filter queries…" value={queryFilter} onChange={(event) => setQueryFilter(event.target.value)} />
                          <select aria-label="Sort search queries" value={querySort} onChange={(event) => setQuerySort(event.target.value as typeof querySort)}>
                            <option value="clicks">Sort: clicks</option><option value="impressions">Sort: impressions</option><option value="ctr">Sort: CTR</option><option value="position">Sort: position</option>
                          </select>
                        </div>
                        {sortedQueries.length ? <div className="integration-table-wrap"><table><thead><tr><th>Query</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Position</th></tr></thead><tbody>{sortedQueries.slice(0, 25).map((item) => <tr key={item.name}><td>{item.name}</td><td>{item.clicks.toLocaleString()}</td><td>{item.impressions.toLocaleString()}</td><td>{(item.ctr * 100).toFixed(1)}%</td><td>{item.position.toFixed(1)}</td></tr>)}</tbody></table></div> : <p>No query rows were returned for this period.</p>}
                      </section>
                      <section className="integration-breakdown">
                        <div className="integration-breakdown-heading">
                          <div><b>Top pages</b><small>Showing {Math.min(25, sortedPages.length)} of {sortedPages.length} filtered rows</small></div>
                          {activePlan.features.csvExport ? <button className="report-export-button" type="button" onClick={() => downloadCsv("orgarank-search-pages.csv", sortedPages)} disabled={!sortedPages.length}>Export all CSV</button> : <span className="plan-locked-label">Developer feature</span>}
                        </div>
                        <div className="report-table-controls">
                          <input type="search" aria-label="Filter pages" placeholder="Filter page URLs…" value={pageFilter} onChange={(event) => setPageFilter(event.target.value)} />
                          <select aria-label="Sort pages" value={pageSort} onChange={(event) => setPageSort(event.target.value as typeof pageSort)}>
                            <option value="clicks">Sort: clicks</option><option value="impressions">Sort: impressions</option><option value="ctr">Sort: CTR</option><option value="position">Sort: position</option>
                          </select>
                        </div>
                        {activePlan.features.urlInspection ? <small>Inspect URL checks Google's indexed version only; it does not test the live page or request indexing. Each inspection uses your monthly URL Inspection allowance.</small> : <div className="plan-locked-feature"><b>Developer feature · Google URL Inspection</b><span>Inspect Google's indexed version for individual pages. Developer includes 25 inspections/month; Pro includes 500.</span></div>}
                        {activePlan.features.bulkUrlInspection && <div className="bulk-inspection-controls"><button className="report-export-button" type="button" onClick={inspectSelectedUrls} disabled={!selectedInspectionUrls.length || Boolean(inspectingUrl)}>Inspect selected ({selectedInspectionUrls.length}/20)</button><small>Pro bulk mode · up to 20 URLs per batch · processed sequentially to respect Google's API quota.</small></div>}
                        <div className="technical-audit-controls">
                          {activePlan.features.technicalSeoAudit
                            ? <button className="report-export-button" type="button" onClick={runTechnicalAudit} disabled={runningTechnicalAudit || Boolean(inspectingUrl) || !sortedPages.length}>{runningTechnicalAudit ? "Auditing…" : `Run Technical SEO Audit · sample ${Math.min(activePlan.key === "pro" ? 20 : 10, sortedPages.length)} URLs`}</button>
                            : <span className="plan-locked-label">Developer feature · Sitemap and indexability audit</span>}
                          <small>Checks Search Console sitemap health and a bounded sample of indexed URLs. Developer: 10 URLs · Pro: 20 URLs. URL checks use your existing monthly inspection allowance.</small>
                        </div>
                        {technicalAuditError && <p className="integration-error" role="alert">{technicalAuditError}</p>}
                        {technicalAudit && <section className="technical-audit-results" aria-label="Technical SEO audit results">
                          <div className="technical-audit-heading"><b>Technical SEO Audit</b><span>{new Date(technicalAudit.generatedAt).toLocaleString()}</span></div>
                          <div className="technical-audit-summary">
                            <div><small>Sitemaps</small><b>{technicalAudit.sitemapSummary.count}</b></div>
                            <div><small>Submitted URLs</small><b>{technicalAudit.sitemapSummary.submitted.toLocaleString()}</b></div>
                            <div><small>Indexed URLs</small><b>{technicalAudit.sitemapSummary.indexed.toLocaleString()}</b></div>
                            <div><small>Sitemap errors</small><b>{technicalAudit.sitemapSummary.errors}</b></div>
                            <div><small>Sample inspected</small><b>{technicalAudit.inspectedUrlCount}</b></div>
                            <div><small>Findings</small><b>{technicalAudit.findings.length}</b></div>
                          </div>
                          {technicalAudit.findings.length ? <div className="technical-audit-findings">{technicalAudit.findings.map((finding, index) => <article key={`${finding.id}-${index}`}><div><b>{finding.title}</b><span className={`audit-severity ${finding.severity}`}>{finding.severity}</span></div>{finding.target && <small>{finding.target}</small>}<p>{finding.evidence}</p><small>Recommended review: {finding.recommendation}</small></article>)}</div> : <p>No issues were detected in the submitted sitemaps or sampled URLs. This is not a full-site crawl.</p>}
                          {technicalAudit.sitemaps.length > 0 && <div className="technical-audit-sitemaps"><b>Submitted sitemaps</b>{technicalAudit.sitemaps.map((sitemap) => <div key={sitemap.path}><span>{sitemap.path}</span><small>{sitemap.errors} errors · {sitemap.warnings} warnings · {sitemap.contents.reduce((total, item) => total + item.indexed, 0).toLocaleString()} indexed</small></div>)}</div>}
                          <small className="technical-audit-scope">{technicalAudit.scopeNote}</small>
                        </section>}
                        {sortedPages.length ? <div className="integration-table-wrap"><table><thead><tr>{activePlan.features.bulkUrlInspection && <th>Select</th>}<th>Page</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Position</th>{activePlan.features.urlInspection && <th>Google index</th>}</tr></thead><tbody>{sortedPages.slice(0, 25).map((item) => <tr key={item.name}>{activePlan.features.bulkUrlInspection && <td><input type="checkbox" aria-label={`Select ${item.name} for bulk URL inspection`} checked={selectedInspectionUrls.includes(item.name)} disabled={!selectedInspectionUrls.includes(item.name) && selectedInspectionUrls.length >= 20} onChange={(event) => setSelectedInspectionUrls((current) => event.target.checked ? [...current, item.name] : current.filter((value) => value !== item.name))} /></td>}<td>{item.name}</td><td>{item.clicks.toLocaleString()}</td><td>{item.impressions.toLocaleString()}</td><td>{(item.ctr * 100).toFixed(1)}%</td><td>{item.position.toFixed(1)}</td>{activePlan.features.urlInspection && <td><button className="url-inspect-button" type="button" onClick={() => inspectUrl(item.name)} disabled={Boolean(inspectingUrl)}>{inspectingUrl === item.name ? "Inspecting…" : urlInspections[item.name] ? "Refresh status" : "Inspect URL"}</button></td>}</tr>)}</tbody></table></div> : <p>No page rows were returned for this period.</p>}
                        {inspectionError && <p className="integration-error" role="alert">{inspectionError}</p>}
                        {Object.entries(urlInspections).map(([url, result]) => (
                          <article className="url-inspection-result" key={url}>
                            <div className="url-inspection-heading"><b>{url}</b><span className={`url-verdict ${result.indexStatus.verdict.toLowerCase()}`}>{result.indexStatus.verdict}</span></div>
                            <p>{result.indexStatus.coverageState || "Google has not provided a coverage state for this URL."}</p>
                            <div className="url-inspection-grid">
                              <span>Robots: <b>{result.indexStatus.robotsTxtState || "—"}</b></span>
                              <span>Indexing: <b>{result.indexStatus.indexingState || "—"}</b></span>
                              <span>Fetch: <b>{result.indexStatus.pageFetchState || "—"}</b></span>
                              <span>Rich results: <b>{result.richResultsVerdict || "—"}</b></span>
                            </div>
                            {result.indexStatus.lastCrawlTime && <small>Last crawled: {new Date(result.indexStatus.lastCrawlTime).toLocaleString()}</small>}
                            {result.indexStatus.googleCanonical && result.indexStatus.userCanonical && result.indexStatus.googleCanonical !== result.indexStatus.userCanonical && <p className="url-canonical-warning">Canonical mismatch: Google selected {result.indexStatus.googleCanonical}, while the page declares {result.indexStatus.userCanonical}.</p>}
                            {result.inspectionResultLink && <a className="url-inspection-link" href={result.inspectionResultLink} target="_blank" rel="noreferrer">Open full inspection in Search Console</a>}
                          </article>
                        ))}
                      </section>
                    </div>
                    <section className="seo-opportunities" aria-labelledby="seo-opportunities-title">
                      <div className="seo-opportunities-heading">
                        <div><b id="seo-opportunities-title">SEO opportunities</b><span>Priorities generated from this property's actual Search Console data.</span></div>
                        <span>{report.opportunities.length} found</span>
                      </div>
                      {report.opportunities.length ? report.opportunities.map((item) => (
                        <article className="seo-opportunity" key={item.id}>
                          <div className="seo-opportunity-top">
                            <span className={`seo-priority ${item.priority}`}>{item.priority} priority</span>
                            <span className="seo-opportunity-kind">{item.type.replaceAll("_", " ")}</span>
                          </div>
                          <b className="seo-opportunity-target">{item.target}</b>
                          <p>{item.reason}</p>
                          <div className="seo-opportunity-evidence">
                            <span>{item.evidence.impressions.toLocaleString()} impressions</span>
                            <span>{item.evidence.clicks.toLocaleString()} clicks</span>
                            <span>{(item.evidence.ctr * 100).toFixed(1)}% CTR</span>
                            <span>Position {item.evidence.position.toFixed(1)}</span>
                          </div>
                          {item.evidence.propertyCtr !== undefined && <small>Compared with this property's overall CTR of {(item.evidence.propertyCtr * 100).toFixed(1)}%.</small>}
                          <div className="seo-opportunity-action"><b>Suggested next step</b><span>{item.nextStep}</span></div>
                        </article>
                      )) : <p>No qualifying opportunities were found in the returned rows for this date range. This does not mean the site has no SEO issues.</p>}
                    </section>
{activePlan.features.keywordCannibalization ? (
                    <section className="cannibalization-tool" aria-labelledby="cannibalization-title">
                      <div className="seo-opportunities-heading">
                        <div><b id="cannibalization-title">Keyword cannibalization</b><span>Potential query overlap detected from Search Console query-to-page data.</span></div>
                        <span>{report.cannibalization.length} flagged</span>
                      </div>
                      {report.cannibalization.length ? report.cannibalization.map((finding) => (
                        <article className="cannibalization-card" key={finding.id}>
                          <div className="seo-opportunity-top">
                            <span className={`seo-priority ${finding.signal === "stronger" ? "high" : "medium"}`}>{finding.signal === "stronger" ? "Review first" : "Monitor"}</span>
                            <span className="seo-opportunity-kind">{finding.pageCount} landing pages</span>
                          </div>
                          <b className="seo-opportunity-target">{finding.query}</b>
                          <p>{finding.reason}</p>
                          <div className="seo-opportunity-evidence">
                            <span>{finding.totalImpressions.toLocaleString()} impressions</span>
                            <span>{finding.totalClicks.toLocaleString()} clicks</span>
                            <span>{(finding.distribution.leadingPageShare * 100).toFixed(0)}% leading page share</span>
                          </div>
                          <div className="cannibalization-pages">
                            {finding.pages.map((page) => (
                              <div key={page.url}>
                                <span>{page.url}</span>
                                <small>{page.impressions.toLocaleString()} impressions · position {page.position.toFixed(1)}</small>
                              </div>
                            ))}
                          </div>
                          <div className="seo-opportunity-action"><b>Recommended review</b><span>{finding.recommendation}</span></div>
                        </article>
                      )) : <p>No potential query overlap met the minimum data thresholds in the returned rows. This is not a site-wide guarantee that cannibalization is absent.</p>}
                      <small>These are review signals, not proof of a ranking conflict. Search Console returns a bounded top-row dataset.</small>
                    </section>

                    ) : (
                      <div className="plan-locked-feature"><b>Developer feature · Keyword cannibalization</b><span>Upgrade to Developer for query-to-page overlap analysis across your Search Console data.</span></div>
                    )}
{activePlan.features.contentDecay ? (
                    <section className="content-decay-tool" aria-labelledby="content-decay-title">
                      <div className="seo-opportunities-heading">
                        <div><b id="content-decay-title">Content decay monitor</b><span>Period-over-period declines in organic search performance.</span></div>
                        <span>{report.contentDecay.findings.length} flagged</span>
                      </div>
                      <p className="content-decay-period">Compared with {report.contentDecay.previousRange.startDate} – {report.contentDecay.previousRange.endDate}</p>
                      {report.contentDecay.findings.length ? report.contentDecay.findings.map((finding) => (
                        <article className="content-decay-card" key={finding.id}>
                          <div className="seo-opportunity-top">
                            <span className={`seo-priority ${finding.signal === "stronger" ? "high" : "medium"}`}>{finding.signal === "stronger" ? "Priority review" : "Review"}</span>
                          </div>
                          <b className="seo-opportunity-target">{finding.url}</b>
                          <div className="content-decay-comparison">
                            <div><small>Previous clicks</small><b>{finding.previous.clicks.toLocaleString()}</b><small>{finding.previous.impressions.toLocaleString()} impressions</small></div>
                            <div><small>Current clicks</small><b>{finding.current.clicks.toLocaleString()}</b><small>{finding.current.impressions.toLocaleString()} impressions</small></div>
                            <div><small>Impressions change</small><b className="content-decay-negative">{(finding.changes.impressionsPercent * 100).toFixed(0)}%</b><small>Average position {finding.previous.position.toFixed(1)} → {finding.current.position.toFixed(1)}</small></div>
                          </div>
                          <p>{finding.reason}</p>
                          <div className="seo-opportunity-action"><b>Recommended review</b><span>{finding.recommendation}</span></div>
                        </article>
                      )) : <p>No significant declines met the comparison thresholds for pages present in both periods.</p>}
                      <small>{report.contentDecay.coverageNote} Declines can reflect seasonality, demand shifts or reporting changes; review before editing content.</small>
                    </section>

                    ) : (
                      <div className="plan-locked-feature"><b>Developer feature · Content decay</b><span>Compare landing-page performance against the previous equal-length reporting period.</span></div>
                    )}
{activePlan.features.queryDecay ? (
                    <section className="content-decay-tool" aria-labelledby="query-decay-title">
                      <div className="seo-opportunities-heading">
                        <div><b id="query-decay-title">Search query decline monitor</b><span>Queries losing organic visibility compared with the previous equal-length period.</span></div>
                        <span>{report.queryDecay.findings.length} flagged</span>
                      </div>
                      <p className="content-decay-period">Compared with {report.queryDecay.previousRange.startDate} – {report.queryDecay.previousRange.endDate}</p>
                      {report.queryDecay.findings.length ? report.queryDecay.findings.map((finding) => (
                        <article className="content-decay-card" key={finding.id}>
                          <div className="seo-opportunity-top">
                            <span className={`seo-priority ${finding.signal === "stronger" ? "high" : "medium"}`}>{finding.signal === "stronger" ? "Priority review" : "Review"}</span>
                          </div>
                          <b className="seo-opportunity-target">{finding.query}</b>
                          <div className="content-decay-comparison">
                            <div><small>Previous clicks</small><b>{finding.previous.clicks.toLocaleString()}</b><small>{finding.previous.impressions.toLocaleString()} impressions</small></div>
                            <div><small>Current clicks</small><b>{finding.current.clicks.toLocaleString()}</b><small>{finding.current.impressions.toLocaleString()} impressions</small></div>
                            <div><small>Impressions change</small><b className="content-decay-negative">{(finding.changes.impressionsPercent * 100).toFixed(0)}%</b><small>Average position {finding.previous.position.toFixed(1)} → {finding.current.position.toFixed(1)}</small></div>
                          </div>
                          <p>{finding.reason}</p>
                          <div className="seo-opportunity-action"><b>Recommended review</b><span>{finding.recommendation}</span></div>
                        </article>
                      )) : <p>No significant query declines met the comparison thresholds.</p>}
                      <small>{report.queryDecay.coverageNote} Search demand and seasonality can change; review before editing pages.</small>
                    </section>

                    ) : (
                      <div className="plan-locked-feature"><b>Developer feature · Search query decline</b><span>Find queries losing impressions, clicks or ranking visibility against the previous period.</span></div>
                    )}
                    <small>Reporting period: {report.range.startDate} – {report.range.endDate}. Opportunities use transparent product heuristics on the returned top rows; they are not ranking guarantees or traffic forecasts.</small>
                  </div>}
                  {googleStatus.error && <p className="integration-error">{googleStatus.error}</p>}
                  <div className="integration-actions">
                    <button className="auth-secondary" type="button" onClick={discoverProperties} disabled={discovering}>{discovering ? "Discovering…" : "Refresh properties"}</button>
                    <button className="auth-secondary" type="button" onClick={disconnectGoogle} disabled={disconnecting}>{disconnecting ? "Disconnecting…" : "Disconnect Google"}</button>
                  </div>
                </>
              )}
            </div>
            <button className="auth-secondary" type="button" onClick={signOut} disabled={signingOut}>{signingOut ? "Signing out…" : "Sign out"}</button>
            <section className="account-danger-zone" aria-labelledby="delete-account-title">
              <h2 id="delete-account-title">Delete account</h2>
              <p>Permanently delete your OrgaRank account, personal workspace, sessions and locally stored Google connection data. Google token revocation is attempted before local deletion.</p>
              <p className="account-retention-note">Deleting and recreating an account does not reset a one-time free allowance. A one-way hash of your Google account identifier is retained for up to 24 months after deletion to prevent repeated free sign-ups. See the <a href="/privacy.html">Privacy Policy</a>.</p>
              {!showDeleteAccount ? (
                <button className="account-delete-trigger" type="button" onClick={() => setShowDeleteAccount(true)}>Delete my account</button>
              ) : (
                <div className="account-delete-confirm">
                  <label htmlFor="delete-account-confirmation">Type DELETE to confirm</label>
                  <input id="delete-account-confirmation" className="account-delete-input" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} autoComplete="off" />
                  {deleteError && <p className="integration-error" role="alert">{deleteError}</p>}
                  <div className="account-delete-actions">
                    <button className="auth-secondary" type="button" onClick={() => { setShowDeleteAccount(false); setDeleteConfirmation(""); setDeleteError(""); }} disabled={deletingAccount}>Cancel</button>
                    <button className="account-delete-trigger" type="button" onClick={deleteAccount} disabled={deletingAccount || deleteConfirmation !== "DELETE"}>{deletingAccount ? "Deleting…" : "Permanently delete account"}</button>
                  </div>
                </div>
              )}
            </section>
          </>
        ) : (
          <>
            <div className="auth-eyebrow"><span /> YOUR SEARCH WORKSPACE</div>
            <h1 id="auth-title">A clearer view of organic search starts here.</h1>
            <p className="auth-description">Sign in with Google. Your first sign-in creates a private workspace for your account.</p>
            {error && <div className="auth-message" role="alert">{errorMessages[error] || "Sign-in could not be completed."}</div>}
            {auth?.setupRequired ? (
              <div className="auth-message auth-message-muted">Account setup is not active yet. The database and Google OAuth credentials must be configured before sign-in can begin.</div>
            ) : (
              <a className="auth-primary" href="/api/auth/google/start"><span className="google-mark">G</span> Continue with Google <ArrowIcon /></a>
            )}
            <p className="auth-legal">By continuing, you agree to our <a href="/terms.html">Terms of Service</a> and acknowledge our <a href="/privacy.html">Privacy Policy</a>.</p>
          </>
        )}
      </section>
      <footer className="auth-footer">ORGANIC SEARCH INTELLIGENCE <span>·</span> ORGARANK</footer>
    </main>
  );
}

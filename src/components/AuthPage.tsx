import { useEffect, useRef, useState } from "react";
import {
  AlertTriangleIcon,
  AnalyticsIcon,
  ArrowIcon,
  ArrowLeftIcon,
  BarChartIcon,
  BellIcon,
  BookmarkIcon,
  Brand,
  CalendarIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  CreditCardIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FileSearchIcon,
  FolderTreeIcon,
  GitCompareIcon,
  GlobeIcon,
  GoogleBadgeIcon,
  GridIcon,
  InfoIcon,
  LayersIcon,
  LockIcon,
  LogOutIcon,
  MaximizeIcon,
  MinimizeIcon,
  MonitorIcon,
  MoonIcon,
  PanelLeftIcon,
  PrinterIcon,
  PulseIcon,
  RefreshIcon,
  SearchConsoleIcon,
  SearchIcon,
  ShieldCheckIcon,
  SlidersIcon,
  SmartphoneIcon,
  SunIcon,
  TabletIcon,
  TargetIcon,
  TrashIcon,
  TrendingDownIcon,
  UnlinkIcon,
} from "./Brand";
import {
  ChangeLogPanel,
  type SeoAnnotation,
  type SeoAnnotationCategory,
  type SeoAnnotationStatus,
  type SeoAnnotationMeasurement,
  type SeoActionBaseline,
  type SeoActionMetrics,
  type SeoOpportunityContext,
} from "./ChangeLogPanel";
import {
  ReportsSharePanel,
  type ShareLinkItem,
} from "./ReportsSharePanel";
import {
  AlertsHistoryPanel,
  type ReportSnapshotItem,
} from "./AlertsHistoryPanel";
import { WatchlistActionPanel } from "./WatchlistActionPanel";
import { ClustersGroupsPanel } from "./ClustersGroupsPanel";
import {
  AgencyHubPanel,
  type AgencyBranding,
  type NotificationChannel,
  type TeamInvite,
  type TeamMember,
} from "./AgencyHubPanel";
import {
  AnimatedNumber,
  BrandSplitDonut,
  CommandPalette,
  HealthScoreRing,
  KpiSparkline,
  OpportunityScatterChart,
  PositionDistributionChart,
  SmoothTrendChart,
  ToastStack,
  WorkspaceReportSkeleton,
  type PaletteItem,
  type ToastMessage,
} from "./WorkspaceVisuals";
import {
  ClickLiftSimulator,
  FloatingBulkDock,
  applyThemeWithWipe,
  useGlobalSpotlight,
} from "./MotionPrimitives";
import { PWAInstallButton } from "./PWAControls";
import {
  CalendarHeatmapSvg,
  FacetedFilterBuilder,
  OrganicFunnelSvg,
  ShareableStatCardModal,
  ShortcutCheatSheetModal,
} from "./Phase6Visuals";
import { StrategyLabPanel } from "./StrategyLabPanel";
import { TRANSLATIONS } from "../lib/i18n";
import { getGoogleSetupState } from "../lib/google-setup-state.js";
import {
  createGoogleReportRequestKey,
  getUnambiguousGooglePropertyId,
  isGooglePropertySelected,
  shouldAutoGenerateGoogleReport,
} from "../lib/report-auto-load.js";
import { clearPlanIntent, normalizePlanIntent, rememberPlanIntentFromSearch } from "../lib/plan-intent.js";
import {
  buildPrioritizedActionPlan,
  type WatchlistKind,
  type WatchlistTarget,
} from "../lib/action-plan.js";
import {
  computeOrganicHealthScore,
  DEFAULT_ALERT_RULES,
  detectDailyAnomalies,
  type AlertRules,
} from "../lib/anomaly-health.js";
import {
  buildContentGroups,
  buildKeywordClusters,
  buildPeriodComparison,
} from "../lib/content-groups.js";
import { buildDailyTrend } from "../lib/daily-trends.js";
import { buildCsv } from "../lib/report-export.js";
import {
  joinGscWithGa4LandingPages,
  type PageAttributionResult,
  type PageAttributionRow,
} from "../lib/page-attribution.js";
import {
  estimateOpportunityImpact,
  parseBrandTerms,
  segmentQueriesByBrand,
} from "../lib/seo-intelligence.js";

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
    landingPages?: Array<{ path: string; sessions: number; users: number; engagementRate: number; conversions: number }>;
  };
  pageAttribution?: PageAttributionResult;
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

type WorkspaceSection = "overview" | "queries" | "pages" | "clusters" | "opportunities" | "watchlist" | "alerts" | "annotations" | "reports" | "cannibalization" | "decay" | "audit" | "lab" | "agency" | "account";
type DrawerContent =
  | { kind: "opportunity"; item: SeoOpportunity }
  | { kind: "inspection"; url: string; result: UrlInspectionResult }
  | { kind: "row"; rowKind: "query" | "page"; row: GoogleSearchBreakdown }
  | null;

const DEFAULT_PLAN: PlanEntitlements = {
  key: "free",
  name: "Free",
  maxReportDays: 487,
  limits: { queryRows: 25, pageRows: 100, queryPageRows: 0, reportsPerMonth: 30, urlInspectionsPerMonth: 0, sitemapAuditsPerMonth: 0 },
  features: { seoOpportunities: true, keywordCannibalization: false, contentDecay: false, queryDecay: false, csvExport: false, urlInspection: false, bulkUrlInspection: false, searchIntent: false, countryDeviceBreakdown: false, technicalSeoAudit: false },
};
const PLAN_CARDS = [
  { key: "free", name: "Free", range: "16 months", monthlyPrice: "$0", annualPrice: "$0", annualEquivalent: "$0", rows: "25 queries · 100 pages", reports: "30 report refreshes / month", features: "SEO opportunities and core Search Console + GA4 overview" },
  { key: "developer", name: "Developer", range: "16 months", monthlyPrice: "$9.99", annualPrice: "$99", annualEquivalent: "$8.25", rows: "1,000 query and page rows", reports: "300 reports · 25 URL inspections · 5 technical audits / month", features: "Cannibalization, content/query decline, sitemap health audit and CSV exports" },
  { key: "pro", name: "Pro", range: "16 months", monthlyPrice: "$19.99", annualPrice: "$199", annualEquivalent: "$16.58", rows: "Up to 25,000 rows", reports: "2,000 reports · 500 URL inspections · 30 technical audits / month", features: "Everything in Developer plus 20-URL audits, bulk URL Inspection, Search Intent and country/device analysis" },
] as const;

const WORKSPACE_NAV_GROUPS: Array<{
  label: string;
  items: Array<{ id: WorkspaceSection; label: string; icon: typeof GridIcon }>;
}> = [
  {
    label: "Analyze",
    items: [
      { id: "overview", label: "Overview", icon: GridIcon },
      { id: "queries", label: "Queries", icon: SearchIcon },
      { id: "pages", label: "Pages", icon: BarChartIcon },
      { id: "clusters", label: "Clusters & groups", icon: FolderTreeIcon },
    ],
  },
  {
    label: "Act",
    items: [
      { id: "opportunities", label: "Opportunities", icon: TargetIcon },
      { id: "watchlist", label: "Action plan", icon: BookmarkIcon },
      { id: "cannibalization", label: "Cannibalization", icon: LayersIcon },
      { id: "decay", label: "Decay monitor", icon: TrendingDownIcon },
      { id: "audit", label: "Technical audit", icon: ShieldCheckIcon },
      { id: "lab", label: "Strategy lab", icon: SlidersIcon },
    ],
  },
  {
    label: "Monitor & share",
    items: [
      { id: "alerts", label: "Alerts & history", icon: BellIcon },
      { id: "annotations", label: "Change log", icon: CalendarIcon },
      { id: "reports", label: "Reports & PDF", icon: PrinterIcon },
    ],
  },
  {
    label: "Workspace",
    items: [
      { id: "account", label: "Plan & account", icon: CreditCardIcon },
    ],
  },
];
const WORKSPACE_NAV = WORKSPACE_NAV_GROUPS.flatMap((group) => group.items);

export default function AuthPage() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<WorkspaceSection>("overview");
  const [drawer, setDrawer] = useState<DrawerContent>(null);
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
  const [loadedReportKey, setLoadedReportKey] = useState("");
  const [reportError, setReportError] = useState("");
  const reportRequestIdRef = useRef(0);
  const lastAutoReportKeyRef = useRef("");
  const reportCacheRef = useRef(new Map<string, GoogleReport>());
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
  const [brandTerms, setBrandTerms] = useState<string[]>([]);
  const [brandTermsInput, setBrandTermsInput] = useState("");
  const [brandSegment, setBrandSegment] = useState<"all" | "non_branded" | "branded">("all");
  const [savingBrandTerms, setSavingBrandTerms] = useState(false);
  const [brandTermsStatus, setBrandTermsStatus] = useState("");
  const [annotations, setAnnotations] = useState<SeoAnnotation[]>([]);
  const [savingAnnotation, setSavingAnnotation] = useState(false);
  const [annotationError, setAnnotationError] = useState("");
  const [annotationMeasurements, setAnnotationMeasurements] = useState<SeoAnnotationMeasurement[]>([]);
  const [savingAnnotationMeasurementId, setSavingAnnotationMeasurementId] = useState<string | null>(null);
  const [annotationMeasurementError, setAnnotationMeasurementError] = useState("");
  const [annotationPrefill, setAnnotationPrefill] = useState<{
    title: string;
    target: string;
    category: SeoAnnotationCategory;
    notes: string;
    opportunity?: SeoOpportunityContext | null;
  } | null>(null);
  const [attributionFilter, setAttributionFilter] = useState<"all" | "high_traffic_low_conv" | "high_converting">("all");
  const [shares, setShares] = useState<ShareLinkItem[]>([]);
  const [creatingShare, setCreatingShare] = useState(false);
  const [shareError, setShareError] = useState("");
  const [latestShareUrl, setLatestShareUrl] = useState("");
  const [alertRules, setAlertRules] = useState<AlertRules>(DEFAULT_ALERT_RULES);
  const [savingRules, setSavingRules] = useState(false);
  const [rulesStatus, setRulesStatus] = useState("");
  const [snapshots, setSnapshots] = useState<ReportSnapshotItem[]>([]);
  const [savingSnapshot, setSavingSnapshot] = useState(false);
  const [snapshotError, setSnapshotError] = useState("");
  const [watchlist, setWatchlist] = useState<WatchlistTarget[]>([]);
  const [savingTarget, setSavingTarget] = useState(false);
  const [watchlistError, setWatchlistError] = useState("");
  const [compareMode, setCompareMode] = useState(false);
  const [branding, setBranding] = useState<AgencyBranding>({
    agencyName: "",
    logoUrl: "",
    accentColor: "#1c3026",
    hideOrgarankBrand: false,
    footerNote: "",
  });
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingStatus, setBrandingStatus] = useState("");
  const [channels, setChannels] = useState<NotificationChannel[]>([]);
  const [channelStatus, setChannelStatus] = useState("");
  const [teamRole, setTeamRole] = useState<"owner" | "admin" | "member">("owner");
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [teamStatus, setTeamStatus] = useState("");
  const [billingStatus, setBillingStatus] = useState<{
    configured: boolean;
    activePlan: string;
    availablePlans: { developer: boolean; pro: boolean; billingPeriods?: { monthly: boolean; annual: boolean } };
  } | null>(null);
  const [billingNotice, setBillingNotice] = useState("");
  const [billingPeriod, setBillingPeriod] = useState<"monthly" | "annual">("monthly");
  const [requestedPlan, setRequestedPlan] = useState<"developer" | "pro" | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("orgarank-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem("orgarank-rail-collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [presentationMode, setPresentationMode] = useState(false);
  const [tableDensity, setTableDensity] = useState<"comfortable" | "compact">(() => {
    try {
      return localStorage.getItem("orgarank-table-density") === "compact" ? "compact" : "comfortable";
    } catch {
      return "comfortable";
    }
  });
  const [accentTheme, setAccentTheme] = useState<"forest" | "sage" | "slate" | "amber">(() => {
    try {
      const saved = localStorage.getItem("orgarank-accent");
      return saved === "sage" || saved === "slate" || saved === "amber" ? saved : "forest";
    } catch {
      return "forest";
    }
  });
  const [rtlMode, setRtlMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem("orgarank-rtl") === "1";
    } catch {
      return false;
    }
  });
  const [focusCanvas, setFocusCanvas] = useState(false);
  const [splitCompare, setSplitCompare] = useState(false);
  const [statCardOpen, setStatCardOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [sandboxPreview, setSandboxPreview] = useState(false);
  const t = TRANSLATIONS[rtlMode ? "ar" : "en"];
  const [queryChips, setQueryChips] = useState<string[]>([]);
  const [bentoOrder, setBentoOrder] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem("orgarank-bento-order") || "null");
      if (Array.isArray(raw) && raw.length === 4) return raw;
    } catch {
      // ignore
    }
    return ["kpis", "heatmap", "funnel", "positions"];
  });
  const [draggedCard, setDraggedCard] = useState<string | null>(null);

  useGlobalSpotlight();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.accent = accentTheme;
    try {
      localStorage.setItem("orgarank-accent", accentTheme);
    } catch {
      // ignore
    }
  }, [accentTheme]);

  useEffect(() => {
    document.documentElement.dir = rtlMode ? "rtl" : "ltr";
    document.documentElement.lang = rtlMode ? "ar" : "en";
    try {
      localStorage.setItem("orgarank-rtl", rtlMode ? "1" : "0");
    } catch {
      // ignore
    }
  }, [rtlMode]);

  useEffect(() => {
    try {
      localStorage.setItem("orgarank-bento-order", JSON.stringify(bentoOrder));
    } catch {
      // ignore
    }
  }, [bentoOrder]);

  useEffect(() => {
    try {
      localStorage.setItem("orgarank-rail-collapsed", sidebarCollapsed ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [sidebarCollapsed]);

  useEffect(() => {
    try {
      localStorage.setItem("orgarank-table-density", tableDensity);
    } catch {
      // ignore storage errors
    }
  }, [tableDensity]);

  const params = new URLSearchParams(window.location.search);
  const error = params.get("error");
  const googleNotice = params.get("google");

  useEffect(() => {
    try {
      const pending = rememberPlanIntentFromSearch(window.location.search, window.sessionStorage);
      if (pending) setRequestedPlan(pending);
    } catch {
      const requested = normalizePlanIntent(new URLSearchParams(window.location.search).get("plan"));
      if (requested) setRequestedPlan(requested);
    }
  }, []);

  useEffect(() => {
    if (!auth?.authenticated || !requestedPlan) return;
    setActiveSection("account");
    try {
      clearPlanIntent(window.sessionStorage);
    } catch {
      // The in-memory selection still takes the user to Plan & Account.
    }
  }, [auth?.authenticated, requestedPlan]);

  function pushToast(text: string, tone: ToastMessage["tone"] = "success") {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((curr) => [...curr.slice(-2), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((curr) => curr.filter((item) => item.id !== id));
    }, 3400);
  }

  function dismissToast(id: string) {
    setToasts((curr) => curr.filter((item) => item.id !== id));
  }

  useEffect(() => {
    let pendingG = false;
    let gTimer = 0;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (event.key === "Escape") {
        setDrawer(null);
        setPaletteOpen(false);
        setShortcutsOpen(false);
        setStatCardOpen(false);
        setFocusCanvas(false);
        return;
      }
      if (typing) return;

      const k = event.key.toLowerCase();
      if (event.key === "?") {
        event.preventDefault();
        setShortcutsOpen((open) => !open);
        return;
      }
      if (k === "f" && !event.metaKey && !event.ctrlKey) {
        setFocusCanvas((curr) => !curr);
        return;
      }
      if (pendingG) {
        pendingG = false;
        window.clearTimeout(gTimer);
        if (k === "o") setActiveSection("overview");
        else if (k === "q") setActiveSection("queries");
        else if (k === "p") setActiveSection("pages");
        else if (k === "l") setActiveSection("lab");
        return;
      }
      if (k === "g") {
        pendingG = true;
        gTimer = window.setTimeout(() => { pendingG = false; }, 900);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(gTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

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
    fetch("/api/workspace/brand-terms", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ terms: string[] }> : null)
      .then((value) => {
        if (active && value?.terms) {
          setBrandTerms(value.terms);
          setBrandTermsInput(value.terms.join(", "));
        }
      })
      .catch(() => {});
    fetch("/api/workspace/annotations", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ annotations: SeoAnnotation[] }> : null)
      .then((value) => {
        if (active && Array.isArray(value?.annotations)) setAnnotations(value.annotations);
      })
      .catch(() => {});
    fetch("/api/workspace/annotation-measurements", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ measurements: SeoAnnotationMeasurement[] }> : null)
      .then((value) => {
        if (active && Array.isArray(value?.measurements)) setAnnotationMeasurements(value.measurements);
      })
      .catch(() => {});
    fetch("/api/workspace/shares", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ shares: ShareLinkItem[] }> : null)
      .then((value) => {
        if (active && Array.isArray(value?.shares)) setShares(value.shares);
      })
      .catch(() => {});
    fetch("/api/workspace/alert-rules", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ rules: AlertRules }> : null)
      .then((value) => {
        if (active && value?.rules) setAlertRules(value.rules);
      })
      .catch(() => {});
    fetch("/api/workspace/snapshots", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ snapshots: ReportSnapshotItem[] }> : null)
      .then((value) => {
        if (active && Array.isArray(value?.snapshots)) setSnapshots(value.snapshots);
      })
      .catch(() => {});
    fetch("/api/workspace/watchlist", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ items: WatchlistTarget[] }> : null)
      .then((value) => {
        if (active && Array.isArray(value?.items)) setWatchlist(value.items);
      })
      .catch(() => {});
    fetch("/api/workspace/branding", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ branding: AgencyBranding }> : null)
      .then((value) => {
        if (active && value?.branding) setBranding(value.branding);
      })
      .catch(() => {});
    fetch("/api/workspace/notifications", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ channels: NotificationChannel[] }> : null)
      .then((value) => {
        if (active && Array.isArray(value?.channels)) setChannels(value.channels);
      })
      .catch(() => {});
    fetch("/api/workspace/team", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ currentRole?: "owner" | "admin" | "member"; members?: TeamMember[]; invites?: TeamInvite[] }> : null)
      .then((value) => {
        if (active && value) {
          if (value.currentRole) setTeamRole(value.currentRole);
          if (Array.isArray(value.members)) setMembers(value.members);
          if (Array.isArray(value.invites)) setInvites(value.invites);
        }
      })
      .catch(() => {});
    fetch("/api/billing/status", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ configured: boolean; activePlan: string; availablePlans: { developer: boolean; pro: boolean } }> : null)
      .then((value) => {
        if (active && value) setBillingStatus(value);
      })
      .catch(() => {});
    return () => { active = false; };
  }, [auth?.authenticated]);

  useEffect(() => {
    if (!googleStatus?.connected) return;
    const onlySite = getUnambiguousGooglePropertyId(googleStatus.searchConsoleProperties);
    const onlyAnalytics = getUnambiguousGooglePropertyId(googleStatus.analyticsProperties);
    if (!isGooglePropertySelected(selectedSite, googleStatus.searchConsoleProperties)) setSelectedSite(onlySite);
    if (!isGooglePropertySelected(selectedAnalytics, googleStatus.analyticsProperties)) setSelectedAnalytics(onlyAnalytics);
  }, [googleStatus, selectedSite, selectedAnalytics]);

  useEffect(() => {
    reportCacheRef.current.clear();
    lastAutoReportKeyRef.current = "";
    invalidateReport();
  }, [auth?.user?.id]);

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

  function invalidateReport() {
    reportRequestIdRef.current += 1;
    setReport(null);
    setLoadedReportKey("");
    setReportError("");
    setLoadingReport(false);
  }

  function refreshPlanUsage() {
    fetch("/api/google/usage", { credentials: "same-origin", cache: "no-store" })
      .then((result) => result.ok ? result.json() as Promise<PlanUsage> : null)
      .then((usage) => { if (usage) setPlanUsage(usage); })
      .catch(() => {});
  }

  async function loadReport(options: { force?: boolean } = {}) {
    if (!selectedSite || !selectedAnalytics || loadingReport || reportQuotaExhausted) return;
    const range = getReportDateRange();
    const requestKey = createGoogleReportRequestKey({
      userId: auth?.user?.id,
      site: selectedSite,
      property: selectedAnalytics,
      ...range,
    });
    if (!options.force && report && loadedReportKey === requestKey) return;

    const requestId = ++reportRequestIdRef.current;
    setLoadingReport(true);
    setReportError("");
    try {
      const query = new URLSearchParams({
        site: selectedSite,
        property: selectedAnalytics,
        ...range,
      });
      const response = await fetch(`/api/google/report?${query.toString()}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      const value = await response.json() as GoogleReport & { error?: string };
      if (!response.ok) throw new Error(value.error || "google_report_failed");
      if (requestId !== reportRequestIdRef.current) return;
      setReport(value);
      setLoadedReportKey(requestKey);
      reportCacheRef.current.set(requestKey, value);
      setReportError("");
      refreshPlanUsage();
    } catch (error) {
      if (requestId !== reportRequestIdRef.current) return;
      const code = error instanceof Error ? error.message : "google_report_failed";
      const message = code === "plan_report_range_exceeded"
        ? `This reporting range is not included in ${activePlan.name}. Choose a shorter period or a higher plan.`
        : code === "monthly_quota_exceeded"
          ? "Your monthly report refresh allowance has been used. It resets at the start of next month."
          : code === "google_property_not_authorized"
            ? "The selected Google property is no longer available to this account. Refresh your Google properties and select it again."
            : "Could not load live analytics. Check Google API access and the selected properties, then retry.";
      setReportError(message);
      refreshPlanUsage();
    } finally {
      if (requestId === reportRequestIdRef.current) setLoadingReport(false);
    }
  }

  useEffect(() => {
    const range = getReportDateRange();
    const requestKey = createGoogleReportRequestKey({
      userId: auth?.user?.id,
      site: selectedSite,
      property: selectedAnalytics,
      ...range,
    });
    const cachedReport = reportCacheRef.current.get(requestKey);
    if (cachedReport) {
      setReport(cachedReport);
      setLoadedReportKey(requestKey);
      setReportError("");
      return;
    }

    const shouldLoad = shouldAutoGenerateGoogleReport({
      authenticated: Boolean(auth?.authenticated),
      googleStatus,
      selectedSite,
      selectedAnalytics,
      searchConsoleProperties: googleStatus?.searchConsoleProperties,
      analyticsProperties: googleStatus?.analyticsProperties,
      remainingRefreshes: planUsage?.usage.reports.remaining,
      requestKey,
      lastAttemptedKey: lastAutoReportKeyRef.current,
      loadedReportKey,
      loading: loadingReport,
    });
    if (!shouldLoad) return;

    lastAutoReportKeyRef.current = requestKey;
    void loadReport();
  }, [
    auth?.authenticated,
    auth?.user?.id,
    googleStatus,
    selectedSite,
    selectedAnalytics,
    reportWindow,
    planUsage?.usage.reports.remaining,
    loadedReportKey,
    loadingReport,
  ]);

  async function saveBrandTerms() {
    const parsed = parseBrandTerms(brandTermsInput);
    setSavingBrandTerms(true);
    setBrandTermsStatus("");
    try {
      const response = await fetch("/api/workspace/brand-terms", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ terms: parsed }),
      });
      const value = await response.json() as { terms?: string[]; error?: string };
      if (!response.ok) throw new Error(value.error || "brand_terms_save_failed");
      const saved = value.terms || parsed;
      setBrandTerms(saved);
      setBrandTermsInput(saved.join(", "));
      setBrandTermsStatus("Saved.");
      pushToast("Brand terms saved.");
    } catch {
      setBrandTermsStatus("Could not save brand terms.");
      pushToast("Could not save brand terms.", "warning");
    } finally {
      setSavingBrandTerms(false);
    }
  }

  async function createAnnotation(payload: {
    title: string;
    target: string;
    category: SeoAnnotationCategory;
    status: SeoAnnotationStatus;
    changeDate: string;
    notes: string;
    opportunityId?: string;
    opportunityType?: SeoOpportunityContext["type"];
    targetKind?: SeoOpportunityContext["targetKind"];
    sourceProperty?: string;
    baseline?: SeoActionBaseline;
  }): Promise<boolean> {
    setSavingAnnotation(true);
    setAnnotationError("");
    try {
      const response = await fetch("/api/workspace/annotations", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const value = await response.json() as { annotation?: SeoAnnotation; error?: string };
      if (!response.ok || !value.annotation) throw new Error(value.error || "annotation_create_failed");
      setAnnotations((current) => [value.annotation as SeoAnnotation, ...current]);
      return true;
    } catch {
      setAnnotationError("Could not save change entry. Verify all fields and try again.");
      return false;
    } finally {
      setSavingAnnotation(false);
    }
  }

  async function captureAnnotationMeasurement(id: string, payload: {
    rangeStart: string;
    rangeEnd: string;
    sourceProperty: string;
    metrics: SeoActionMetrics;
  }): Promise<boolean> {
    setSavingAnnotationMeasurementId(id);
    setAnnotationMeasurementError("");
    try {
      const response = await fetch("/api/workspace/annotation-measurements", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ annotationId: id, ...payload }),
      });
      const value = await response.json() as { measurement?: SeoAnnotationMeasurement; error?: string };
      if (!response.ok || !value.measurement) {
        const messages: Record<string, string> = {
          measurement_already_captured: "This report window has already been captured for this action.",
          measurement_property_mismatch: "Select the same Search Console property used for the baseline.",
          measurement_window_not_complete: "Choose at least three fully completed days after the change date.",
          measurement_must_start_after_change: "The after window must start strictly after the change date.",
          measurement_window_length_mismatch: "Use the same number of days as the baseline period so the comparison stays fair.",
          measurement_limit_reached: "This action has reached its measurement history limit.",
        };
        throw new Error(messages[value.error || ""] || "Could not capture this after snapshot.");
      }
      setAnnotationMeasurements((current) => [
        value.measurement as SeoAnnotationMeasurement,
        ...current.filter((item) => item.id !== value.measurement?.id),
      ]);
      return true;
    } catch (error) {
      setAnnotationMeasurementError(error instanceof Error ? error.message : "Could not capture this after snapshot.");
      return false;
    } finally {
      setSavingAnnotationMeasurementId(null);
    }
  }

  async function updateAnnotationStatus(id: string, status: SeoAnnotationStatus) {
    setAnnotationError("");
    try {
      const response = await fetch(`/api/workspace/annotations/${id}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const value = await response.json() as { annotation?: SeoAnnotation };
      if (!response.ok || !value.annotation) throw new Error("annotation_update_failed");
      setAnnotations((current) => current.map((item) => item.id === id ? value.annotation as SeoAnnotation : item));
    } catch {
      setAnnotationError("Could not update status.");
    }
  }

  async function deleteAnnotation(id: string) {
    setAnnotationError("");
    try {
      const response = await fetch(`/api/workspace/annotations/${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("annotation_delete_failed");
      setAnnotations((current) => current.filter((item) => item.id !== id));
    } catch {
      setAnnotationError("Could not delete change entry.");
    }
  }

  async function createShareLink(payload: { title: string; expiresDays: number }) {
    if (!report) return;
    setCreatingShare(true);
    setShareError("");
    setLatestShareUrl("");
    try {
      const snapshot = {
        range: report.range,
        searchConsole: {
          clicks: report.searchConsole.clicks,
          impressions: report.searchConsole.impressions,
          ctr: report.searchConsole.ctr,
          averagePosition: report.searchConsole.averagePosition,
        },
        analytics: {
          sessions: report.analytics.sessions,
          users: report.analytics.users,
          engagementRate: report.analytics.engagementRate,
          conversions: report.analytics.conversions,
        },
        queries: report.searchConsole.queries.slice(0, 15).map((item) => ({
          name: item.name,
          clicks: item.clicks,
          impressions: item.impressions,
          ctr: item.ctr,
          position: item.position,
        })),
        pages: pageAttribution.rows.slice(0, 15).map((row) => ({
          url: row.url,
          clicks: row.clicks,
          impressions: row.impressions,
          ctr: row.ctr,
          position: row.position,
          sessions: row.sessions,
          engagementRate: row.engagementRate,
          conversions: row.conversions,
          conversionRate: row.conversionRate,
          signal: row.signal,
        })),
        opportunities: report.opportunities.slice(0, 10).map((item) => {
          const impact = estimateOpportunityImpact(item, report.searchConsole.ctr);
          return {
            priority: item.priority,
            type: item.type,
            target: item.target,
            impressions: item.evidence.impressions,
            clicks: item.evidence.clicks,
            ctr: item.evidence.ctr,
            position: item.evidence.position,
            estimatedExtraClicks: impact.estimatedExtraClicks,
            nextStep: item.nextStep,
          };
        }),
      };
      const response = await fetch("/api/workspace/shares", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: payload.title,
          siteLabel: selectedSite,
          dateRangeLabel: `${report.range.startDate} – ${report.range.endDate}`,
          expiresDays: payload.expiresDays,
          snapshot,
        }),
      });
      const value = await response.json() as { share?: ShareLinkItem & { shareUrl?: string }; error?: string };
      if (!response.ok || !value.share || !value.share.shareUrl) throw new Error(value.error || "share_create_failed");
      const { shareUrl, ...shareItem } = value.share;
      setShares((current) => [shareItem, ...current]);
      setLatestShareUrl(shareUrl);
    } catch {
      setShareError("Could not create share link. Try again or shorten the report.");
    } finally {
      setCreatingShare(false);
    }
  }

  async function revokeShareLink(id: string) {
    setShareError("");
    try {
      const response = await fetch(`/api/workspace/shares/${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("share_revoke_failed");
      setShares((current) => current.filter((item) => item.id !== id));
    } catch {
      setShareError("Could not revoke shared link.");
    }
  }

  async function saveAlertRules(nextRules: AlertRules) {
    setSavingRules(true);
    setRulesStatus("");
    try {
      const response = await fetch("/api/workspace/alert-rules", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rules: nextRules }),
      });
      const value = await response.json() as { rules?: AlertRules; error?: string };
      if (!response.ok || !value.rules) throw new Error(value.error || "alert_rules_save_failed");
      setAlertRules(value.rules);
      setRulesStatus("Saved.");
      pushToast("Alert thresholds updated.");
    } catch {
      setRulesStatus("Could not save rules.");
      pushToast("Could not save alert rules.", "warning");
    } finally {
      setSavingRules(false);
    }
  }

  async function saveReportSnapshot() {
    if (!report || !selectedSite) return;
    setSavingSnapshot(true);
    setSnapshotError("");
    try {
      const response = await fetch("/api/workspace/snapshots", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          siteLabel: selectedSite,
          rangeStart: report.range.startDate,
          rangeEnd: report.range.endDate,
          clicks: report.searchConsole.clicks,
          impressions: report.searchConsole.impressions,
          ctr: report.searchConsole.ctr,
          avgPosition: report.searchConsole.averagePosition,
          sessions: report.analytics.sessions,
          conversions: report.analytics.conversions,
          opportunityCount: report.opportunities.length,
          anomalyCount: anomalyResult.summary.criticalCount + anomalyResult.summary.warningCount,
          healthScore: healthScore.score,
        }),
      });
      const value = await response.json() as { snapshot?: ReportSnapshotItem; error?: string };
      if (!response.ok || !value.snapshot) throw new Error(value.error || "snapshot_save_failed");
      setSnapshots((current) => [value.snapshot as ReportSnapshotItem, ...current]);
    } catch {
      setSnapshotError("Could not save snapshot. Verify your connection and try again.");
    } finally {
      setSavingSnapshot(false);
    }
  }

  async function deleteReportSnapshot(id: string) {
    setSnapshotError("");
    try {
      const response = await fetch(`/api/workspace/snapshots/${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("snapshot_delete_failed");
      setSnapshots((current) => current.filter((item) => item.id !== id));
    } catch {
      setSnapshotError("Could not delete snapshot.");
    }
  }

  async function addWatchlistTarget(payload: {
    kind: WatchlistKind;
    target: string;
    targetPosition: number | null;
    note: string;
  }): Promise<boolean> {
    setSavingTarget(true);
    setWatchlistError("");
    try {
      const response = await fetch("/api/workspace/watchlist", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const value = await response.json() as { item?: WatchlistTarget; error?: string; message?: string };
      if (!response.ok || !value.item) {
        setWatchlistError(value.message || (value.error === "target_already_tracked" ? "This target is already in your watchlist." : "Could not add target."));
        return false;
      }
      setWatchlist((current) => [value.item as WatchlistTarget, ...current]);
      return true;
    } catch {
      setWatchlistError("Could not add target to watchlist.");
      return false;
    } finally {
      setSavingTarget(false);
    }
  }

  async function deleteWatchlistTarget(id: string) {
    setWatchlistError("");
    try {
      const response = await fetch(`/api/workspace/watchlist/${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("watchlist_delete_failed");
      setWatchlist((current) => current.filter((item) => item.id !== id));
    } catch {
      setWatchlistError("Could not remove target from watchlist.");
    }
  }

  async function saveBranding(next: AgencyBranding) {
    setSavingBranding(true);
    setBrandingStatus("");
    try {
      const response = await fetch("/api/workspace/branding", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      const value = await response.json() as { branding?: AgencyBranding; message?: string };
      if (!response.ok || !value.branding) throw new Error(value.message || "Could not save branding.");
      setBranding(value.branding);
      setBrandingStatus("Saved.");
      pushToast("Agency branding saved.");
    } catch (err) {
      setBrandingStatus(err instanceof Error ? err.message : "Could not save branding.");
      pushToast("Could not save branding.", "warning");
    } finally {
      setSavingBranding(false);
    }
  }

  async function createChannel(payload: { label: string; provider: NotificationChannel["provider"]; webhookUrl: string; events: NotificationChannel["events"] }): Promise<boolean> {
    setChannelStatus("");
    try {
      const response = await fetch("/api/workspace/notifications", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const value = await response.json() as { channel?: NotificationChannel; message?: string };
      if (!response.ok || !value.channel) {
        setChannelStatus(value.message || "Could not add channel.");
        return false;
      }
      setChannels((current) => [value.channel as NotificationChannel, ...current]);
      setChannelStatus("Channel added.");
      return true;
    } catch {
      setChannelStatus("Could not add channel.");
      return false;
    }
  }

  async function testChannel(id: string) {
    setChannelStatus("");
    try {
      const response = await fetch(`/api/workspace/notifications/${id}/test`, {
        method: "POST",
        credentials: "same-origin",
      });
      const value = await response.json() as { message?: string; testedAt?: string; delivered?: boolean; error?: string };
      if (!response.ok) {
        setChannelStatus(value.message || value.error || "Webhook test failed.");
        return;
      }
      if (value.testedAt) {
        setChannels((current) => current.map((ch) => ch.id === id ? { ...ch, lastTestedAt: value.testedAt as string } : ch));
      }
      setChannelStatus("Test ping delivered.");
    } catch {
      setChannelStatus("Could not reach webhook endpoint.");
    }
  }

  async function deleteChannel(id: string) {
    setChannelStatus("");
    try {
      const response = await fetch(`/api/workspace/notifications/${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("channel_delete_failed");
      setChannels((current) => current.filter((ch) => ch.id !== id));
      setChannelStatus("Channel removed.");
    } catch {
      setChannelStatus("Could not remove channel.");
    }
  }

  async function inviteMember(payload: { email: string; role: "admin" | "member" }): Promise<boolean> {
    setTeamStatus("");
    try {
      const response = await fetch("/api/workspace/team/invites", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const value = await response.json() as { invite?: TeamInvite; message?: string };
      if (!response.ok || !value.invite) {
        setTeamStatus(value.message || "Could not create invite.");
        return false;
      }
      setInvites((current) => [value.invite as TeamInvite, ...current]);
      setTeamStatus("Invite created.");
      return true;
    } catch {
      setTeamStatus("Could not create invite.");
      return false;
    }
  }

  async function updateMemberRole(userId: string, role: "admin" | "member") {
    setTeamStatus("");
    try {
      const response = await fetch(`/api/workspace/team/members/${userId}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const value = await response.json() as { message?: string };
      if (!response.ok) {
        setTeamStatus(value.message || "Could not update role.");
        return;
      }
      setMembers((current) => current.map((m) => m.userId === userId ? { ...m, role } : m));
      setTeamStatus("Role updated.");
    } catch {
      setTeamStatus("Could not update role.");
    }
  }

  async function revokeInvite(id: string) {
    setTeamStatus("");
    try {
      const response = await fetch(`/api/workspace/team/invites/${id}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      if (!response.ok) throw new Error("invite_revoke_failed");
      setInvites((current) => current.filter((inv) => inv.id !== id));
      setTeamStatus("Invite revoked.");
    } catch {
      setTeamStatus("Could not revoke invite.");
    }
  }

  async function startCheckout(plan: "developer" | "pro", period: "monthly" | "annual" = billingPeriod) {
    setBillingNotice("");
    try {
      const response = await fetch("/api/billing/checkout-session", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, billingPeriod: period }),
      });
      const value = await response.json() as { url?: string; error?: string; message?: string };
      if (!response.ok || !value.url) {
        setBillingNotice(value.message || (value.error === "billing_not_configured" ? "Paddle billing is not configured on this server yet." : "Could not start checkout."));
        return;
      }
      if (requestedPlan === plan) {
        setRequestedPlan(null);
        try {
          clearPlanIntent(window.sessionStorage);
        } catch {
          // Ignore unavailable session storage after checkout has been created.
        }
      }
      window.location.assign(value.url);
    } catch {
      setBillingNotice("Could not connect to the billing service.");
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
      setDrawer({ kind: "inspection", url, result: value });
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
  const currentNavLabel = WORKSPACE_NAV.find((item) => item.id === activeSection)?.label || "Overview";
  const trendData = report ? buildDailyTrend({
    range: report.range,
    searchConsoleDaily: report.searchConsole.daily,
    analyticsDaily: report.analytics.daily,
    metric: trendMetric,
  }) : [];
  const halfIndex = Math.floor(trendData.length / 2);
  const compareActive = compareMode && trendData.length >= 4;
  const comparePreviousSeries = compareActive ? trendData.slice(0, halfIndex).map((pt) => ({ date: pt.date, value: pt.value })) : [];
  const compareCurrentSeries = compareActive ? trendData.slice(halfIndex).map((pt) => ({ date: pt.date, value: pt.value })) : [];
  const periodComparison = compareActive
    ? buildPeriodComparison({ current: compareCurrentSeries, previous: comparePreviousSeries, metric: "value" })
    : null;
  const activeSeriesPoints = compareActive && periodComparison
    ? periodComparison.aligned.map((row) => ({ date: row.date, value: row.current }))
    : trendData;
  const comparePreviousValues = compareActive && periodComparison
    ? periodComparison.aligned.map((row) => row.previous)
    : undefined;
  const gscClicksSpark = report ? report.searchConsole.daily.map((row) => Number(row.clicks || 0)) : [];
  const ga4SessionsSpark = report ? report.analytics.daily.map((row) => Number(row.sessions || 0)) : [];
  const trendLabel = trendMetric === "clicks" ? "Search clicks" : trendMetric === "impressions" ? "Search impressions" : "GA4 sessions";
  const brandAnalysis = report ? segmentQueriesByBrand(report.searchConsole.queries, brandTerms) : null;
  const activeQueryPool = report
    ? brandSegment === "branded"
      ? (brandAnalysis?.branded || [])
      : brandSegment === "non_branded"
        ? (brandAnalysis?.nonBranded || [])
        : report.searchConsole.queries
    : [];
  const sortedQueries = [...activeQueryPool]
    .filter((item) => item.name.toLowerCase().includes(queryFilter.trim().toLowerCase()))
    .filter((item) => {
      if (queryChips.includes("quick_win") && (item.position < 4 || item.position > 15)) return false;
      if (queryChips.includes("high_imp") && item.impressions < 100) return false;
      if (queryChips.includes("low_ctr") && item.ctr >= 0.03) return false;
      if (queryChips.includes("top3") && item.position > 3) return false;
      return true;
    })
    .sort((a, b) => (querySort === "position" ? a.position - b.position : b[querySort] - a[querySort]) || a.name.localeCompare(b.name));
  const pageAttribution: PageAttributionResult = report
    ? (report.pageAttribution || joinGscWithGa4LandingPages({
      gscPages: report.searchConsole.pages,
      ga4LandingPages: report.analytics.landingPages || [],
    }))
    : {
      rows: [],
      summary: {
        matchedPages: 0,
        gscOnlyPages: 0,
        totalSessions: 0,
        totalConversions: 0,
        averageConversionRate: 0,
        highTrafficLowConvCount: 0,
        highConvertingCount: 0,
        lowEngagementCount: 0,
      },
    };
  const attributionByUrl = new Map<string, PageAttributionRow>(pageAttribution.rows.map((row) => [row.url, row]));
  const attributionSignalLabels: Record<string, string> = {
    high_traffic_low_conv: "Review conversion",
    high_converting: "Top converter",
    low_engagement: "Low engagement",
    matched: "Matched",
    gsc_only: "GSC only",
  };
  const sortedPages = report ? [...report.searchConsole.pages]
    .filter((item) => {
      if (!item.name.toLowerCase().includes(pageFilter.trim().toLowerCase())) return false;
      if (attributionFilter === "all") return true;
      return attributionByUrl.get(item.name)?.signal === attributionFilter;
    })
    .sort((a, b) => (pageSort === "position" ? a.position - b.position : b[pageSort] - a[pageSort]) || a.name.localeCompare(b.name)) : [];
  const anomalyResult = report
    ? detectDailyAnomalies({
      searchConsoleDaily: report.searchConsole.daily,
      analyticsDaily: report.analytics.daily,
      rules: alertRules,
    })
    : { anomalies: [], summary: { criticalCount: 0, warningCount: 0, positiveCount: 0, evaluatedDays: 0 } };
  const healthScore = computeOrganicHealthScore({
    searchConsole: report?.searchConsole,
    analytics: report?.analytics,
    opportunities: report?.opportunities || [],
    pageAttribution: report ? pageAttribution : null,
    contentDecayCount: report?.contentDecay.findings.length || 0,
    queryDecayCount: report?.queryDecay.findings.length || 0,
    cannibalizationCount: report?.cannibalization.length || 0,
    anomalySummary: anomalyResult.summary,
    nonBrandedClickShare: brandAnalysis && brandAnalysis.brandTerms.length > 0
      ? brandAnalysis.summary.nonBrandedClickShare
      : null,
  });
  const totalDropAlerts = anomalyResult.summary.criticalCount + anomalyResult.summary.warningCount;
  const actionPlan = report
    ? buildPrioritizedActionPlan({
      opportunities: report.opportunities,
      pageAttribution,
      contentDecay: report.contentDecay.findings,
      cannibalization: report.cannibalization,
      anomalies: anomalyResult.anomalies,
      propertyCtr: report.searchConsole.ctr,
    })
    : [];
  const contentGroups = report
    ? buildContentGroups({
      pages: report.searchConsole.pages,
      pageAttribution,
    })
    : [];
  const keywordClusters = report
    ? buildKeywordClusters({ queries: report.searchConsole.queries, maxClusters: 12 })
    : [];
  const portfolioSites = (googleStatus?.searchConsoleProperties || []).map((property) => {
    const id = property.external_id || property.propertyId || "";
    return { id, displayName: property.display_name || property.displayName || id };
  }).filter((item) => item.id);

  const maxQueryClicks = Math.max(1, ...sortedQueries.slice(0, 25).map((item) => item.clicks));
  const maxQueryImpr = Math.max(1, ...sortedQueries.slice(0, 25).map((item) => item.impressions));
  const maxPageClicks = Math.max(1, ...sortedPages.slice(0, 25).map((item) => item.clicks));
  const maxPageImpr = Math.max(1, ...sortedPages.slice(0, 25).map((item) => item.impressions));

  const paletteItems: PaletteItem[] = [
    ...WORKSPACE_NAV_GROUPS.flatMap((group) =>
      group.items.map((item) => ({
        id: `nav-${item.id}`,
        group: group.label,
        label: item.label,
        onSelect: () => setActiveSection(item.id),
      })),
    ),
    ...portfolioSites.map((site) => ({
      id: `site-${site.id}`,
      group: "Sites",
      label: site.displayName,
      hint: "Switch site",
      onSelect: () => {
        setSelectedSite(site.id);
        invalidateReport();
        setActiveSection("overview");
      },
    })),
    {
      id: "action-compare",
      group: "Actions",
      label: compareMode ? "Turn off period comparison" : "Compare period halves",
      hint: "Overview chart",
      onSelect: () => {
        setCompareMode((curr) => !curr);
        setActiveSection("overview");
      },
    },
    ...(googleStatus?.connected && selectedSite && selectedAnalytics
      ? [{
        id: "action-refresh",
        group: "Actions",
        label: "Reload live Search Console + GA4 report",
        hint: "Data",
        onSelect: () => { void loadReport({ force: true }); },
      }]
      : []),
  ];

  const isDataSection = activeSection !== "account" && activeSection !== "annotations" && activeSection !== "reports" && activeSection !== "alerts" && activeSection !== "watchlist" && activeSection !== "clusters" && activeSection !== "agency" && activeSection !== "lab";
  const googleSetupState = getGoogleSetupState(googleStatus);
  const canLoadReport = googleSetupState === "ready"
    && isGooglePropertySelected(selectedSite, googleStatus?.searchConsoleProperties)
    && isGooglePropertySelected(selectedAnalytics, googleStatus?.analyticsProperties);
  const reportQuotaExhausted = planUsage?.usage.reports.remaining === 0;

  /* Authenticated Full SaaS App Shell */
  if (!loading && auth?.authenticated) {
    return (
      <div className={`app-shell ${sidebarCollapsed ? "is-rail-collapsed" : ""} ${presentationMode ? "is-presenting" : ""} ${focusCanvas ? "is-focus-canvas" : ""}`}>
        <aside className="app-sidebar" aria-label="Workspace navigation">
          <div className="app-sidebar-brand">
            <Brand compact={sidebarCollapsed} href="/" />
            <button
              type="button"
              className="rail-toggle-btn"
              onClick={() => setSidebarCollapsed((curr) => !curr)}
              aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              <PanelLeftIcon />
            </button>
          </div>

          <button
            type="button"
            className="sidebar-cmd-trigger"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open quick jump command palette"
            title="Jump to… (⌘K)"
          >
            <SearchIcon />
            <span>Jump to…</span>
            <kbd>⌘K</kbd>
          </button>

          <nav className="app-sidebar-scroll" aria-label="Workspace sections">
            {WORKSPACE_NAV_GROUPS.map((group) => (
              <div className="app-sidebar-group" key={group.label}>
                <div className="app-sidebar-label">{group.label}</div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`app-nav-item ${activeSection === item.id ? "is-active" : ""}`}
                      onClick={() => setActiveSection(item.id)}
                      title={sidebarCollapsed ? item.label : undefined}
                    >
                      <Icon />
                      <span>{item.label}</span>
                      {item.id === "opportunities" && report && (
                        <small className="app-nav-count">{report.opportunities.length}</small>
                      )}
                      {item.id === "watchlist" && (actionPlan.length > 0 || watchlist.length > 0) && (
                        <small className="app-nav-count">{report ? actionPlan.length : watchlist.length}</small>
                      )}
                      {item.id === "alerts" && report && totalDropAlerts > 0 && (
                        <small className="app-nav-count">{totalDropAlerts}</small>
                      )}
                      {item.id === "annotations" && annotations.length > 0 && (
                        <small className="app-nav-count">{annotations.length}</small>
                      )}
                      {item.id === "reports" && shares.length > 0 && (
                        <small className="app-nav-count">{shares.length}</small>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="app-sidebar-footer">
            <div className="app-user-card">
              <span className="avatar">{(auth.user?.name || auth.user?.email || "OR").slice(0, 2).toUpperCase()}</span>
              <div className="app-user-meta">
                <b>{workspace?.name || "Personal workspace"}</b>
                <small>{auth.user?.email}</small>
              </div>
            </div>
            <button className="auth-secondary app-sidebar-signout" type="button" onClick={signOut} disabled={signingOut}>
              <LogOutIcon />
              <span>{signingOut ? "Signing out…" : "Sign out"}</span>
            </button>
          </div>
        </aside>

        <div className="app-main">
          <header className="app-topbar">
            <div className="app-breadcrumb">
              <span>{workspace?.name || "Workspace"}</span>
              <span aria-hidden="true">/</span>
              <b>{currentNavLabel}</b>
            </div>
            <div className="app-topbar-actions">
              <div className="accent-swatch-row" role="group" aria-label="Workspace accent theme">
                {(["forest", "sage", "slate", "amber"] as const).map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    className={`accent-swatch swatch-${swatch} ${accentTheme === swatch ? "is-active" : ""}`}
                    onClick={() => setAccentTheme(swatch)}
                    aria-label={`${swatch} accent`}
                    title={`Accent: ${swatch}`}
                  />
                ))}
              </div>
              <PWAInstallButton compact />
              <button
                type="button"
                className="rtl-toggle-btn"
                onClick={() => setRtlMode((curr) => !curr)}
                aria-label={rtlMode ? "Switch to English LTR" : "Switch to Arabic RTL"}
                title={rtlMode ? "English (LTR)" : "العربية (RTL)"}
              >
                {rtlMode ? "EN" : "AR"}
              </button>
              <button
                type="button"
                className="theme-toggle-btn shortcut-help-btn"
                onClick={() => setShortcutsOpen(true)}
                aria-label="Keyboard shortcuts"
                title="Keyboard shortcuts (?)"
              >
                ?
              </button>
              <button
                type="button"
                className="topbar-cmd-btn"
                onClick={() => setPaletteOpen(true)}
                aria-label="Open quick jump"
              >
                <SearchIcon />
                <span>Quick jump</span>
                <kbd>⌘K</kbd>
              </button>
              <button
                type="button"
                className="theme-toggle-btn"
                onClick={() => setFocusCanvas((curr) => !curr)}
                aria-label={focusCanvas ? "Exit focus canvas" : "Enter focus canvas"}
                title="Focus canvas (F)"
              >
                {focusCanvas ? <MinimizeIcon /> : <MaximizeIcon />}
              </button>
              <button
                type="button"
                className="theme-toggle-btn"
                onClick={(event) => {
                  const next = theme === "dark" ? "light" : "dark";
                  applyThemeWithWipe(next, event, setTheme);
                }}
                aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                title={theme === "dark" ? "Light mode" : "Forest dark mode"}
              >
                {theme === "dark" ? <SunIcon /> : <MoonIcon />}
              </button>
              <span className="app-plan-meta">{activePlan.name} plan</span>
              <a className="auth-back" href="/">
                <ArrowLeftIcon />
                <span>Website</span>
              </a>
            </div>
          </header>
          {loadingReport && <div className="live-sync-bar" aria-hidden="true" />}

          {presentationMode && (
            <button
              type="button"
              className="presentation-exit-chip no-print"
              onClick={() => setPresentationMode(false)}
            >
              <MinimizeIcon />
              <span>Exit presentation</span>
            </button>
          )}

          {/* Mobile horizontal navigation strip */}
          <div className="app-mobile-tabs" role="tablist" aria-label="Workspace sections">
            {WORKSPACE_NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={activeSection === item.id}
                className={activeSection === item.id ? "is-active" : ""}
                onClick={() => setActiveSection(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <main className="app-content">
            {auth.user?.freeGrantEligible === false && (
              <p className="account-retention-note auth-inline-alert app-notice" role="status">
                <InfoIcon />
                <span>The one-time free allowance linked to this Google account has already been claimed. Deleting and recreating the account will not renew it.</span>
              </p>
            )}

            {/* Compact Context Strip when connected; full setup card only when disconnected/checking */}
            {isDataSection && (
              !googleStatus || !googleStatus.connected ? (
                <section className="app-panel">
                  <div className="connection-heading">
                    <span className="google-mark-tile"><GoogleBadgeIcon /></span>
                    <div>
                      <b>Google data sources</b>
                      <small>Search Console &amp; Analytics 4 read-only connection</small>
                    </div>
                    <span className="connection-state app-conn-badge">
                      <LockIcon />
                      <span>Not connected</span>
                    </span>
                  </div>
                  {googleNotice && (
                    <p className={googleNotice === "google_connected" ? "integration-success auth-inline-alert" : "integration-error auth-inline-alert"} role="status">
                      {googleNotice === "google_connected" ? <CheckCircleIcon /> : <AlertTriangleIcon />}
                      <span>{errorMessages[googleNotice] || "Google data connection needs attention."}</span>
                    </p>
                  )}
                  {!googleStatus ? (
                    <p className="inline-loading">Checking your Google data connection…</p>
                  ) : (
                    <div className="app-connect-box">
                      <ol className="onboarding-steps" aria-label="Setup steps">
                        <li className="is-done">
                          <span className="onboarding-num">1</span>
                          <div>
                            <b>Workspace ready</b>
                            <small>Signed in as {auth.user?.email}</small>
                          </div>
                        </li>
                        <li className="is-current">
                          <span className="onboarding-num">2</span>
                          <div>
                            <b>Connect Google read-only</b>
                            <small>Import verified Search Console sites &amp; GA4 properties</small>
                          </div>
                        </li>
                        <li>
                          <span className="onboarding-num">3</span>
                          <div>
                            <b>Inspect live growth signals</b>
                            <small>Health score, CTR opportunities, alerts &amp; client reports</small>
                          </div>
                        </li>
                      </ol>
                      <a className="button button-dark" href="/api/google/connect/start">
                        <span className="google-mark-circle"><GoogleBadgeIcon /></span>
                        <span>Connect Google data</span>
                        <ArrowIcon />
                      </a>
                    </div>
                  )}
                </section>
              ) : (
                <section className="context-strip" aria-label="Report data source controls">
                  <div className="context-strip-field">
                    <SearchConsoleIcon />
                    <select aria-label="Select Search Console property" value={selectedSite} onChange={(event) => { setSelectedSite(event.target.value); invalidateReport(); setUrlInspections({}); setSelectedInspectionUrls([]); setInspectionError(""); }}>
                      <option value="">Search Console site…</option>
                      {googleStatus.searchConsoleProperties.map((property) => {
                        const id = property.external_id || property.propertyId || "";
                        return <option key={id} value={id}>{property.display_name || property.displayName || id}</option>;
                      })}
                    </select>
                    <ChevronDownIcon className="select-chevron" />
                  </div>
                  <div className="context-strip-field">
                    <AnalyticsIcon />
                    <select aria-label="Select Google Analytics 4 property" value={selectedAnalytics} onChange={(event) => { setSelectedAnalytics(event.target.value); invalidateReport(); }}>
                      <option value="">GA4 property…</option>
                      {googleStatus.analyticsProperties.map((property) => {
                        const id = property.external_id || property.propertyId || "";
                        return <option key={id} value={id}>{property.display_name || property.displayName || id}</option>;
                      })}
                    </select>
                    <ChevronDownIcon className="select-chevron" />
                  </div>
                  <div className="context-strip-field context-strip-period">
                    <CalendarIcon />
                    <select id="report-window" aria-label="Reporting period" value={reportWindow} onChange={(event) => { setReportWindow(event.target.value); invalidateReport(); }}>
                      <option value="7">7 days</option>
                      <option value="28">28 days</option>
                      <option value="90">90 days</option>
                      <option value="180">180 days</option>
                      <option value="365">365 days</option>
                      <option value="487">16 months</option>
                    </select>
                    <ChevronDownIcon className="select-chevron" />
                  </div>
                  {report && (
                    <button
                      className="button button-dark context-strip-load"
                      type="button"
                      onClick={() => { void loadReport({ force: true }); }}
                      disabled={loadingReport || !canLoadReport || reportQuotaExhausted}
                    >
                      <BarChartIcon />
                      <span>{loadingReport ? "Refreshing…" : "Refresh report"}</span>
                    </button>
                  )}
                  {!report && reportError && (
                    <button
                      className="button button-dark context-strip-load"
                      type="button"
                      onClick={() => { void loadReport({ force: true }); }}
                      disabled={loadingReport || !canLoadReport || reportQuotaExhausted}
                    >
                      <RefreshIcon />
                      <span>Retry report</span>
                    </button>
                  )}
                  {!report && !reportError && loadingReport && (
                    <span className="context-strip-status" role="status">Generating report automatically…</span>
                  )}
                  <div className="context-strip-icons">
                    <button type="button" className="context-icon-btn" onClick={discoverProperties} disabled={discovering} title="Refresh Google properties" aria-label="Refresh properties">
                      <RefreshIcon className={discovering ? "spin-icon" : ""} />
                    </button>
                    <button type="button" className="context-icon-btn" onClick={disconnectGoogle} disabled={disconnecting} title="Disconnect Google" aria-label="Disconnect Google">
                      <UnlinkIcon />
                    </button>
                  </div>
                  {googleStatus.error && <p className="integration-error context-strip-error" role="alert">{googleStatus.error}</p>}
                  {reportError && <p className="integration-error context-strip-error" role="alert">{reportError}</p>}
                  {report && loadedReportKey && (
                    <p className="context-strip-status context-strip-error" role="status">
                      Live report ready · {report.range.startDate} – {report.range.endDate}
                    </p>
                  )}
                  {googleNotice && googleNotice === "google_connected" && (
                    <p className="integration-success context-strip-error" role="status">{errorMessages[googleNotice]}</p>
                  )}
                </section>
              )
            )}

            {/* Loading skeleton while fetching live report */}
            {isDataSection && loadingReport && <WorkspaceReportSkeleton />}

            {/* First-session guidance when Google is connected but a report has not loaded */}
            {isDataSection && googleStatus?.connected && !report && !loadingReport && (
              <div className="app-empty-state">
                <PulseIcon />
                {googleSetupState === "missing_both" ? (
                  <>
                    <b>Connect your Search Console site and GA4 property</b>
                    <p>OrgaRank needs one property from each Google service to build the combined SEO report. Add or grant access to both, then refresh the property list.</p>
                    <div className="app-setup-actions">
                      <a className="auth-secondary" href="https://search.google.com/search-console/welcome" target="_blank" rel="noopener noreferrer">Open Search Console</a>
                      <a className="auth-secondary" href="https://analytics.google.com/analytics/web/" target="_blank" rel="noopener noreferrer">Open Google Analytics</a>
                    </div>
                    <button type="button" className="button button-dark" onClick={discoverProperties} disabled={discovering}>
                      <RefreshIcon className={discovering ? "spin-icon" : ""} />
                      <span>{discovering ? "Refreshing…" : "Refresh Google properties"}</span>
                    </button>
                  </>
                ) : googleSetupState === "missing_search_console" ? (
                  <>
                    <b>No Search Console site was found</b>
                    <p>Add and verify your website in Search Console using the same Google account, grant access to the property, then refresh the list here.</p>
                    <div className="app-setup-actions">
                      <a className="auth-secondary" href="https://search.google.com/search-console/welcome" target="_blank" rel="noopener noreferrer">Open Search Console</a>
                    </div>
                    <button type="button" className="button button-dark" onClick={discoverProperties} disabled={discovering}>
                      <RefreshIcon className={discovering ? "spin-icon" : ""} />
                      <span>{discovering ? "Refreshing…" : "Refresh Google properties"}</span>
                    </button>
                  </>
                ) : googleSetupState === "missing_analytics" ? (
                  <>
                    <b>No GA4 property was found</b>
                    <p>Create or select a Google Analytics 4 property for this website, and make sure this Google account has Viewer access. Then refresh the property list. OrgaRank currently requires both sources for its combined report.</p>
                    <div className="app-setup-actions">
                      <a className="auth-secondary" href="https://analytics.google.com/analytics/web/" target="_blank" rel="noopener noreferrer">Open Google Analytics</a>
                    </div>
                    <button type="button" className="button button-dark" onClick={discoverProperties} disabled={discovering}>
                      <RefreshIcon className={discovering ? "spin-icon" : ""} />
                      <span>{discovering ? "Refreshing…" : "Refresh Google properties"}</span>
                    </button>
                  </>
                ) : (
                  <>
                    {!canLoadReport ? (
                      <>
                        <b>Select the properties for this report</b>
                        <p>
                          {googleStatus.searchConsoleProperties.length > 1 || googleStatus.analyticsProperties.length > 1
                            ? "Choose the matching Search Console site and GA4 property above. OrgaRank will start your report automatically after both are selected."
                            : "Your Google properties are being prepared. The report starts automatically as soon as both sources are ready."}
                        </p>
                      </>
                    ) : !planUsage ? (
                      <>
                        <b>Checking your report allowance</b>
                        <p>OrgaRank is checking your monthly refresh allowance before generating the report.</p>
                      </>
                    ) : reportQuotaExhausted ? (
                      <>
                        <b>Monthly report refresh limit reached</b>
                        <p>Your Google connection is ready, but no refreshes remain this month. Your allowance resets {planUsage.usage.reports.resetsAt ? `on ${new Date(planUsage.usage.reports.resetsAt).toLocaleDateString()}` : "at the start of the next month"}.</p>
                      </>
                    ) : reportError ? (
                      <>
                        <b>We couldn't finish your report</b>
                        <p>Check the message above the report controls, then use Retry report when the issue is resolved.</p>
                      </>
                    ) : (
                      <>
                        <b>Your Google data is ready</b>
                        <p>OrgaRank is preparing your live Search Console + GA4 report automatically. You can keep exploring this workspace while it loads.</p>
                        <p className="app-setup-note">
                          {planUsage.usage.reports.remaining} of {planUsage.usage.reports.limit} report refreshes remain this month. A new report refresh uses one.
                        </p>
                      </>
                    )}
                  </>
                )}
                {googleStatus.error && <p className="integration-error" role="alert">{googleStatus.error}</p>}
              </div>
            )}

            <div className="app-section-enter" key={activeSection}>
            {/* Overview */}
            {activeSection === "overview" && report && (
              <div className="app-section-stack">
                <div className="report-kpi-row">
                  <div className="report-kpi-card report-kpi-with-spark">
                    <div>
                      <b>Search Console</b>
                      <span><AnimatedNumber value={report.searchConsole.clicks} /> clicks</span>
                      <small>{report.searchConsole.impressions.toLocaleString()} impressions · {(report.searchConsole.ctr * 100).toFixed(1)}% CTR · pos {report.searchConsole.averagePosition.toFixed(1)}</small>
                    </div>
                    <KpiSparkline values={gscClicksSpark} color="#526b3d" />
                  </div>
                  <div className="report-kpi-card report-kpi-with-spark">
                    <div>
                      <b>Google Analytics 4</b>
                      <span><AnimatedNumber value={report.analytics.sessions} /> sessions</span>
                      <small>{report.analytics.users.toLocaleString()} users · {(report.analytics.engagementRate * 100).toFixed(1)}% engagement · {report.analytics.conversions.toLocaleString()} conv.</small>
                    </div>
                    <KpiSparkline values={ga4SessionsSpark} color="#5a7799" />
                  </div>
                </div>

                {report.opportunities.length > 0 && (() => {
                  const topOpp = report.opportunities[0];
                  const topImpact = estimateOpportunityImpact(topOpp, report.searchConsole.ctr);
                  return (
                    <section className="insight-hero-card" aria-label="Highest leverage opportunity">
                      <div className="insight-hero-copy">
                        <span className="insight-hero-eyebrow">
                          <span className="live-pulse-dot" aria-hidden="true" />
                          Top growth opportunity
                        </span>
                        <b>{topOpp.target}</b>
                        <p>
                          {topImpact.estimatedExtraClicks > 0
                            ? `Estimated +~${topImpact.estimatedExtraClicks.toLocaleString()} additional clicks per window at ${(topImpact.targetCtr * 100).toFixed(1)}% target CTR.`
                            : topOpp.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="insight-hero-btn"
                        onClick={() => setDrawer({ kind: "opportunity", item: topOpp })}
                      >
                        <span>Inspect opportunity</span>
                        <ArrowIcon />
                      </button>
                    </section>
                  );
                })()}

                <section className="app-panel health-score-panel" aria-label="Organic health score">
                  <div className="health-score-main">
                    <div className="health-score-lead">
                      <HealthScoreRing score={healthScore.score} />
                      <div>
                        <span className="plan-eyebrow">Organic health score</span>
                        <div className="health-score-figure">
                          <strong>{healthScore.score}</strong>
                          <span>/ 100</span>
                          <em>{healthScore.grade}</em>
                        </div>
                        <small>Computed transparently from CTR, traffic stability, opportunities, engagement, and brand mix.</small>
                      </div>
                    </div>
                    <button type="button" className="auth-secondary" onClick={() => setActiveSection("alerts")}>
                      <PulseIcon />
                      <span>{totalDropAlerts > 0 ? `Review ${totalDropAlerts} alerts` : "Alerts & history"}</span>
                    </button>
                  </div>
                  <div className="health-score-factors">
                    {healthScore.factors.map((factor) => (
                      <div key={factor.key} className="health-factor-row">
                        <div className="health-factor-head">
                          <b>{factor.label}</b>
                          <span className="mono-target">{factor.score}/{factor.maxScore}</span>
                        </div>
                        <div className="health-factor-track" aria-hidden="true">
                          <span style={{ width: `${Math.round((factor.score / factor.maxScore) * 100)}%` }} />
                        </div>
                        <small>{factor.detail}</small>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="trend-panel" aria-labelledby="trend-panel-title">
                  <div className="trend-panel-heading">
                    <div>
                      <b id="trend-panel-title">Performance trend</b>
                      <small>Daily activity across {report.range.startDate} – {report.range.endDate}.</small>
                    </div>
                    <div className="trend-controls-row">
                      <div className="trend-metric-switch" role="group" aria-label="Choose trend metric">
                        <button type="button" aria-pressed={trendMetric === "clicks"} onClick={() => setTrendMetric("clicks")}>Clicks</button>
                        <button type="button" aria-pressed={trendMetric === "impressions"} onClick={() => setTrendMetric("impressions")}>Impressions</button>
                        <button type="button" aria-pressed={trendMetric === "sessions"} onClick={() => setTrendMetric("sessions")}>Sessions</button>
                      </div>
                      <button
                        type="button"
                        className={`trend-compare-toggle ${compareActive ? "is-active" : ""}`}
                        aria-pressed={compareActive}
                        disabled={trendData.length < 4}
                        onClick={() => setCompareMode((curr) => !curr)}
                      >
                        <GitCompareIcon />
                        <span>Compare halves</span>
                      </button>
                    </div>
                  </div>
                  <div className="trend-chart-summary">
                    <b>{trendLabel}</b>
                    <span>{trendData.reduce((sum, point) => sum + point.value, 0).toLocaleString()} total</span>
                  </div>
                  {compareActive && periodComparison && (
                    <div className="compare-delta-strip" role="status">
                      <span>Recent half: <b>{periodComparison.currentTotal.toLocaleString()}</b></span>
                      <span>Prior half: <b>{periodComparison.previousTotal.toLocaleString()}</b></span>
                      <span className={periodComparison.delta >= 0 ? "snapshot-delta positive" : "snapshot-delta negative"}>
                        {periodComparison.delta >= 0 ? "+" : ""}{periodComparison.delta.toLocaleString()}
                        {periodComparison.deltaPercent !== null ? ` (${periodComparison.deltaPercent >= 0 ? "+" : ""}${(periodComparison.deltaPercent * 100).toFixed(1)}%)` : ""}
                      </span>
                    </div>
                  )}
                  <SmoothTrendChart
                    label={trendLabel}
                    points={activeSeriesPoints}
                    previousValues={comparePreviousValues}
                    markers={annotations.map((item) => ({
                      date: item.changeDate,
                      title: item.title,
                      category: item.category,
                    }))}
                  />
                  <small className="trend-chart-note">Hover any point for exact daily numbers. Toggle Compare halves to overlay the prior half, and dots mark saved Change Log edits.</small>
                </section>

                <div className="overview-toolbar-strip no-print">
                  <span className="muted-copy">Drag module headers below to customize your Overview layout.</span>
                  <div className="overview-toolbar-actions">
                    <button
                      type="button"
                      className={`button button-xs ${splitCompare ? "button-dark" : "button-light"}`}
                      onClick={() => setSplitCompare((curr) => !curr)}
                    >
                      <GitCompareIcon />
                      <span>{splitCompare ? "Stacked view" : "Split compare"}</span>
                    </button>
                    <button
                      type="button"
                      className="button button-light button-xs"
                      onClick={() => setStatCardOpen(true)}
                    >
                      <GlobeIcon />
                      <span>Share stat card</span>
                    </button>
                  </div>
                </div>

                <div className={`bento-draggable-grid ${splitCompare ? "is-split-compare" : ""}`}>
                  {bentoOrder.map((cardKey) => {
                    const moveCard = (targetKey: string) => {
                      if (!draggedCard || draggedCard === targetKey) return;
                      setBentoOrder((prev) => {
                        const next = [...prev];
                        const from = next.indexOf(draggedCard);
                        const to = next.indexOf(targetKey);
                        if (from < 0 || to < 0) return prev;
                        next.splice(from, 1);
                        next.splice(to, 0, draggedCard);
                        return next;
                      });
                      setDraggedCard(null);
                    };
                    return (
                      <div
                        key={cardKey}
                        className={`bento-drag-item ${draggedCard === cardKey ? "is-dragging" : ""}`}
                        draggable
                        onDragStart={() => setDraggedCard(cardKey)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => moveCard(cardKey)}
                        onDragEnd={() => setDraggedCard(null)}
                      >
                        {cardKey === "kpis" && <CalendarHeatmapSvg dailyPoints={report.searchConsole.daily} />}
                        {cardKey === "heatmap" && <OrganicFunnelSvg report={report} />}
                        {cardKey === "funnel" && <PositionDistributionChart queries={report.searchConsole.queries} />}
                        {cardKey === "positions" && (
                          <div className="p6-chart-card glass-ambient-card">
                            <div className="p6-chart-head">
                              <div>
                                <span className="plan-eyebrow">Quick workspace jump</span>
                                <h4>Deep diagnostic lab</h4>
                              </div>
                            </div>
                            <p className="muted-copy">
                              Launch the Quick-Win 4-Quadrant Matrix, Snippet CTR Audit, Live SERP Preview, CSV Importer, Core Web Vitals test, and Paddle Billing.
                            </p>
                            <button type="button" className="button button-dark button-sm" onClick={() => setActiveSection("lab")}>
                              <span>Open Strategy Lab</span>
                              <ArrowIcon />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {activePlan.features.searchIntent && (
                  <section className="app-panel">
                    <div className="seo-opportunities-heading">
                      <div>
                        <b><LayersIcon /> Search intent groups</b>
                        <span>Rule-based query classification to help prioritize content types.</span>
                      </div>
                      <span>{report.intentGroups.length} groups</span>
                    </div>
                    <div className="plan-insight-grid">
                      {report.intentGroups.map((group) => (
                        <article key={group.intent}>
                          <b>{group.intent.replaceAll("_", " ")}</b>
                          <strong>{group.impressions.toLocaleString()} impressions</strong>
                          <small>{group.queryCount} queries · {group.clicks.toLocaleString()} clicks · position {group.averagePosition.toFixed(1)}</small>
                          <span>{group.examples.join(" · ")}</span>
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                {activePlan.features.countryDeviceBreakdown && (
                  <section className="app-panel">
                    <div className="seo-opportunities-heading">
                      <div>
                        <b><GlobeIcon /> Audience search segments</b>
                        <span>Search Console country and device performance.</span>
                      </div>
                    </div>
                    <div className="plan-insight-grid">
                      <article>
                        <b>Top countries</b>
                        {report.searchConsole.countryBreakdown.slice(0, 5).map((item) => (
                          <span key={item.name}>{item.name} · {item.impressions.toLocaleString()} impressions · {item.clicks.toLocaleString()} clicks</span>
                        ))}
                      </article>
                      <article>
                        <b>Devices</b>
                        {report.searchConsole.deviceBreakdown.map((item) => {
                          const lower = item.name.toLowerCase();
                          const DeviceIcon = lower.includes("mobile")
                            ? SmartphoneIcon
                            : lower.includes("tablet")
                              ? TabletIcon
                              : MonitorIcon;
                          return (
                            <span key={item.name} className="device-segment-row">
                              <DeviceIcon />
                              <span>{item.name} · {item.impressions.toLocaleString()} impr · {item.clicks.toLocaleString()} clicks</span>
                            </span>
                          );
                        })}
                      </article>
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* Queries */}
            {activeSection === "queries" && report && (
              <div className="app-section-stack">
                <section className="app-panel">
                  <div className="seo-opportunities-heading">
                    <div>
                      <b>Branded vs Non-Branded</b>
                      <span>Separate brand-name searches from organic discovery queries using your own brand terms.</span>
                    </div>
                    <div className="trend-metric-switch" role="group" aria-label="Filter queries by brand segment">
                      <button type="button" aria-pressed={brandSegment === "all"} onClick={() => setBrandSegment("all")}>All</button>
                      <button type="button" aria-pressed={brandSegment === "non_branded"} onClick={() => setBrandSegment("non_branded")}>Non-Branded</button>
                      <button type="button" aria-pressed={brandSegment === "branded"} onClick={() => setBrandSegment("branded")}>Branded</button>
                    </div>
                  </div>

                  <div className="brand-terms-bar">
                    <input
                      type="text"
                      aria-label="Brand terms"
                      placeholder="Enter brand terms separated by commas (e.g. orgarank, orga rank)"
                      value={brandTermsInput}
                      onChange={(event) => { setBrandTermsInput(event.target.value); setBrandTermsStatus(""); }}
                    />
                    <button className="auth-secondary" type="button" onClick={saveBrandTerms} disabled={savingBrandTerms}>
                      <span>{savingBrandTerms ? "Saving…" : "Save brand terms"}</span>
                    </button>
                  </div>
                  {brandTermsStatus && <small className="brand-terms-status">{brandTermsStatus}</small>}

                  {brandAnalysis && brandAnalysis.brandTerms.length > 0 && (
                    <div className="brand-split-visual-row">
                      <BrandSplitDonut
                        brandedClicks={brandAnalysis.summary.brandedClicks}
                        nonBrandedClicks={brandAnalysis.summary.nonBrandedClicks}
                      />
                      <div className="brand-split-grid">
                        <div>
                          <small>Non-Branded clicks</small>
                          <b>{brandAnalysis.summary.nonBrandedClicks.toLocaleString()}</b>
                          <span>{(brandAnalysis.summary.nonBrandedClickShare * 100).toFixed(1)}% share · {brandAnalysis.summary.nonBrandedQueries} queries</span>
                        </div>
                        <div>
                          <small>Branded clicks</small>
                          <b>{brandAnalysis.summary.brandedClicks.toLocaleString()}</b>
                          <span>{(brandAnalysis.summary.brandedClickShare * 100).toFixed(1)}% share · {brandAnalysis.summary.brandedQueries} queries</span>
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                <section className="app-panel">
                  <div className="integration-breakdown-heading">
                    <div>
                      <b>Top search queries</b>
                      <small>Showing {Math.min(25, sortedQueries.length)} of {sortedQueries.length} filtered rows</small>
                    </div>
                    {activePlan.features.csvExport ? (
                      <button className="report-export-button" type="button" onClick={() => downloadCsv("orgarank-search-queries.csv", sortedQueries)} disabled={!sortedQueries.length}>
                        <DownloadIcon />
                        <span>Export all CSV</span>
                      </button>
                    ) : <span className="plan-locked-label">Developer feature</span>}
                  </div>
                  <div className="report-table-controls" style={{ marginTop: 12 }}>
                    <input type="search" aria-label="Filter search queries" placeholder="Filter queries…" value={queryFilter} onChange={(event) => setQueryFilter(event.target.value)} />
                    <div className="select-wrap">
                      <select aria-label="Sort search queries" value={querySort} onChange={(event) => setQuerySort(event.target.value as typeof querySort)}>
                        <option value="clicks">Sort: clicks</option>
                        <option value="impressions">Sort: impressions</option>
                        <option value="ctr">Sort: CTR</option>
                        <option value="position">Sort: position</option>
                      </select>
                      <ChevronDownIcon className="select-chevron" />
                    </div>
                    <button
                      type="button"
                      className="density-toggle-btn"
                      onClick={() => setTableDensity((curr) => (curr === "compact" ? "comfortable" : "compact"))}
                      aria-label="Toggle table density"
                      title="Toggle compact or comfortable rows"
                    >
                      <SlidersIcon />
                      <span>{tableDensity === "compact" ? "Compact" : "Comfortable"}</span>
                    </button>
                  </div>
                  <FacetedFilterBuilder
                    activeChips={queryChips}
                    onToggleChip={(chip) =>
                      setQueryChips((prev) => (prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip]))
                    }
                    onClear={() => setQueryChips([])}
                    onSaveView={(name) => {
                      void fetch("/api/workspace/views", {
                        method: "POST",
                        credentials: "same-origin",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ name, scope: "queries", filters: { chips: queryChips, queryFilter } }),
                      }).then((res) => {
                        pushToast(res.ok ? `Saved view "${name}".` : "Could not save view.", res.ok ? "success" : "warning");
                      });
                    }}
                  />
                  {sortedQueries.length ? (
                    <div className={`integration-table-wrap has-sticky-col ${tableDensity === "compact" ? "is-compact" : ""}`} style={{ marginTop: 12 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>Query</th>
                            {(["clicks", "impressions", "ctr", "position"] as const).map((col) => (
                              <th className="num" key={col}>
                                <button
                                  type="button"
                                  className={`th-sort-btn ${querySort === col ? "is-sorted" : ""}`}
                                  onClick={() => setQuerySort(col)}
                                >
                                  <span>{col === "ctr" ? "CTR" : col.charAt(0).toUpperCase() + col.slice(1)}</span>
                                  {querySort === col && <small aria-hidden="true">{col === "position" ? "↑" : "↓"}</small>}
                                </button>
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {sortedQueries.slice(0, 25).map((item) => {
                            const clickPct = Math.round((item.clicks / maxQueryClicks) * 100);
                            const imprPct = Math.round((item.impressions / maxQueryImpr) * 100);
                            return (
                              <tr
                                key={item.name}
                                className="is-clickable-row"
                                onClick={() => setDrawer({ kind: "row", rowKind: "query", row: item })}
                              >
                                <td title={item.name}>{item.name}</td>
                                <td className="num micro-bar-cell" style={{ ["--bar-pct" as string]: `${clickPct}%` }}>{item.clicks.toLocaleString()}</td>
                                <td className="num micro-bar-cell is-soft" style={{ ["--bar-pct" as string]: `${imprPct}%` }}>{item.impressions.toLocaleString()}</td>
                                <td className="num">{(item.ctr * 100).toFixed(1)}%</td>
                                <td className="num">{item.position.toFixed(1)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : <p className="inline-loading">No query rows match this filter.</p>}
                </section>
              </div>
            )}

            {/* Pages, GSC+GA4 Attribution & URL Inspection */}
            {activeSection === "pages" && report && (
              <div className="app-section-stack">
                <section className="app-panel">
                  <div className="seo-opportunities-heading">
                    <div>
                      <b>GSC + GA4 landing page attribution</b>
                      <span>Join organic search clicks with GA4 sessions, engagement, and conversion signals by normalized path.</span>
                    </div>
                    <div className="trend-metric-switch" role="group" aria-label="Filter pages by attribution signal">
                      <button type="button" aria-pressed={attributionFilter === "all"} onClick={() => setAttributionFilter("all")}>All</button>
                      <button type="button" aria-pressed={attributionFilter === "high_traffic_low_conv"} onClick={() => setAttributionFilter("high_traffic_low_conv")}>Review conversion</button>
                      <button type="button" aria-pressed={attributionFilter === "high_converting"} onClick={() => setAttributionFilter("high_converting")}>Top converters</button>
                    </div>
                  </div>
                  <div className="attr-summary-grid">
                    <div>
                      <small>Matched pages</small>
                      <b>{pageAttribution.summary.matchedPages}</b>
                      <span>{pageAttribution.summary.gscOnlyPages} GSC only</span>
                    </div>
                    <div>
                      <small>Total conversions</small>
                      <b>{pageAttribution.summary.totalConversions.toLocaleString()}</b>
                      <span>{pageAttribution.summary.totalSessions.toLocaleString()} organic sessions</span>
                    </div>
                    <div>
                      <small>Avg conv. rate</small>
                      <b>{(pageAttribution.summary.averageConversionRate * 100).toFixed(2)}%</b>
                      <span>Across matched pages</span>
                    </div>
                    <div>
                      <small>Review conversion</small>
                      <b>{pageAttribution.summary.highTrafficLowConvCount}</b>
                      <span>High traffic, low conv.</span>
                    </div>
                    <div>
                      <small>Top converters</small>
                      <b>{pageAttribution.summary.highConvertingCount}</b>
                      <span>Above-average rate</span>
                    </div>
                  </div>
                </section>

                <section className="app-panel">
                  <div className="integration-breakdown-heading">
                    <div>
                      <b>Top pages</b>
                      <small>Showing {Math.min(25, sortedPages.length)} of {sortedPages.length} filtered rows</small>
                    </div>
                    {activePlan.features.csvExport ? (
                      <button className="report-export-button" type="button" onClick={() => downloadCsv("orgarank-search-pages.csv", sortedPages)} disabled={!sortedPages.length}>
                        <DownloadIcon />
                        <span>Export all CSV</span>
                      </button>
                    ) : <span className="plan-locked-label">Developer feature</span>}
                  </div>
                  <div className="report-table-controls" style={{ marginTop: 12 }}>
                    <input type="search" aria-label="Filter pages" placeholder="Filter page URLs…" value={pageFilter} onChange={(event) => setPageFilter(event.target.value)} />
                    <div className="select-wrap">
                      <select aria-label="Sort pages" value={pageSort} onChange={(event) => setPageSort(event.target.value as typeof pageSort)}>
                        <option value="clicks">Sort: clicks</option>
                        <option value="impressions">Sort: impressions</option>
                        <option value="ctr">Sort: CTR</option>
                        <option value="position">Sort: position</option>
                      </select>
                      <ChevronDownIcon className="select-chevron" />
                    </div>
                  </div>
                  {!activePlan.features.urlInspection && (
                    <div className="plan-locked-feature">
                      <b>Developer feature · Google URL Inspection</b>
                      <span>Inspect Google's indexed version for individual pages. Developer includes 25 inspections/month; Pro includes 500.</span>
                    </div>
                  )}
                  {activePlan.features.bulkUrlInspection && (
                    <div className="bulk-inspection-controls" style={{ marginTop: 12 }}>
                      <button className="report-export-button" type="button" onClick={inspectSelectedUrls} disabled={!selectedInspectionUrls.length || Boolean(inspectingUrl)}>
                        <FileSearchIcon />
                        <span>Inspect selected ({selectedInspectionUrls.length}/20)</span>
                      </button>
                      <small>Pro bulk mode · up to 20 URLs per batch.</small>
                    </div>
                  )}
                  {inspectionError && <p className="integration-error" role="alert">{inspectionError}</p>}
                  {sortedPages.length ? (
                    <div className={`integration-table-wrap has-sticky-col ${tableDensity === "compact" ? "is-compact" : ""}`} style={{ marginTop: 12 }}>
                      <table>
                        <thead>
                          <tr>
                            {activePlan.features.bulkUrlInspection && <th>Select</th>}
                            <th>Page</th>
                            {(["clicks", "impressions", "ctr", "position"] as const).map((col) => (
                              <th className="num" key={col}>
                                <button
                                  type="button"
                                  className={`th-sort-btn ${pageSort === col ? "is-sorted" : ""}`}
                                  onClick={() => setPageSort(col)}
                                >
                                  <span>{col === "ctr" ? "CTR" : col.charAt(0).toUpperCase() + col.slice(1)}</span>
                                  {pageSort === col && <small aria-hidden="true">{col === "position" ? "↑" : "↓"}</small>}
                                </button>
                              </th>
                            ))}
                            <th className="num">Sessions</th>
                            <th className="num">Conv.</th>
                            <th>Signal</th>
                            {activePlan.features.urlInspection && <th>Google index</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {sortedPages.slice(0, 25).map((item) => {
                            const attr = attributionByUrl.get(item.name);
                            return (
                              <tr
                                key={item.name}
                                className="is-clickable-row"
                                onClick={() => setDrawer({ kind: "row", rowKind: "page", row: item })}
                              >
                                {activePlan.features.bulkUrlInspection && (
                                  <td onClick={(event) => event.stopPropagation()}>
                                    <input
                                      type="checkbox"
                                      aria-label={`Select ${item.name} for bulk URL inspection`}
                                      checked={selectedInspectionUrls.includes(item.name)}
                                      disabled={!selectedInspectionUrls.includes(item.name) && selectedInspectionUrls.length >= 20}
                                      onChange={(event) => setSelectedInspectionUrls((current) => event.target.checked ? [...current, item.name] : current.filter((value) => value !== item.name))}
                                    />
                                  </td>
                                )}
                                <td title={item.name}>{item.name}</td>
                                <td className="num micro-bar-cell" style={{ ["--bar-pct" as string]: `${Math.round((item.clicks / maxPageClicks) * 100)}%` }}>{item.clicks.toLocaleString()}</td>
                                <td className="num micro-bar-cell is-soft" style={{ ["--bar-pct" as string]: `${Math.round((item.impressions / maxPageImpr) * 100)}%` }}>{item.impressions.toLocaleString()}</td>
                                <td className="num">{(item.ctr * 100).toFixed(1)}%</td>
                                <td className="num">{item.position.toFixed(1)}</td>
                                <td className="num">{attr && attr.sessions !== null ? attr.sessions.toLocaleString() : "—"}</td>
                                <td className="num">{attr && attr.conversions !== null ? attr.conversions.toLocaleString() : "—"}</td>
                                <td>
                                  <span className={`attr-signal ${attr?.signal || "gsc_only"}`}>
                                    {attributionSignalLabels[attr?.signal || "gsc_only"] || "GSC only"}
                                  </span>
                                </td>
                                {activePlan.features.urlInspection && (
                                  <td>
                                    <button className="url-inspect-button" type="button" onClick={() => urlInspections[item.name] ? setDrawer({ kind: "inspection", url: item.name, result: urlInspections[item.name] }) : inspectUrl(item.name)} disabled={Boolean(inspectingUrl)}>
                                      <FileSearchIcon />
                                      <span>{inspectingUrl === item.name ? "Inspecting…" : urlInspections[item.name] ? "View status" : "Inspect URL"}</span>
                                    </button>
                                  </td>
                                )}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : <p className="inline-loading">No page rows match this filter.</p>}
                </section>
              </div>
            )}

            {/* Opportunities (with conservative impact estimator + opens slide-over drawer) */}
            {activeSection === "opportunities" && report && (
              <section className="app-panel">
                <div className="seo-opportunities-heading">
                  <div>
                    <b>SEO opportunities</b>
                    <span>Select any opportunity to inspect full metrics, conservative click-lift estimate, and suggested next steps.</span>
                  </div>
                  <span>{report.opportunities.length} found</span>
                </div>
                <ClickLiftSimulator
                  impressions={report.searchConsole.impressions}
                  currentCtr={report.searchConsole.ctr}
                  currentClicks={report.searchConsole.clicks}
                />
                <OpportunityScatterChart queries={report.searchConsole.queries} />
                {report.opportunities.length ? report.opportunities.map((item) => {
                  const impact = estimateOpportunityImpact(item, report.searchConsole.ctr);
                  return (
                    <button
                      type="button"
                      className="seo-opportunity drawer-trigger-card"
                      key={item.id}
                      onClick={() => setDrawer({ kind: "opportunity", item })}
                    >
                      <div className="seo-opportunity-top">
                        <span className={`seo-priority ${item.priority}`}>{item.priority} priority</span>
                        <span className="seo-opportunity-kind">· {item.type.replaceAll("_", " ")}</span>
                        {impact.estimatedExtraClicks > 0 && (
                          <span className="impact-estimate-label">
                            Est. +{impact.estimatedExtraClicks.toLocaleString()} clicks
                          </span>
                        )}
                        <ChevronRightIcon className="drawer-trigger-arrow" />
                      </div>
                      <b className="seo-opportunity-target">{item.target}</b>
                      <div className="seo-opportunity-evidence">
                        <span>{item.evidence.impressions.toLocaleString()} impressions</span>
                        <span>·</span>
                        <span>{item.evidence.clicks.toLocaleString()} clicks</span>
                        <span>·</span>
                        <span>{(item.evidence.ctr * 100).toFixed(1)}% CTR</span>
                        <span>·</span>
                        <span>Pos {item.evidence.position.toFixed(1)}</span>
                      </div>
                    </button>
                  );
                }) : (
                  <div className="app-empty-state app-no-opportunities">
                    <PulseIcon />
                    <b>No clear SEO opportunities in this reporting window</b>
                    <p>Your data did not meet OrgaRank’s current review thresholds. This does not mean the site has no SEO issues. Try a longer period or inspect the query and page data directly.</p>
                    <div className="app-setup-actions">
                      <button
                        type="button"
                        className="auth-secondary"
                        onClick={() => setActiveSection("queries")}
                      >
                        Review search queries
                      </button>
                      <button
                        type="button"
                        className="button button-dark"
                        onClick={() => {
                          setReportWindow("90");
                          invalidateReport();
                          setActiveSection("overview");
                        }}
                      >
                        Explore 90 days
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Change Log & Before/After Tracker */}
            {activeSection === "annotations" && (
              <ChangeLogPanel
                annotations={annotations}
                dailySeries={report?.searchConsole.daily || []}
                saving={savingAnnotation}
                error={annotationError}
                prefill={annotationPrefill}
                onClearPrefill={() => setAnnotationPrefill(null)}
                onCreate={createAnnotation}
                onUpdateStatus={updateAnnotationStatus}
                onDelete={deleteAnnotation}
                measurements={annotationMeasurements}
                currentReport={report ? {
                  siteUrl: selectedSite,
                  range: report.range,
                  queries: report.searchConsole.queries,
                  pages: report.searchConsole.pages,
                } : null}
                savingMeasurementId={savingAnnotationMeasurementId}
                measurementError={annotationMeasurementError}
                onSaveMeasurement={captureAnnotationMeasurement}
              />
            )}

            {/* Shareable Client Reports & Printable PDF */}
            {activeSection === "reports" && (
              <ReportsSharePanel
                shares={shares}
                hasReport={Boolean(report)}
                selectedSite={selectedSite}
                dateRangeLabel={report ? `${report.range.startDate} – ${report.range.endDate}` : ""}
                creating={creatingShare}
                error={shareError}
                latestUrl={latestShareUrl}
                onCreateShare={createShareLink}
                onRevokeShare={revokeShareLink}
              />
            )}

            {/* Alerts & Snapshot History */}
            {activeSection === "alerts" && (
              <AlertsHistoryPanel
                hasReport={Boolean(report)}
                anomalies={anomalyResult.anomalies}
                evaluatedDays={anomalyResult.summary.evaluatedDays}
                alertRules={alertRules}
                savingRules={savingRules}
                rulesStatus={rulesStatus}
                snapshots={snapshots}
                savingSnapshot={savingSnapshot}
                snapshotError={snapshotError}
                healthScore={healthScore.score}
                selectedSite={selectedSite}
                onSaveRules={saveAlertRules}
                onSaveSnapshot={saveReportSnapshot}
                onDeleteSnapshot={deleteReportSnapshot}
                onInvestigateAnomaly={(anomaly) => {
                  setAnnotationPrefill({
                    title: `Investigate ${anomaly.metricLabel} ${anomaly.direction} (${anomaly.date})`,
                    target: selectedSite || anomaly.metricLabel,
                    category: anomaly.direction === "drop" ? "technical_fix" : "other",
                    notes: `${anomaly.summary} ${anomaly.nextStep}`,
                  });
                  setActiveSection("annotations");
                }}
              />
            )}

            {/* Prioritized SEO Action Plan & Tracked Watchlist */}
            {activeSection === "watchlist" && (
              <WatchlistActionPanel
                hasReport={Boolean(report)}
                actionPlan={actionPlan}
                watchlist={watchlist}
                queries={report?.searchConsole.queries || []}
                pages={report?.searchConsole.pages || []}
                savingTarget={savingTarget}
                watchlistError={watchlistError}
                onAddTarget={addWatchlistTarget}
                onDeleteTarget={deleteWatchlistTarget}
                onSendToChangeLog={(item) => {
                  setAnnotationPrefill({
                    title: item.title,
                    target: item.target,
                    category: item.category,
                    notes: item.nextStep || item.reason,
                  });
                  setActiveSection("annotations");
                }}
              />
            )}

            {/* Content Groups & Keyword Topic Clusters */}
            {activeSection === "clusters" && (
              <ClustersGroupsPanel
                hasReport={Boolean(report)}
                contentGroups={contentGroups}
                keywordClusters={keywordClusters}
              />
            )}

            {/* Agency Hub: Portfolio, White-Label Branding, Webhooks & Team RBAC */}
            {activeSection === "lab" && (
              <StrategyLabPanel
                report={report as unknown as Record<string, unknown> | null}
                siteUrl={selectedSite}
                onToast={(msg, tone) => pushToast(msg, tone === "error" ? "warning" : tone)}
                onOpenStatCard={() => setStatCardOpen(true)}
              />
            )}

            {activeSection === "agency" && (
              <AgencyHubPanel
                sites={portfolioSites}
                selectedSite={selectedSite}
                snapshots={snapshots}
                branding={branding}
                savingBranding={savingBranding}
                brandingStatus={brandingStatus}
                channels={channels}
                channelStatus={channelStatus}
                teamRole={teamRole}
                members={members}
                invites={invites}
                teamStatus={teamStatus}
                onSelectSite={(siteId) => {
                  setSelectedSite(siteId);
                  invalidateReport();
                  setActiveSection("overview");
                }}
                onSaveBranding={saveBranding}
                onCreateChannel={createChannel}
                onTestChannel={testChannel}
                onDeleteChannel={deleteChannel}
                onInviteMember={inviteMember}
                onUpdateMemberRole={updateMemberRole}
                onRevokeInvite={revokeInvite}
              />
            )}

            {/* Cannibalization */}
            {activeSection === "cannibalization" && report && (
              <section className="app-panel">
                {activePlan.features.keywordCannibalization ? (
                  <>
                    <div className="seo-opportunities-heading">
                      <div>
                        <b>Keyword cannibalization</b>
                        <span>Potential query overlap detected from Search Console query-to-page data.</span>
                      </div>
                      <span>{report.cannibalization.length} flagged</span>
                    </div>
                    {report.cannibalization.length ? report.cannibalization.map((finding) => (
                      <article className="cannibalization-card" key={finding.id}>
                        <div className="seo-opportunity-top">
                          <span className={`seo-priority ${finding.signal === "stronger" ? "high" : "medium"}`}>{finding.signal === "stronger" ? "Review first" : "Monitor"}</span>
                          <span className="seo-opportunity-kind">· {finding.pageCount} landing pages</span>
                        </div>
                        <b className="seo-opportunity-target">{finding.query}</b>
                        <p>{finding.reason}</p>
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
                    )) : <p className="inline-loading">No potential query overlap met the minimum thresholds.</p>}
                  </>
                ) : (
                  <div className="plan-locked-feature"><b>Developer feature · Keyword cannibalization</b><span>Upgrade to Developer for query-to-page overlap analysis across your Search Console data.</span></div>
                )}
              </section>
            )}

            {/* Content & Query Decay */}
            {activeSection === "decay" && report && (
              <div className="app-section-stack">
                <section className="app-panel">
                  {activePlan.features.contentDecay ? (
                    <>
                      <div className="seo-opportunities-heading">
                        <div>
                          <b>Content decay monitor</b>
                          <span>Compared with {report.contentDecay.previousRange.startDate} – {report.contentDecay.previousRange.endDate}</span>
                        </div>
                        <span>{report.contentDecay.findings.length} flagged</span>
                      </div>
                      {report.contentDecay.findings.length ? report.contentDecay.findings.map((finding) => (
                        <article className="content-decay-card" key={finding.id}>
                          <b className="seo-opportunity-target">{finding.url}</b>
                          <div className="content-decay-comparison">
                            <div><small>Previous clicks</small><b>{finding.previous.clicks.toLocaleString()}</b><small>{finding.previous.impressions.toLocaleString()} impr.</small></div>
                            <div><small>Current clicks</small><b>{finding.current.clicks.toLocaleString()}</b><small>{finding.current.impressions.toLocaleString()} impr.</small></div>
                            <div><small>Impressions change</small><b className="content-decay-negative">{(finding.changes.impressionsPercent * 100).toFixed(0)}%</b><small>Pos {finding.previous.position.toFixed(1)} → {finding.current.position.toFixed(1)}</small></div>
                          </div>
                          <p>{finding.reason}</p>
                        </article>
                      )) : <p className="inline-loading">No significant page declines met the comparison thresholds.</p>}
                    </>
                  ) : (
                    <div className="plan-locked-feature"><b>Developer feature · Content decay</b><span>Compare landing-page performance against the previous equal-length reporting period.</span></div>
                  )}
                </section>

                <section className="app-panel">
                  {activePlan.features.queryDecay ? (
                    <>
                      <div className="seo-opportunities-heading">
                        <div>
                          <b>Search query decline monitor</b>
                          <span>Compared with {report.queryDecay.previousRange.startDate} – {report.queryDecay.previousRange.endDate}</span>
                        </div>
                        <span>{report.queryDecay.findings.length} flagged</span>
                      </div>
                      {report.queryDecay.findings.length ? report.queryDecay.findings.map((finding) => (
                        <article className="content-decay-card" key={finding.id}>
                          <b className="seo-opportunity-target">{finding.query}</b>
                          <div className="content-decay-comparison">
                            <div><small>Previous clicks</small><b>{finding.previous.clicks.toLocaleString()}</b><small>{finding.previous.impressions.toLocaleString()} impr.</small></div>
                            <div><small>Current clicks</small><b>{finding.current.clicks.toLocaleString()}</b><small>{finding.current.impressions.toLocaleString()} impr.</small></div>
                            <div><small>Impressions change</small><b className="content-decay-negative">{(finding.changes.impressionsPercent * 100).toFixed(0)}%</b><small>Pos {finding.previous.position.toFixed(1)} → {finding.current.position.toFixed(1)}</small></div>
                          </div>
                          <p>{finding.reason}</p>
                        </article>
                      )) : <p className="inline-loading">No significant query declines met the comparison thresholds.</p>}
                    </>
                  ) : (
                    <div className="plan-locked-feature"><b>Developer feature · Search query decline</b><span>Find queries losing impressions, clicks or ranking visibility against the previous period.</span></div>
                  )}
                </section>
              </div>
            )}

            {/* Technical SEO Audit */}
            {activeSection === "audit" && report && (
              <section className="app-panel">
                <div className="technical-audit-controls">
                  {activePlan.features.technicalSeoAudit ? (
                    <button className="button button-dark" type="button" onClick={runTechnicalAudit} disabled={runningTechnicalAudit || Boolean(inspectingUrl) || !sortedPages.length}>
                      <ShieldCheckIcon />
                      <span>{runningTechnicalAudit ? "Auditing…" : `Run Technical SEO Audit · sample ${Math.min(activePlan.key === "pro" ? 20 : 10, sortedPages.length)} URLs`}</span>
                    </button>
                  ) : <span className="plan-locked-label">Developer feature · Sitemap and indexability audit</span>}
                  <small>Checks Search Console sitemap health and a bounded sample of indexed URLs. Developer: 10 URLs · Pro: 20 URLs.</small>
                </div>
                {technicalAuditError && <p className="integration-error" role="alert">{technicalAuditError}</p>}
                {technicalAudit && (
                  <section className="technical-audit-results" aria-label="Technical SEO audit results">
                    <div className="technical-audit-heading">
                      <b>Technical SEO Audit</b>
                      <span>{new Date(technicalAudit.generatedAt).toLocaleString()}</span>
                    </div>
                    <div className="technical-audit-summary">
                      <div><small>Sitemaps</small><b>{technicalAudit.sitemapSummary.count}</b></div>
                      <div><small>Submitted URLs</small><b>{technicalAudit.sitemapSummary.submitted.toLocaleString()}</b></div>
                      <div><small>Indexed URLs</small><b>{technicalAudit.sitemapSummary.indexed.toLocaleString()}</b></div>
                      <div><small>Sitemap errors</small><b>{technicalAudit.sitemapSummary.errors}</b></div>
                      <div><small>Sample inspected</small><b>{technicalAudit.inspectedUrlCount}</b></div>
                      <div><small>Findings</small><b>{technicalAudit.findings.length}</b></div>
                    </div>
                    {technicalAudit.findings.length ? (
                      <div className="technical-audit-findings">
                        {technicalAudit.findings.map((finding, index) => (
                          <article key={`${finding.id}-${index}`}>
                            <div>
                              <b>{finding.title}</b>
                              <span className={`audit-severity ${finding.severity}`}>{finding.severity}</span>
                            </div>
                            {finding.target && <small>{finding.target}</small>}
                            <p>{finding.evidence}</p>
                            <small>Recommended review: {finding.recommendation}</small>
                          </article>
                        ))}
                      </div>
                    ) : <p className="inline-loading">No issues were detected in the submitted sitemaps or sampled URLs.</p>}
                    <small className="technical-audit-scope">{technicalAudit.scopeNote}</small>
                  </section>
                )}
              </section>
            )}

            {/* Plan & Account */}
            {activeSection === "account" && (
              <div className="app-section-stack">
                {requestedPlan && (
                  <p className="account-retention-note auth-inline-alert app-notice" role="status">
                    <InfoIcon />
                    <span>
                      {activePlan.key === requestedPlan
                        ? `You selected the ${requestedPlan === "developer" ? "Developer" : "Pro"} plan, which is already your current plan.`
                        : `You selected the ${requestedPlan === "developer" ? "Developer" : "Pro"} plan before signing in. Continue with the highlighted plan below.`}
                    </span>
                  </p>
                )}
                <section className="plan-overview" style={{ margin: 0 }} aria-labelledby="plan-overview-title">
                  <div className="plan-overview-heading">
                    <div>
                      <span className="plan-eyebrow">Account plan</span>
                      <h2 id="plan-overview-title">{activePlan.name}</h2>
                      <p>Your feature access is enforced by the OrgaRank API.</p>
                    </div>
                    <span className="plan-current-badge">Current plan</span>
                  </div>
                  <div className="plan-usage-grid">
                    <div>
                      <small>Report refreshes this month</small>
                      <b>{planUsage?.usage.reports.used ?? 0} / {activePlan.limits.reportsPerMonth}</b>
                      <span>{planUsage?.usage.reports.remaining ?? activePlan.limits.reportsPerMonth} remaining</span>
                    </div>
                    <div>
                      <small>URL inspections this month</small>
                      <b>{planUsage?.usage.urlInspections.used ?? 0} / {activePlan.limits.urlInspectionsPerMonth}</b>
                      <span>{activePlan.limits.urlInspectionsPerMonth === 0 ? "Developer plan required" : `${planUsage?.usage.urlInspections.remaining ?? activePlan.limits.urlInspectionsPerMonth} remaining`}</span>
                    </div>
                    <div>
                      <small>Technical audits this month</small>
                      <b>{planUsage?.usage.sitemapAudits.used ?? 0} / {activePlan.limits.sitemapAuditsPerMonth}</b>
                      <span>{activePlan.limits.sitemapAuditsPerMonth === 0 ? "Developer plan required" : `${planUsage?.usage.sitemapAudits.remaining ?? activePlan.limits.sitemapAuditsPerMonth} remaining`}</span>
                    </div>
                  </div>
                  <div className="plan-upgrade-actions" style={{ marginBottom: 16, gap: 8 }}>
                    <button type="button" className={billingPeriod === "monthly" ? "auth-primary" : "auth-secondary"} aria-pressed={billingPeriod === "monthly"} onClick={() => setBillingPeriod("monthly")}>Monthly</button>
                    <button type="button" className={billingPeriod === "annual" ? "auth-primary" : "auth-secondary"} aria-pressed={billingPeriod === "annual"} onClick={() => setBillingPeriod("annual")}>Annual · Save 17%</button>
                  </div>
                  <div className="plan-comparison-grid">
                    {PLAN_CARDS.map((tier) => (
                      <article className={`plan-tier-card ${activePlan.key === tier.key ? "is-current" : ""} ${requestedPlan === tier.key ? "is-selected" : ""}`} key={tier.key}>
                        <div>
                          <b>{tier.name}{requestedPlan === tier.key ? " · Selected" : ""}</b>
                          {activePlan.key === tier.key && <span>Active</span>}
                        </div>
                        <strong>{tier.monthlyPrice && (billingPeriod === "annual" ? tier.annualPrice : tier.monthlyPrice)}{tier.key === "free" ? "" : billingPeriod === "annual" ? " / year" : " / month"}</strong>
                        {tier.key !== "free" && billingPeriod === "annual" && <small>{tier.annualEquivalent} / month, billed annually</small>}
                        <small>{tier.range}</small>
                        <small>{tier.rows}</small>
                        <small>{tier.reports}</small>
                        <p>{tier.features}</p>
                        {tier.key !== "free" && activePlan.key !== tier.key && (
                          <div className="plan-upgrade-actions">
                            <button
                              type="button"
                              className="auth-secondary"
                              disabled={billingStatus?.configured === false}
                              onClick={() => startCheckout(tier.key, billingPeriod)}
                            >
                              <span>{billingStatus?.configured === false ? "Temporarily unavailable" : requestedPlan === tier.key ? `Continue with ${tier.name}` : billingStatus?.configured ? `Upgrade to ${tier.name}` : `Checkout (${tier.name})`}</span>
                            </button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                  {billingNotice && (
                    <p className="integration-error auth-inline-alert" role="status" style={{ marginTop: 12 }}>
                      <InfoIcon />
                      <span>{billingNotice}</span>
                    </p>
                  )}
                  <small className="plan-provisioning-note">
                    {billingStatus?.configured
                      ? "Subscriptions are processed securely and activated automatically after payment verification."
                      : "Paid plan checkout is temporarily unavailable. Please contact support if you need assistance."}
                  </small>
                </section>

                <section className="account-danger-zone" style={{ margin: 0 }} aria-labelledby="delete-account-title">
                  <div className="danger-heading">
                    <AlertTriangleIcon />
                    <h2 id="delete-account-title">Delete account</h2>
                  </div>
                  <p>Permanently delete your OrgaRank account, personal workspace, sessions and locally stored Google connection data. Google token revocation is attempted before local deletion.</p>
                  <p className="account-retention-note">Deleting and recreating an account does not reset a one-time free allowance. A one-way hash of your Google account identifier is retained for up to 24 months after deletion. See the <a href="/privacy.html">Privacy Policy</a>.</p>
                  {!showDeleteAccount ? (
                    <button className="account-delete-trigger" type="button" onClick={() => setShowDeleteAccount(true)}>
                      <TrashIcon />
                      <span>Delete my account</span>
                    </button>
                  ) : (
                    <div className="account-delete-confirm">
                      <label htmlFor="delete-account-confirmation">Type DELETE to confirm</label>
                      <input id="delete-account-confirmation" className="account-delete-input" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} autoComplete="off" />
                      {deleteError && <p className="integration-error" role="alert">{deleteError}</p>}
                      <div className="account-delete-actions">
                        <button className="auth-secondary" type="button" onClick={() => { setShowDeleteAccount(false); setDeleteConfirmation(""); setDeleteError(""); }} disabled={deletingAccount}>Cancel</button>
                        <button className="account-delete-trigger" type="button" onClick={deleteAccount} disabled={deletingAccount || deleteConfirmation !== "DELETE"}>
                          <TrashIcon />
                          <span>{deletingAccount ? "Deleting…" : "Permanently delete account"}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            )}
            </div>
          </main>
        </div>

        <CommandPalette
          open={paletteOpen}
          items={paletteItems}
          onClose={() => setPaletteOpen(false)}
        />

        <FloatingBulkDock
          count={activeSection === "pages" ? selectedInspectionUrls.length : 0}
          busy={Boolean(inspectingUrl)}
          onInspect={inspectSelectedUrls}
          onExport={() => {
            if (!report) return;
            const picked = new Set(selectedInspectionUrls);
            const rows = sortedPages.filter((row) => picked.has(row.name));
            downloadCsv("orgarank-selected-pages.csv", rows);
            pushToast(`Exported ${rows.length} selected pages.`);
          }}
          onClear={() => setSelectedInspectionUrls([])}
        />

        <ToastStack toasts={toasts} onDismiss={dismissToast} />

        {/* Slide-over Detail Drawer */}
        {drawer && (
          <div className="drawer-backdrop" onClick={() => setDrawer(null)}>
            <aside className="slide-drawer" role="dialog" aria-modal="true" aria-label="Evidence details" onClick={(event) => event.stopPropagation()}>
              <div className="slide-drawer-head">
                <div>
                  <span className="plan-eyebrow">
                    {drawer.kind === "opportunity"
                      ? "Opportunity detail"
                      : drawer.kind === "row"
                        ? (drawer.rowKind === "query" ? "Query snapshot" : "Landing page snapshot")
                        : "URL Inspection"}
                  </span>
                  <h3>
                    {drawer.kind === "opportunity"
                      ? drawer.item.type.replaceAll("_", " ")
                      : drawer.kind === "row"
                        ? "Quick inspect"
                        : "Indexed status"}
                  </h3>
                </div>
                <button type="button" className="drawer-close-btn" aria-label="Close drawer" onClick={() => setDrawer(null)}>
                  <CloseIcon />
                </button>
              </div>

              {drawer.kind === "row" ? (() => {
                const siteCtr = report?.searchConsole.ctr || 0;
                const ctrDeltaPts = (drawer.row.ctr - siteCtr) * 100;
                return (
                  <div className="slide-drawer-body">
                    <b className="drawer-target">{drawer.row.name}</b>
                    <p className="drawer-copy">
                      {drawer.row.ctr >= siteCtr
                        ? `Performing ${ctrDeltaPts.toFixed(1)} percentage points above your site average CTR (${(siteCtr * 100).toFixed(1)}%).`
                        : `Currently ${Math.abs(ctrDeltaPts).toFixed(1)} percentage points below your site average CTR (${(siteCtr * 100).toFixed(1)}%).`}
                    </p>
                    <div className="drawer-metrics-grid">
                      <div><small>Clicks</small><b>{drawer.row.clicks.toLocaleString()}</b></div>
                      <div><small>Impressions</small><b>{drawer.row.impressions.toLocaleString()}</b></div>
                      <div><small>CTR</small><b>{(drawer.row.ctr * 100).toFixed(2)}%</b></div>
                      <div><small>Avg pos</small><b>{drawer.row.position.toFixed(1)}</b></div>
                    </div>
                    <div className="drawer-action-row">
                      <button
                        type="button"
                        className="button button-dark"
                        onClick={() => {
                          setAnnotationPrefill({
                            title: drawer.rowKind === "query" ? "Optimize query snippet & copy" : "Refresh landing page",
                            target: drawer.row.name,
                            category: drawer.rowKind === "query" ? "title_meta" : "content_update",
                            notes: `Current position ${drawer.row.position.toFixed(1)}, CTR ${(drawer.row.ctr * 100).toFixed(1)}%, ${drawer.row.impressions.toLocaleString()} impressions.`,
                          });
                          setDrawer(null);
                          setActiveSection("annotations");
                        }}
                      >
                        <CalendarIcon />
                        <span>Log change</span>
                      </button>
                      <button
                        type="button"
                        className="auth-secondary"
                        disabled={savingTarget}
                        onClick={async () => {
                          await addWatchlistTarget({
                            kind: drawer.rowKind,
                            target: drawer.row.name,
                            targetPosition: drawer.rowKind === "query" ? Math.max(1, Math.round(drawer.row.position - 2)) : null,
                            note: `Added from quick inspect (pos ${drawer.row.position.toFixed(1)})`,
                          });
                          pushToast(`Added to watchlist: ${drawer.row.name}`);
                          setDrawer(null);
                        }}
                      >
                        <BookmarkIcon filled />
                        <span>Watch target</span>
                      </button>
                    </div>
                  </div>
                );
              })() : drawer.kind === "opportunity" ? (() => {
                const impact = estimateOpportunityImpact(drawer.item, report?.searchConsole.ctr || 0);
                return (
                  <div className="slide-drawer-body">
                    <div className="seo-opportunity-top">
                      <span className={`seo-priority ${drawer.item.priority}`}>{drawer.item.priority} priority</span>
                    </div>
                    <b className="drawer-target">{drawer.item.target}</b>
                    <p className="drawer-copy">{drawer.item.reason}</p>
                    <div className="drawer-metrics-grid">
                      <div><small>Impressions</small><b>{drawer.item.evidence.impressions.toLocaleString()}</b></div>
                      <div><small>Clicks</small><b>{drawer.item.evidence.clicks.toLocaleString()}</b></div>
                      <div><small>CTR</small><b>{(drawer.item.evidence.ctr * 100).toFixed(1)}%</b></div>
                      <div><small>Position</small><b>{drawer.item.evidence.position.toFixed(1)}</b></div>
                    </div>
                    {impact.estimatedExtraClicks > 0 && (
                      <div className="impact-estimate-box">
                        <small>Conservative estimated lift</small>
                        <b>+~{impact.estimatedExtraClicks.toLocaleString()} clicks / window</b>
                        <span>{impact.basis} Target CTR: {(impact.targetCtr * 100).toFixed(1)}%.</span>
                      </div>
                    )}
                    <div className="seo-opportunity-action">
                      <b>Suggested next step</b>
                      <span>{drawer.item.nextStep}</span>
                    </div>
                    <div className="drawer-action-row">
                      <button
                        type="button"
                        className="button button-dark"
                        onClick={() => {
                          const targetKind: "query" | "page" = drawer.item.type === "page_visibility" ? "page" : "query";
                          setAnnotationPrefill({
                            title: drawer.item.type === "ctr_review"
                              ? `Improve title & snippet CTR`
                              : drawer.item.type === "striking_distance"
                                ? `Optimize near-page-one query`
                                : `Refresh landing page visibility`,
                            target: drawer.item.target,
                            category: drawer.item.type === "ctr_review" ? "title_meta" : "content_update",
                            notes: drawer.item.nextStep,
                            opportunity: report && selectedSite ? {
                              id: drawer.item.id,
                              type: drawer.item.type,
                              targetKind,
                              sourceProperty: selectedSite,
                              baselineRange: report.range,
                              baselineMetrics: drawer.item.evidence,
                            } : null,
                          });
                          setDrawer(null);
                          setActiveSection("annotations");
                        }}
                      >
                        <CalendarIcon />
                        <span>Track as change</span>
                      </button>
                      <button
                        type="button"
                        className="auth-secondary"
                        disabled={savingTarget}
                        onClick={async () => {
                          const watchKind: WatchlistKind = drawer.item.type === "page_visibility" ? "page" : "query";
                          await addWatchlistTarget({
                            kind: watchKind,
                            target: drawer.item.target,
                            targetPosition: watchKind === "query" ? 5 : null,
                            note: drawer.item.nextStep,
                          });
                          setDrawer(null);
                          setActiveSection("watchlist");
                        }}
                      >
                        <TargetIcon />
                        <span>Watch target</span>
                      </button>
                    </div>
                  </div>
                );
              })() : (
                <div className="slide-drawer-body">
                  <b className="drawer-target">{drawer.url}</b>
                  <span className={`url-verdict ${drawer.result.indexStatus.verdict.toLowerCase()}`}>
                    {drawer.result.indexStatus.verdict}
                  </span>
                  <p className="drawer-copy">{drawer.result.indexStatus.coverageState || "Google has not provided a coverage state for this URL."}</p>
                  <div className="drawer-metrics-grid">
                    <div><small>Robots</small><b>{drawer.result.indexStatus.robotsTxtState || "—"}</b></div>
                    <div><small>Indexing</small><b>{drawer.result.indexStatus.indexingState || "—"}</b></div>
                    <div><small>Fetch</small><b>{drawer.result.indexStatus.pageFetchState || "—"}</b></div>
                    <div><small>Rich results</small><b>{drawer.result.richResultsVerdict || "—"}</b></div>
                  </div>
                  {drawer.result.indexStatus.googleCanonical && drawer.result.indexStatus.userCanonical && drawer.result.indexStatus.googleCanonical !== drawer.result.indexStatus.userCanonical && (
                    <p className="url-canonical-warning">Canonical mismatch: Google selected {drawer.result.indexStatus.googleCanonical}, while the page declares {drawer.result.indexStatus.userCanonical}.</p>
                  )}
                  {drawer.result.inspectionResultLink && (
                    <a className="button button-primary" href={drawer.result.inspectionResultLink} target="_blank" rel="noreferrer">
                      <span>Open in Search Console</span>
                      <ExternalLinkIcon />
                    </a>
                  )}
                </div>
              )}
            </aside>
          </div>
        )}

        <ShareableStatCardModal
          open={statCardOpen}
          onClose={() => setStatCardOpen(false)}
          siteLabel={selectedSite || workspace?.name || "OrgaRank Workspace"}
          clicks={report?.searchConsole.clicks || 0}
          impressions={report?.searchConsole.impressions || 0}
          ctr={report?.searchConsole.ctr || 0}
          position={report?.searchConsole.averagePosition || 0}
        />

        <ShortcutCheatSheetModal
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
        />

        {/* Mobile Bottom Thumb Navigation Bar */}
        <nav className="mobile-bottom-nav no-print" aria-label="Quick mobile navigation">
          {([
            { id: "overview" as const, label: "Overview", icon: GridIcon },
            { id: "queries" as const, label: "Queries", icon: SearchIcon },
            { id: "pages" as const, label: "Pages", icon: BarChartIcon },
            { id: "watchlist" as const, label: "Plan", icon: BookmarkIcon },
          ]).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                className={`mobile-bottom-tab ${activeSection === tab.id ? "is-active" : ""}`}
                onClick={() => setActiveSection(tab.id)}
              >
                <Icon />
                <span>{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            className="mobile-bottom-tab"
            onClick={() => setPaletteOpen(true)}
            aria-label="More sections"
          >
            <LayersIcon />
            <span>More</span>
          </button>
        </nav>
      </div>
    );
  }

  /* Interactive Strategy Lab Sandbox Preview (no auth required) */
  if (sandboxPreview) {
    return (
      <main className="sandbox-preview-shell">
        <div className="sandbox-preview-bar">
          <div>
            <strong>OrgaRank</strong> · {t.authSandboxBanner}
          </div>
          <div className="sandbox-preview-actions">
            <button
              type="button"
              className="rtl-toggle-btn"
              onClick={() => setRtlMode((curr) => !curr)}
            >
              {rtlMode ? "EN" : "AR"}
            </button>
            <button
              type="button"
              className="button button-light button-sm"
              onClick={() => setSandboxPreview(false)}
            >
              {t.authBack}
            </button>
          </div>
        </div>
        <StrategyLabPanel
          report={null}
          siteUrl="https://orgarank.tech"
          isSandbox
          onToast={(msg, tone) => pushToast(msg, tone === "error" ? "warning" : tone)}
          onOpenStatCard={() => setStatCardOpen(true)}
        />
        <ShareableStatCardModal
          open={statCardOpen}
          onClose={() => setStatCardOpen(false)}
          siteLabel="orgarank.tech (Sandbox)"
          clicks={0}
          impressions={0}
          ctr={0}
          position={0}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </main>
    );
  }

  /* Unauthenticated / Loading Sign-In Card */
  return (
    <main className="auth-page">
      <div className="auth-top">
        <Brand href="/" />
        <div className="header-actions">
          <button
            type="button"
            className="rtl-toggle-btn"
            onClick={() => setRtlMode((curr) => !curr)}
            aria-label={rtlMode ? "Switch to English LTR" : "Switch to Arabic RTL"}
          >
            {rtlMode ? "EN" : "AR"}
          </button>
          <a className="auth-back" href="/">
            <ArrowLeftIcon />
            <span>{t.authBack}</span>
          </a>
        </div>
      </div>

      <section className="auth-card" aria-labelledby="auth-title">
        <div className="auth-card-mark"><Brand compact href="/" /></div>
        {loading ? (
          <div className="auth-loading" role="status">
            <RefreshIcon className="spin-icon" />
            <span>Checking your session…</span>
          </div>
        ) : (
          <>
            <div className="auth-eyebrow">
              <span className="eyebrow-rule" aria-hidden="true" />
              <span>{t.authEyebrow}</span>
            </div>
            <h1 id="auth-title">{t.authTitle}</h1>
            <p className="auth-description">{t.authDesc}</p>
            {requestedPlan && (
              <p className="account-retention-note auth-inline-alert app-notice" role="status">
                <InfoIcon />
                <span>You selected the {requestedPlan === "developer" ? "Developer" : "Pro"} plan. Sign in and we’ll take you to Plan &amp; Account to continue.</span>
              </p>
            )}
            {error && (
              <div className="auth-message auth-inline-alert" role="alert">
                <AlertTriangleIcon />
                <span>{errorMessages[error] || "Sign-in could not be completed."}</span>
              </div>
            )}
            {auth?.setupRequired ? (
              <div className="auth-message auth-message-muted auth-inline-alert">
                <InfoIcon />
                <span>Account setup is not active yet. The database and Google OAuth credentials must be configured before sign-in can begin.</span>
              </div>
            ) : (
              <a className="auth-primary" href="/api/auth/google/start">
                <span className="google-mark-circle"><GoogleBadgeIcon /></span>
                <span>{t.authGoogleBtn}</span>
                <ArrowIcon />
              </a>
            )}
            <button
              type="button"
              className="auth-sandbox-btn"
              onClick={() => setSandboxPreview(true)}
            >
              <span>{t.authSandboxBtn}</span>
              <ArrowIcon />
            </button>
            <p className="auth-legal">
              By continuing, you agree to our <a href="/terms.html">Terms of Service</a> and acknowledge our <a href="/privacy.html">Privacy Policy</a>.
            </p>
          </>
        )}
      </section>
      <footer className="auth-footer">{t.authFooter}</footer>
    </main>
  );
}

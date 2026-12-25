export type PreviewRange = "7d" | "28d" | "90d";

export interface PreviewMetric {
  label: string;
  value: string;
  numericValue: number;
  suffix?: string;
  decimals?: number;
  change: string;
  tone: "positive" | "negative";
  trend: "up" | "down";
}

export interface PreviewChartPoint {
  label: string;
  impressions: number;
  clicks: number;
  x: number;
  yImp: number;
  yClk: number;
}

export interface PreviewOpportunity {
  id: string;
  title: string;
  detail: string;
  target: string;
  metric: string;
  kind: "ctr" | "query" | "change";
  color: "green" | "blue" | "orange";
}

export interface PreviewQueryRow {
  query: string;
  clicks: number;
  impressions: number;
  ctr: string;
  position: string;
  delta: string;
  tone: "positive" | "negative";
}

export const previewRangeLabels: Record<PreviewRange, string> = {
  "7d": "Last 7 days",
  "28d": "Last 28 days",
  "90d": "Last 90 days",
};

export const previewMetricsByRange: Record<PreviewRange, PreviewMetric[]> = {
  "7d": [
    { label: "Total clicks", value: "178", numericValue: 178, change: "+11.2% vs prior 7d", tone: "positive", trend: "up" },
    { label: "Impressions", value: "5.1k", numericValue: 5.1, suffix: "k", decimals: 1, change: "+9.4% vs prior 7d", tone: "positive", trend: "up" },
    { label: "Average CTR", value: "3.5%", numericValue: 3.5, suffix: "%", decimals: 1, change: "+0.2 pts vs prior 7d", tone: "positive", trend: "up" },
    { label: "Avg position", value: "10.8", numericValue: 10.8, decimals: 1, change: "+0.7 positions", tone: "positive", trend: "up" },
  ],
  "28d": [
    { label: "Total clicks", value: "642", numericValue: 642, change: "+8.4% vs prior period", tone: "positive", trend: "up" },
    { label: "Impressions", value: "18.4k", numericValue: 18.4, suffix: "k", decimals: 1, change: "+12.1% vs prior period", tone: "positive", trend: "up" },
    { label: "Average CTR", value: "3.5%", numericValue: 3.5, suffix: "%", decimals: 1, change: "-0.3 pts vs prior period", tone: "negative", trend: "down" },
    { label: "Avg position", value: "11.2", numericValue: 11.2, decimals: 1, change: "+1.6 positions", tone: "positive", trend: "up" },
  ],
  "90d": [
    { label: "Total clicks", value: "2,140", numericValue: 2140, change: "+19.6% vs prior 90d", tone: "positive", trend: "up" },
    { label: "Impressions", value: "59.8k", numericValue: 59.8, suffix: "k", decimals: 1, change: "+24.3% vs prior 90d", tone: "positive", trend: "up" },
    { label: "Average CTR", value: "3.6%", numericValue: 3.6, suffix: "%", decimals: 1, change: "-0.1 pts vs prior 90d", tone: "negative", trend: "down" },
    { label: "Avg position", value: "11.9", numericValue: 11.9, decimals: 1, change: "+2.4 positions", tone: "positive", trend: "up" },
  ],
};

export const previewChartsByRange: Record<PreviewRange, PreviewChartPoint[]> = {
  "7d": [
    { label: "Nov 22", impressions: 640, clicks: 21, x: 0, yImp: 112, yClk: 129 },
    { label: "Nov 23", impressions: 720, clicks: 24, x: 93, yImp: 95, yClk: 119 },
    { label: "Nov 24", impressions: 690, clicks: 22, x: 186, yImp: 102, yClk: 124 },
    { label: "Nov 25", impressions: 785, clicks: 27, x: 280, yImp: 81, yClk: 110 },
    { label: "Nov 26", impressions: 750, clicks: 26, x: 373, yImp: 89, yClk: 113 },
    { label: "Nov 27", impressions: 830, clicks: 30, x: 466, yImp: 64, yClk: 99 },
    { label: "Nov 28", impressions: 865, clicks: 32, x: 560, yImp: 52, yClk: 91 },
  ],
  "28d": [
    { label: "Nov 01", impressions: 4120, clicks: 138, x: 0, yImp: 128, yClk: 132 },
    { label: "Nov 03", impressions: 5410, clicks: 182, x: 46, yImp: 116, yClk: 122 },
    { label: "Nov 05", impressions: 5020, clicks: 168, x: 92, yImp: 121, yClk: 126 },
    { label: "Nov 07", impressions: 7180, clicks: 245, x: 138, yImp: 104, yClk: 111 },
    { label: "Nov 10", impressions: 6490, clicks: 218, x: 184, yImp: 110, yClk: 116 },
    { label: "Nov 12", impressions: 9120, clicks: 312, x: 230, yImp: 89, yClk: 102 },
    { label: "Nov 14", impressions: 8040, clicks: 278, x: 276, yImp: 98, yClk: 108 },
    { label: "Nov 17", impressions: 10540, clicks: 368, x: 322, yImp: 80, yClk: 95 },
    { label: "Nov 19", impressions: 9680, clicks: 342, x: 368, yImp: 86, yClk: 100 },
    { label: "Nov 21", impressions: 12450, clicks: 441, x: 414, yImp: 66, yClk: 86 },
    { label: "Nov 24", impressions: 11620, clicks: 415, x: 460, yImp: 72, yClk: 91 },
    { label: "Nov 26", impressions: 14180, clicks: 512, x: 506, yImp: 54, yClk: 77 },
    { label: "Nov 28", impressions: 15890, clicks: 584, x: 560, yImp: 42, yClk: 68 },
  ],
  "90d": [
    { label: "Sep 01", impressions: 14200, clicks: 460, x: 0, yImp: 132, yClk: 136 },
    { label: "Sep 15", impressions: 16800, clicks: 552, x: 70, yImp: 121, yClk: 127 },
    { label: "Oct 01", impressions: 21400, clicks: 710, x: 140, yImp: 108, yClk: 116 },
    { label: "Oct 15", impressions: 25600, clicks: 890, x: 210, yImp: 95, yClk: 107 },
    { label: "Nov 01", impressions: 24100, clicks: 842, x: 280, yImp: 100, yClk: 110 },
    { label: "Nov 08", impressions: 32500, clicks: 1160, x: 350, yImp: 78, yClk: 92 },
    { label: "Nov 15", impressions: 36900, clicks: 1318, x: 420, yImp: 66, yClk: 84 },
    { label: "Nov 22", impressions: 43200, clicks: 1545, x: 490, yImp: 51, yClk: 72 },
    { label: "Nov 28", impressions: 48600, clicks: 1790, x: 560, yImp: 36, yClk: 61 },
  ],
};

export const previewOpportunities: PreviewOpportunity[] = [
  {
    id: "opp-ctr",
    title: "Review a high-visibility page",
    detail: "Strong impressions with room to improve CTR",
    target: "/guides/organic-search-checklist",
    metric: "4.8k impressions · 1.4% CTR",
    kind: "ctr",
    color: "green",
  },
  {
    id: "opp-query",
    title: "Improve a near-page-one query",
    detail: "Average position 11.4 with growing demand",
    target: "technical seo audit checklist",
    metric: "3.1k impressions · pos 11.4",
    kind: "query",
    color: "blue",
  },
  {
    id: "opp-change",
    title: "Investigate a recent click shift",
    detail: "Notable decline compared with prior period",
    target: "/blog/site-speed-metrics",
    metric: "-18% clicks · 28d comparison",
    kind: "change",
    color: "orange",
  },
];

export const previewQueries: PreviewQueryRow[] = [
  { query: "best running shoes for beginners", clicks: 284, impressions: 8240, ctr: "3.4%", position: "6.2", delta: "+1.1", tone: "positive" },
  { query: "how to improve site speed", clicks: 196, impressions: 5710, ctr: "3.4%", position: "8.7", delta: "+0.4", tone: "positive" },
  { query: "organic search checklist", clicks: 108, impressions: 3120, ctr: "3.5%", position: "11.4", delta: "-0.8", tone: "negative" },
  { query: "search console ctr benchmark", clicks: 72, impressions: 2290, ctr: "3.1%", position: "9.8", delta: "+1.9", tone: "positive" },
];

export const featureQueries = [
  { query: "best running shoes for beginners", impressions: "8.2k", clicks: "284", bar: 92, color: "green" as const },
  { query: "how to improve site speed", impressions: "5.7k", clicks: "196", bar: 68, color: "blue" as const },
  { query: "organic search checklist", impressions: "3.1k", clicks: "108", bar: 41, color: "orange" as const },
  { query: "search console ctr benchmark", impressions: "2.3k", clicks: "72", bar: 29, color: "green" as const },
];

export const rawSpreadsheetRows = [
  ["/guides/organic-search-checklist", "142", "4,812", "1.41%", "9.8"],
  ["/blog/site-speed-metrics", "88", "3,290", "2.67%", "12.4"],
  ["/resources/technical-seo-audit", "64", "2,940", "2.18%", "11.1"],
  ["/blog/internal-linking-guide", "211", "4,110", "5.13%", "5.2"],
  ["/docs/sitemap-best-practices", "39", "1,820", "2.14%", "14.7"],
  ["/blog/ga4-organic-tracking", "19", "1,410", "1.35%", "16.3"],
];

export interface ScatterPoint {
  id: string;
  query: string;
  position: number;
  ctr: number;
  impressions: number;
  clicks: number;
  zone: "win" | "striking" | "monitor";
}

export const scatterPoints: ScatterPoint[] = [
  { id: "sp-1", query: "organic search checklist", position: 9.8, ctr: 1.4, impressions: 4810, clicks: 67, zone: "striking" },
  { id: "sp-2", query: "technical seo audit guide", position: 11.4, ctr: 1.8, impressions: 3920, clicks: 71, zone: "striking" },
  { id: "sp-3", query: "search console ctr tips", position: 8.6, ctr: 2.2, impressions: 3150, clicks: 69, zone: "striking" },
  { id: "sp-4", query: "sitemap error fixes", position: 12.9, ctr: 1.5, impressions: 2680, clicks: 40, zone: "striking" },
  { id: "sp-5", query: "how to improve site speed", position: 6.2, ctr: 4.9, impressions: 5710, clicks: 280, zone: "win" },
  { id: "sp-6", query: "internal linking strategy", position: 4.4, ctr: 6.8, impressions: 4230, clicks: 288, zone: "win" },
  { id: "sp-7", query: "best analytics workflow", position: 3.1, ctr: 7.9, impressions: 2940, clicks: 232, zone: "win" },
  { id: "sp-8", query: "canonical tag mismatch", position: 14.5, ctr: 2.6, impressions: 1840, clicks: 48, zone: "monitor" },
  { id: "sp-9", query: "ga4 organic attribution", position: 16.2, ctr: 1.9, impressions: 2150, clicks: 41, zone: "monitor" },
  { id: "sp-10", query: "content decay template", position: 10.6, ctr: 2.4, impressions: 2490, clicks: 60, zone: "striking" },
  { id: "sp-11", query: "robots txt check guide", position: 5.7, ctr: 5.5, impressions: 1960, clicks: 108, zone: "win" },
  { id: "sp-12", query: "keyword overlap detection", position: 17.8, ctr: 1.2, impressions: 1420, clicks: 17, zone: "monitor" },
];

export const comparisonSeries = {
  labels: ["Day 1", "Day 5", "Day 10", "Day 15", "Day 20", "Day 25", "Day 28"],
  previous: [420, 448, 462, 438, 412, 385, 362],
  current: [418, 402, 368, 336, 310, 292, 278],
};

export const theaterCannibalization = [
  {
    query: "technical seo audit checklist",
    signal: "Review first",
    pages: [
      { url: "/guides/technical-seo-audit", share: 56, impressions: "2,180", pos: "8.4" },
      { url: "/blog/seo-checklist-2026", share: 44, impressions: "1,710", pos: "11.2" },
    ],
    reason: "Two pages split impressions for the same query without a clear canonical lead.",
  },
  {
    query: "search console ctr benchmark",
    signal: "Monitor",
    pages: [
      { url: "/resources/ctr-benchmarks", share: 68, impressions: "1,560", pos: "9.1" },
      { url: "/blog/improve-organic-ctr", share: 32, impressions: "730", pos: "13.6" },
    ],
    reason: "Overlap is moderate; verify search intent matches each landing page.",
  },
];

export const theaterAudit = {
  submitted: 420,
  indexed: 368,
  pending: 34,
  excluded: 18,
  findings: [
    { severity: "high", title: "Canonical mismatch on high-impression page", target: "/blog/site-speed-metrics", note: "Google selected the trailing-slash URL over the declared canonical." },
    { severity: "medium", title: "Sitemap warning on nested index", target: "/sitemap-guides.xml", note: "12 URLs redirected during the last Googlebot fetch cycle." },
    { severity: "low", title: "Pending crawl queue", target: "/docs/search-intent-notes", note: "Discovered via sitemap; indexed status not yet finalized." },
  ],
};

export interface SignalExplorerItem {
  id: string;
  title: string;
  kicker: string;
  summary: string;
  evidenceExample: string;
  nextStep: string;
  metricLabel: string;
  metricValue: string;
  span: "wide" | "normal";
}

export const signalExplorerItems: SignalExplorerItem[] = [
  {
    id: "ctr-gap",
    title: "CTR Gap Detection",
    kicker: "Opportunity engine",
    summary: "Flags pages earning strong impressions whose click-through rate falls below your own property baseline.",
    evidenceExample: "4.8k impressions · 1.4% CTR vs 3.5% site average",
    nextStep: "Tighten title clarity and match the search snippet to the reader's question.",
    metricLabel: "Baseline comparison",
    metricValue: "Property CTR",
    span: "wide",
  },
  {
    id: "striking-distance",
    title: "Striking Distance",
    kicker: "Positions 4 – 20",
    summary: "Surfaces queries hovering just off the top spots where focused updates carry realistic upside.",
    evidenceExample: "3.1k impressions · Average position 11.4",
    nextStep: "Strengthen topical coverage and add clear internal links from related pages.",
    metricLabel: "Target zone",
    metricValue: "Pos 4 – 20",
    span: "normal",
  },
  {
    id: "cannibalization",
    title: "Keyword Cannibalization",
    kicker: "Query-to-page overlap",
    summary: "Reveals when multiple landing pages compete for the exact same Search Console query.",
    evidenceExample: "2 pages splitting 3.9k impressions (56% / 44%)",
    nextStep: "Clarify each page's intent, consolidate duplicates, or sharpen internal anchors.",
    metricLabel: "Minimum signal",
    metricValue: "2+ pages",
    span: "normal",
  },
  {
    id: "content-decay",
    title: "Content Decay Monitor",
    kicker: "Period over period",
    summary: "Compares equal-length windows to pinpoint pages losing impressions, clicks, or ranking stability.",
    evidenceExample: "-24% impressions · Position 6.8 → 10.1",
    nextStep: "Audit outdated sections, search demand shifts, and competing SERP formats.",
    metricLabel: "Comparison",
    metricValue: "Equal window",
    span: "normal",
  },
  {
    id: "query-decline",
    title: "Query Decline Tracker",
    kicker: "Search demand shift",
    summary: "Isolates individual search terms losing visibility before the drop spreads across whole pages.",
    evidenceExample: "Query clicks 94 → 58 across matching 28-day window",
    nextStep: "Check seasonality vs rank loss before committing to content rewrites.",
    metricLabel: "Window depth",
    metricValue: "Up to 16 mo",
    span: "normal",
  },
  {
    id: "search-intent",
    title: "Rule-Based Search Intent",
    kicker: "Heuristic grouping",
    summary: "Groups queries transparently into informational, commercial, navigational, and transactional intent.",
    evidenceExample: "148 informational queries · 62% of total impressions",
    nextStep: "Align page format (guide, comparison, product) with what searchers expect.",
    metricLabel: "Transparency",
    metricValue: "Inspectable rules",
    span: "wide",
  },
];

export const pricingMatrixRows = [
  { label: "Max reporting window", free: "16 months", developer: "16 months", pro: "16 months" },
  { label: "Query rows / report", free: "25", developer: "1,000", pro: "25,000" },
  { label: "Page rows / report", free: "100", developer: "1,000", pro: "25,000" },
  { label: "Query-to-page overlap rows", free: "—", developer: "5,000", pro: "25,000" },
  { label: "Report refreshes / month", free: "30", developer: "300", pro: "2,000" },
  { label: "URL Inspections / month", free: "—", developer: "25", pro: "500" },
  { label: "Technical SEO audits / month", free: "—", developer: "5 (10 URLs)", pro: "30 (20 URLs)" },
  { label: "SEO Opportunities", free: true, developer: true, pro: true },
  { label: "Cannibalization & decay monitors", free: false, developer: true, pro: true },
  { label: "CSV export", free: false, developer: true, pro: true },
  { label: "Bulk URL Inspection (up to 20)", free: false, developer: false, pro: true },
  { label: "Search intent & country/device", free: false, developer: false, pro: true },
];

export const faqItems = [
  {
    question: "Does OrgaRank require Search Console access just to sign in?",
    answer: "No. Account sign-in uses identity-only Google OpenID Connect (name, email, profile). Connecting Search Console and Google Analytics 4 is a separate, optional read-only consent step you trigger inside your workspace.",
  },
  {
    question: "Can OrgaRank modify my website, sitemaps, or Analytics setup?",
    answer: "Never. OrgaRank requests strictly read-only scopes (webmasters.readonly and analytics.readonly). It cannot edit pages, submit or delete sitemaps, request indexing, or change any Google Analytics settings.",
  },
  {
    question: "Are the numbers on the landing page real customer data?",
    answer: "No. Every preview chart, table, and opportunity shown on the public landing page uses clearly labeled illustrative sample data. Live metrics appear only after you authenticate and connect your own verified properties.",
  },
  {
    question: "How are my Google OAuth tokens protected?",
    answer: "Refresh and access tokens are encrypted server-side using AES-256-GCM before storage and are never returned to the browser. You can disconnect Google or delete your entire account at any time.",
  },
  {
    question: "How do the Free, Developer, and Pro entitlements work?",
    answer: "Every limit—date range, row count, report refreshes, URL inspections, and technical audits—is enforced server-side by the OrgaRank API. Paid plans are not activated client-side and require a verified subscription grant.",
  },
];

export type AlgorithmUpdate = {
  id: string;
  date: string;
  name: string;
  type: "core" | "spam" | "helpful";
  severity: "high" | "medium";
  note: string;
};

export type CorrelatedUpdate = AlgorithmUpdate & {
  avgClicksBefore: number;
  avgClicksAfter: number;
  pctChange: number;
  impact: "drop" | "gain" | "neutral";
};

export type DropDiagnosis = {
  status: "ok" | "insufficient_data";
  severity: "healthy" | "neutral" | "high" | "critical";
  headline: string;
  clickDeltaPct: number;
  impDeltaPct: number;
  ctrDeltaPct: number;
  posDelta: number;
  signals: string[];
  actions: string[];
  matchedAnnotations: Array<Record<string, unknown>>;
  matchedUpdates: CorrelatedUpdate[];
};

export type TitleMetaVariant = {
  angle: string;
  title: string;
  meta: string;
  titleLength: number;
  metaLength: number;
  fitScore: number;
  urgency: string;
};

export type ContentBrief = {
  primaryKeyword: string;
  targetUrl: string;
  intent: string;
  recommendedWordCount: number;
  h1: string;
  outline: Array<{ level: "H2" | "H3"; text: string }>;
  secondaryKeywords: string[];
  faqIdeas: string[];
  internalLinkTip: string;
};

export type KeywordCluster = {
  id: string;
  pillar: string;
  suggestedSlug: string;
  keywordCount: number;
  totalClicks: number;
  totalImpressions: number;
  avgPosition: number;
  cannibalRisk: "high" | "medium" | "low";
  keywords: Array<{ label: string; clicks: number; impressions: number; position: number }>;
};

export type SeoRoiResult = {
  currentMonthlyRevenue: number;
  incrementalLeads: number;
  incrementalMonthlyRevenue: number;
  annualRevenueLift: number;
  netMonthlyProfit: number;
  roiPct: number;
  breakEvenClicks: number;
  valuePerClick: number;
};

export const GOOGLE_ALGORITHM_UPDATES: AlgorithmUpdate[];
export function correlateUpdatesWithTrends(
  dailyPoints?: Array<Record<string, unknown>>,
  updates?: AlgorithmUpdate[],
): CorrelatedUpdate[];
export function diagnoseTrafficDrop(
  report?: Record<string, unknown> | null,
  annotations?: Array<Record<string, unknown>>,
): DropDiagnosis;
export function generateTitleMetaVariants(
  query: string,
  currentCtr?: number,
  position?: number,
  brandName?: string,
): TitleMetaVariant[];
export function generateContentBrief(
  query: string,
  relatedQueries?: string[],
  targetUrl?: string,
): ContentBrief;
export function clusterKeywords(queries?: Array<Record<string, unknown>>): KeywordCluster[];
export function calculateSeoRoi(input?: {
  currentClicks?: number;
  potentialClicks?: number;
  conversionRatePct?: number;
  avgOrderValue?: number;
  closeRatePct?: number;
  monthlyCost?: number;
}): SeoRoiResult;
export function generateSchemaJsonLd(
  type?: "Article" | "FAQPage" | "Product" | "LocalBusiness",
  data?: Record<string, unknown>,
): string;
export function validateSchemaJsonLd(rawJson: string): {
  valid: boolean;
  errors: string[];
  warnings: string[];
};
export function buildSafeCsv(headers?: unknown[], rows?: unknown[][]): string;

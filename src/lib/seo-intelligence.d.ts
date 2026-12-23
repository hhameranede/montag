export type SearchBreakdownRow = {
  name: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type BrandSegmentSummary = {
  totalQueries: number;
  brandedQueries: number;
  nonBrandedQueries: number;
  totalClicks: number;
  totalImpressions: number;
  brandedClicks: number;
  brandedImpressions: number;
  nonBrandedClicks: number;
  nonBrandedImpressions: number;
  brandedClickShare: number;
  nonBrandedClickShare: number;
  brandedImpressionShare: number;
  nonBrandedImpressionShare: number;
};

export type OpportunityImpactEstimate = {
  estimatedExtraClicks: number;
  targetCtr: number;
  currentClicks?: number;
  basis: string;
  isEstimate: boolean;
};

export type AnnotationImpactWindow = {
  startDate: string;
  endDate: string;
  clicks: number;
  impressions: number;
  ctr: number;
};

export type AnnotationImpactResult = {
  status: "ready" | "pending_after" | "insufficient_data" | "invalid_date";
  windowDays: number;
  before: AnnotationImpactWindow | null;
  after: AnnotationImpactWindow | null;
  delta: {
    clicks: number;
    clicksPercent: number | null;
    impressions: number;
    impressionsPercent: number | null;
    ctrPoints: number;
  } | null;
};

export function parseBrandTerms(input: string | string[]): string[];
export function isBrandedQuery(query: string, brandTerms?: string[]): boolean;
export function segmentQueriesByBrand<T extends SearchBreakdownRow>(
  queries: T[],
  brandTerms?: string[],
): {
  brandTerms: string[];
  branded: T[];
  nonBranded: T[];
  summary: BrandSegmentSummary;
};
export function estimateOpportunityImpact(
  opportunity: {
    type?: string;
    evidence?: { clicks?: number; impressions?: number; ctr?: number; position?: number; propertyCtr?: number };
  },
  propertyCtr?: number,
): OpportunityImpactEstimate;
export function evaluateAnnotationImpact(options?: {
  changeDate?: string;
  daily?: Array<{ date?: string; clicks?: number; impressions?: number }>;
  maxWindowDays?: number;
}): AnnotationImpactResult;

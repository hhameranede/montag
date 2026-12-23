export type PageAttributionSignal =
  | "high_traffic_low_conv"
  | "high_converting"
  | "low_engagement"
  | "matched"
  | "gsc_only";

export type PageAttributionRow = {
  url: string;
  path: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
  sessions: number | null;
  users: number | null;
  engagementRate: number | null;
  conversions: number | null;
  conversionRate: number | null;
  matched: boolean;
  signal: PageAttributionSignal;
};

export type PageAttributionResult = {
  rows: PageAttributionRow[];
  summary: {
    matchedPages: number;
    gscOnlyPages: number;
    totalSessions: number;
    totalConversions: number;
    averageConversionRate: number;
    highTrafficLowConvCount: number;
    highConvertingCount: number;
    lowEngagementCount: number;
  };
};

export function normalizeLandingPath(raw: string): string;
export function joinGscWithGa4LandingPages(options?: {
  gscPages?: Array<{ name?: string; clicks?: number; impressions?: number; ctr?: number; position?: number }>;
  ga4LandingPages?: Array<{ path?: string; name?: string; sessions?: number; users?: number; engagementRate?: number; conversions?: number }>;
}): PageAttributionResult;

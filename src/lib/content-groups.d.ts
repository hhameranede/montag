export type ContentGroupRow = {
  group: string;
  pageCount: number;
  clicks: number;
  impressions: number;
  ctr: number;
  averagePosition: number;
  sessions: number | null;
  conversions: number | null;
  conversionRate: number | null;
};

export type KeywordClusterRow = {
  topic: string;
  queryCount: number;
  clicks: number;
  impressions: number;
  ctr: number;
  averagePosition: number;
  examples: string[];
};

export type PeriodComparisonResult = {
  metric: string;
  currentTotal: number;
  previousTotal: number;
  delta: number;
  deltaPercent: number | null;
  aligned: Array<{ index: number; date: string; current: number; previous: number }>;
};

export function extractContentGroup(raw: string): string;
export function buildContentGroups(options?: {
  pages?: Array<{ name: string; clicks: number; impressions: number; ctr: number; position: number }>;
  pageAttribution?: { rows?: Array<{ url: string; matched?: boolean; sessions?: number | null; conversions?: number | null }> } | null;
}): ContentGroupRow[];
export function buildKeywordClusters(options?: {
  queries?: Array<{ name: string; clicks: number; impressions: number; ctr: number; position: number }>;
  maxClusters?: number;
}): KeywordClusterRow[];
export function buildPeriodComparison(options?: {
  current?: Array<Record<string, unknown> & { date?: string }>;
  previous?: Array<Record<string, unknown> & { date?: string }>;
  metric?: string;
}): PeriodComparisonResult;

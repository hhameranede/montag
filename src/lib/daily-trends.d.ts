export type DailyTrendMetric = "clicks" | "impressions" | "sessions";
export type DailyTrendPoint = { date: string; value: number };
export function buildDailyTrend(options?: {
  range?: { startDate?: string; endDate?: string };
  searchConsoleDaily?: Array<{ date?: string; clicks?: number; impressions?: number }>;
  analyticsDaily?: Array<{ date?: string; sessions?: number }>;
  metric?: DailyTrendMetric;
}): DailyTrendPoint[];

export type AlertRules = {
  clicksDropPercent: number;
  impressionsDropPercent: number;
  sessionsDropPercent: number;
  minBaselineClicks: number;
  minBaselineImpressions: number;
};

export type AnomalySeverity = "critical" | "warning" | "positive";

export type DailyAnomaly = {
  id: string;
  date: string;
  metric: "clicks" | "impressions" | "sessions";
  metricLabel: string;
  direction: "drop" | "spike";
  severity: AnomalySeverity;
  baseline: number;
  actual: number;
  deltaPercent: number;
  summary: string;
  nextStep: string;
};

export type AnomalyDetectionResult = {
  anomalies: DailyAnomaly[];
  summary: {
    criticalCount: number;
    warningCount: number;
    positiveCount: number;
    evaluatedDays: number;
  };
};

export type OrganicHealthFactor = {
  key: string;
  label: string;
  score: number;
  maxScore: number;
  detail: string;
};

export type OrganicHealthScore = {
  score: number;
  grade: "Strong" | "Healthy" | "Needs attention" | "At risk";
  factors: OrganicHealthFactor[];
};

export const DEFAULT_ALERT_RULES: AlertRules;
export function normalizeAlertRules(raw?: Partial<AlertRules> | Record<string, unknown> | null): AlertRules;
export function detectDailyAnomalies(options?: {
  searchConsoleDaily?: Array<{ date: string; clicks?: number; impressions?: number }>;
  analyticsDaily?: Array<{ date: string; sessions?: number }>;
  rules?: Partial<AlertRules> | null;
}): AnomalyDetectionResult;
export function computeOrganicHealthScore(options?: {
  searchConsole?: { clicks?: number; impressions?: number; ctr?: number; averagePosition?: number };
  analytics?: { sessions?: number; users?: number; engagementRate?: number; conversions?: number };
  opportunities?: Array<{ priority?: string }>;
  pageAttribution?: { summary?: { matchedPages?: number; totalConversions?: number } } | null;
  contentDecayCount?: number;
  queryDecayCount?: number;
  cannibalizationCount?: number;
  anomalySummary?: { criticalCount?: number; warningCount?: number } | null;
  nonBrandedClickShare?: number | null;
}): OrganicHealthScore;

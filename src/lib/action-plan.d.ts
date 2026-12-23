export type WatchlistKind = "query" | "page";

export type WatchlistTarget = {
  id: string;
  kind: WatchlistKind;
  target: string;
  targetPosition: number | null;
  note: string;
  createdAt: string;
  updatedAt: string;
};

export type WatchlistEvaluation = {
  matched: boolean;
  status: "goal_met" | "close" | "needs_push" | "missing" | "no_report" | "tracking";
  clicks: number | null;
  impressions: number | null;
  ctr: number | null;
  position: number | null;
  positionGap: number | null;
};

export type ActionPlanItem = {
  id: string;
  source: "anomaly" | "decay" | "attribution" | "cannibalization" | "opportunity";
  sourceLabel: string;
  priority: "high" | "medium";
  score: number;
  title: string;
  target: string;
  watchKind: WatchlistKind;
  watchable: boolean;
  category: "title_meta" | "content_update" | "internal_links" | "technical_fix" | "other";
  reason: string;
  nextStep: string;
  estimatedExtraClicks: number;
};

export function evaluateWatchlistTarget(
  entry: { kind: WatchlistKind; target: string; targetPosition?: number | null },
  data?: {
    queries?: Array<{ name: string; clicks: number; impressions: number; ctr: number; position: number }>;
    pages?: Array<{ name: string; clicks: number; impressions: number; ctr: number; position: number }>;
  },
): WatchlistEvaluation;

export function buildPrioritizedActionPlan(options?: {
  opportunities?: Array<{
    id?: string;
    type?: string;
    priority?: "high" | "medium";
    target?: string;
    evidence?: { clicks: number; impressions: number; ctr: number; position: number; propertyCtr?: number };
    reason?: string;
    nextStep?: string;
  }>;
  pageAttribution?: { rows?: Array<{ path?: string; url?: string; sessions?: number | null; conversions?: number | null; signal?: string }> } | null;
  contentDecay?: Array<{ id?: string; url?: string; signal?: string; previous?: { clicks: number; impressions: number }; current?: { clicks: number; impressions: number }; reason?: string; recommendation?: string }>;
  cannibalization?: Array<{ id?: string; query?: string; signal?: string; pageCount?: number; reason?: string; recommendation?: string }>;
  anomalies?: Array<{ id?: string; date?: string; metricLabel?: string; direction?: string; severity?: string; summary?: string; nextStep?: string }>;
  propertyCtr?: number;
}): ActionPlanItem[];

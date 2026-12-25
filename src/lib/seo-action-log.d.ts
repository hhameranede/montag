export type SeoActionMetrics = {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
};

export type SeoActionTargetKind = "query" | "page";

export function normalizeSeoTarget(kind: SeoActionTargetKind, value: string): string;
export function findSeoTargetMetrics(args: {
  kind: SeoActionTargetKind;
  target: string;
  queries?: Array<{ name: string; clicks: number; impressions: number; ctr: number; position: number }>;
  pages?: Array<{ name: string; clicks: number; impressions: number; ctr: number; position: number }>;
}): SeoActionMetrics | null;
export function validateSeoActionBaseline(args: {
  changeDate: string;
  range: { startDate: string; endDate: string };
}): { valid: boolean; reason?: string };
export function validateSeoActionAfterWindow(args: {
  changeDate: string;
  range: { startDate: string; endDate: string };
  baselineRange: { startDate: string; endDate: string };
  sourceProperty: string;
  currentProperty: string;
  now?: Date;
}): { eligible: boolean; reason?: string; days?: number };
export function calculateSeoActionDelta(baseline: SeoActionMetrics, after: SeoActionMetrics): {
  clicks: number;
  clicksPercent: number | null;
  impressions: number;
  impressionsPercent: number | null;
  ctrPoints: number;
  position: number;
} | null;

export interface RankDelta {
  delta: number;
  direction: "up" | "down" | "flat";
  label: string;
}

export interface MatrixQueryRow {
  key?: string;
  query?: string;
  page?: string;
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
}

export interface QuickWinMatrixItem {
  label: string;
  clicks: number;
  impressions: number;
  position: number;
  ctr: number;
  potentialClicks: number;
  quadrant: "quick_win" | "defend" | "big_bet" | "backlog";
  effort: number;
  impact: number;
}

export interface QuickWinMatrixResult {
  items: QuickWinMatrixItem[];
  counts: {
    quick_win: number;
    defend: number;
    big_bet: number;
    backlog: number;
  };
}

export interface RootCauseEntry {
  label: string;
  clicks: number;
  impressions: number;
  prevClicks?: number;
  pages?: number;
  delta: number;
  pct?: number;
  position?: number;
  ctr?: number;
}

export interface RootCauseBreakdown {
  directories: RootCauseEntry[];
  countries: RootCauseEntry[];
  devices: RootCauseEntry[];
}

export interface SnippetAuditItem {
  query: string;
  impressions: number;
  clicks: number;
  position: number;
  ctr: number;
  benchmarkCtr: number;
  lostClicks: number;
  severity: "high" | "medium" | "low";
  suggestion: string;
}

export interface CannibalizationResolution {
  query: string;
  winnerUrl: string;
  winnerPosition: number;
  winnerClicks: number;
  competingCount: number;
  secondaryUrls: string[];
  recommendation: string;
}

export interface ParsedCsvRow {
  key: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface ParsedGscCsv {
  ok: boolean;
  error: string;
  kind: "queries" | "pages" | "countries" | "devices" | "dates";
  rows: ParsedCsvRow[];
  summary: {
    rowCount: number;
    totalClicks: number;
    totalImpressions: number;
    avgCtr: number;
    avgPosition: number;
  } | null;
}

export interface ExcelSheet {
  name: string;
  rows: Array<Array<string | number | null | undefined>>;
}

export interface CalendarHeatmapCell {
  date: string;
  clicks: number;
  impressions: number;
  position: number;
  level: 0 | 1 | 2 | 3 | 4;
}

export interface FunnelStage {
  id: string;
  label: string;
  value: number;
  rate: number;
}

export function computeRankDelta(currentPos?: number, previousPos?: number): RankDelta;
export function buildQuickWinMatrix(queries?: MatrixQueryRow[]): QuickWinMatrixResult;
export function buildRootCauseBreakdown(report: unknown): RootCauseBreakdown;
export function auditSnippetOpportunities(queries?: MatrixQueryRow[]): SnippetAuditItem[];
export function resolveCannibalization(items?: unknown[]): CannibalizationResolution[];
export function parseGscCsvImport(csvText: string): ParsedGscCsv;
export function buildExcelWorkbookXml(sheets?: ExcelSheet[], title?: string): string;
export function buildCalendarHeatmapSeries(dailyPoints?: unknown[]): CalendarHeatmapCell[];
export function buildFunnelMetrics(report: unknown): FunnelStage[];

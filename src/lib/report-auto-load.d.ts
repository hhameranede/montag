export type GooglePropertyLike = {
  external_id?: string;
  propertyId?: string;
} | null | undefined;

export function getGooglePropertyId(property: GooglePropertyLike): string;
export function getUnambiguousGooglePropertyId(properties: GooglePropertyLike[] | null | undefined): string;
export function isGooglePropertySelected(selectedId: string, properties: GooglePropertyLike[] | null | undefined): boolean;
export function createGoogleReportRequestKey(input: {
  userId?: string;
  site?: string;
  property?: string;
  startDate?: string;
  endDate?: string;
}): string;
export function shouldAutoGenerateGoogleReport(input: {
  authenticated: boolean;
  googleStatus: { connected?: boolean } | null | undefined;
  selectedSite: string;
  selectedAnalytics: string;
  searchConsoleProperties: GooglePropertyLike[] | null | undefined;
  analyticsProperties: GooglePropertyLike[] | null | undefined;
  remainingRefreshes: number | null | undefined;
  requestKey: string;
  lastAttemptedKey: string;
  loadedReportKey: string;
  loading: boolean;
}): boolean;

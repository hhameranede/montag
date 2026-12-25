export function getGooglePropertyId(property) {
  if (!property || typeof property !== "object") return "";
  const value = property.external_id || property.propertyId || "";
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Only choose a Google property automatically when there is exactly one.
 * Silently pairing the first GSC site with the first GA4 property can combine
 * unrelated websites and produce misleading reports.
 */
export function getUnambiguousGooglePropertyId(properties) {
  if (!Array.isArray(properties) || properties.length !== 1) return "";
  return getGooglePropertyId(properties[0]);
}

export function isGooglePropertySelected(selectedId, properties) {
  if (typeof selectedId !== "string" || !selectedId.trim() || !Array.isArray(properties)) return false;
  return properties.some((property) => getGooglePropertyId(property) === selectedId);
}

export function createGoogleReportRequestKey({ userId, site, property, startDate, endDate }) {
  return JSON.stringify([
    String(userId || ""),
    String(site || ""),
    String(property || ""),
    String(startDate || ""),
    String(endDate || ""),
  ]);
}

export function shouldAutoGenerateGoogleReport({
  authenticated,
  googleStatus,
  selectedSite,
  selectedAnalytics,
  searchConsoleProperties,
  analyticsProperties,
  remainingRefreshes,
  requestKey,
  lastAttemptedKey,
  loadedReportKey,
  loading,
}) {
  if (!authenticated || !googleStatus?.connected || loading) return false;
  if (!Number.isInteger(remainingRefreshes) || remainingRefreshes <= 0) return false;
  if (!isGooglePropertySelected(selectedSite, searchConsoleProperties)) return false;
  if (!isGooglePropertySelected(selectedAnalytics, analyticsProperties)) return false;
  if (!requestKey || requestKey === lastAttemptedKey || requestKey === loadedReportKey) return false;
  return true;
}

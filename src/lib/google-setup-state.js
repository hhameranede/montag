/**
 * Classify the connected Google data state before asking a user to generate a report.
 * A combined OrgaRank report needs one authorized Search Console site and one GA4 property.
 */
export function getGoogleSetupState(status) {
  if (!status?.connected) return "disconnected";

  const hasSearchConsole = Array.isArray(status.searchConsoleProperties)
    && status.searchConsoleProperties.length > 0;
  const hasAnalytics = Array.isArray(status.analyticsProperties)
    && status.analyticsProperties.length > 0;

  if (!hasSearchConsole && !hasAnalytics) return "missing_both";
  if (!hasSearchConsole) return "missing_search_console";
  if (!hasAnalytics) return "missing_analytics";
  return "ready";
}

const severityRank = { critical: 0, high: 1, medium: 2, info: 3 };

function safeCount(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0;
}

export function buildTechnicalSeoAudit({ siteUrl, sitemaps = [], inspections = [], generatedAt = new Date().toISOString() }) {
  const findings = [];
  const normalizedSitemaps = sitemaps.slice(0, 100).map((sitemap) => ({
    path: String(sitemap.path || "").slice(0, 2048),
    lastSubmitted: sitemap.lastSubmitted || null,
    lastDownloaded: sitemap.lastDownloaded || null,
    isPending: Boolean(sitemap.isPending),
    isSitemapsIndex: Boolean(sitemap.isSitemapsIndex),
    warnings: safeCount(sitemap.warnings),
    errors: safeCount(sitemap.errors),
    contents: (Array.isArray(sitemap.contents) ? sitemap.contents : []).slice(0, 20).map((item) => ({
      type: String(item.type || "").slice(0, 80),
      submitted: safeCount(item.submitted),
      indexed: safeCount(item.indexed),
    })),
  }));

  if (!normalizedSitemaps.length) {
    findings.push({
      id: "no_sitemap_submitted",
      severity: "high",
      title: "No sitemap is submitted in Search Console",
      evidence: "Google returned no sitemap entries for this property.",
      recommendation: "Check whether the site publishes a sitemap and submit its canonical sitemap URL in Search Console.",
    });
  }

  for (const sitemap of normalizedSitemaps) {
    if (sitemap.errors) findings.push({
      id: "sitemap_processing_errors",
      severity: "critical",
      title: "Sitemap processing errors",
      target: sitemap.path,
      evidence: `Google reports ${sitemap.errors} error(s).`,
      recommendation: "Open the sitemap report in Search Console, inspect the reported errors, and correct invalid or inaccessible sitemap entries.",
    });
    if (sitemap.warnings) findings.push({
      id: "sitemap_warnings",
      severity: "medium",
      title: "Sitemap warnings",
      target: sitemap.path,
      evidence: `Google reports ${sitemap.warnings} warning(s).`,
      recommendation: "Review the sitemap warnings and confirm that submitted URLs are canonical, indexable pages.",
    });
    if (sitemap.isPending) findings.push({
      id: "sitemap_pending",
      severity: "info",
      title: "Sitemap is awaiting processing",
      target: sitemap.path,
      evidence: "Search Console marks this sitemap as pending.",
      recommendation: "Check the sitemap again after Google has had time to process it.",
    });
  }

  const normalizedInspections = inspections.slice(0, 20).map((item) => {
    const status = item.result?.indexStatus || {};
    const verdict = String(status.verdict || "UNKNOWN").toUpperCase();
    const robots = String(status.robotsTxtState || "").toUpperCase();
    const indexing = String(status.indexingState || "").toUpperCase();
    const fetch = String(status.pageFetchState || "").toUpperCase();
    const googleCanonical = status.googleCanonical || null;
    const userCanonical = status.userCanonical || null;
    return {
      url: String(item.inspectionUrl || "").slice(0, 2048),
      success: Boolean(item.success),
      error: item.success ? null : String(item.error || "inspection_failed").slice(0, 120),
      verdict,
      coverageState: status.coverageState || null,
      robotsTxtState: robots || null,
      indexingState: indexing || null,
      pageFetchState: fetch || null,
      googleCanonical,
      userCanonical,
      lastCrawlTime: status.lastCrawlTime || null,
    };
  });

  for (const item of normalizedInspections) {
    if (!item.success) {
      findings.push({
        id: "url_inspection_failed",
        severity: "medium",
        title: "A sampled URL could not be inspected",
        target: item.url,
        evidence: item.error,
        recommendation: "Check the selected property's access and remaining URL Inspection quota, then retry the individual URL.",
      });
      continue;
    }
    if (item.robotsTxtState === "DISALLOWED" || item.indexingState?.includes("BLOCKED_BY_ROBOTS")) {
      findings.push({
        id: "robots_blocked_url",
        severity: "critical",
        title: "A sampled URL is blocked by robots.txt",
        target: item.url,
        evidence: `Robots state: ${item.robotsTxtState || item.indexingState}.`,
        recommendation: "Review robots.txt rules for this path. Only remove a block if the page is intended to be crawled.",
      });
    }
    if (item.indexingState?.includes("BLOCKED_BY_META_TAG") || item.indexingState?.includes("BLOCKED_BY_HTTP_HEADER")) {
      findings.push({
        id: "indexing_directive_block",
        severity: "high",
        title: "An indexing directive prevents indexing",
        target: item.url,
        evidence: item.indexingState,
        recommendation: "Review the page's meta robots or X-Robots-Tag directive and confirm it matches the intended indexing policy.",
      });
    }
    if (item.pageFetchState && item.pageFetchState !== "SUCCESSFUL") {
      findings.push({
        id: "google_fetch_problem",
        severity: "high",
        title: "Google reports a page fetch problem",
        target: item.url,
        evidence: item.pageFetchState,
        recommendation: "Check the page response, access controls, redirects and server availability for Googlebot.",
      });
    }
    if (item.verdict === "FAIL") findings.push({
      id: "url_not_indexed",
      severity: "high",
      title: "Google does not consider this sampled URL indexed",
      target: item.url,
      evidence: item.coverageState || item.indexingState || "Google returned a FAIL verdict.",
      recommendation: "Use the coverage and indexing details in Search Console to determine the cause before changing the page.",
    });
    if (item.googleCanonical && item.userCanonical && item.googleCanonical !== item.userCanonical) {
      findings.push({
        id: "canonical_mismatch",
        severity: "medium",
        title: "Google selected a different canonical URL",
        target: item.url,
        evidence: `Google: ${item.googleCanonical} · Declared: ${item.userCanonical}`,
        recommendation: "Review internal links, sitemap URLs, redirects and canonical declarations for consistency.",
      });
    }
  }

  findings.sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || a.title.localeCompare(b.title));
  const totals = normalizedSitemaps.reduce((sum, item) => ({
    errors: sum.errors + item.errors,
    warnings: sum.warnings + item.warnings,
    pending: sum.pending + Number(item.isPending),
    submitted: sum.submitted + item.contents.reduce((total, entry) => total + entry.submitted, 0),
    indexed: sum.indexed + item.contents.reduce((total, entry) => total + entry.indexed, 0),
  }), { errors: 0, warnings: 0, pending: 0, submitted: 0, indexed: 0 });

  return {
    siteUrl,
    generatedAt,
    source: "Google Search Console Sitemaps API and URL Inspection API",
    scopeNote: "This is a bounded audit of submitted sitemap status and the supplied sample of up to 20 URLs. It does not crawl the site, fetch arbitrary URLs, or guarantee that every page is indexed.",
    sitemapSummary: { count: normalizedSitemaps.length, ...totals },
    inspectedUrlCount: normalizedInspections.filter((item) => item.success).length,
    failedInspectionCount: normalizedInspections.filter((item) => !item.success).length,
    findings,
    sitemaps: normalizedSitemaps,
    inspections: normalizedInspections,
  };
}

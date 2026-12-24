/**
 * Phase 8 Enterprise SEO Analytics Engine
 * Pure, deterministic, zero external dependencies — safe for browser, Cloudflare Workers, and Node tests.
 */

function toNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function slugify(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 64) || "topic";
}

function normalizeTokens(text) {
  const STOP_WORDS = new Set([
    "the", "and", "for", "with", "how", "what", "why", "best", "top", "free",
    "to", "in", "of", "on", "a", "an", "is", "are", "vs", "or", "by", "from",
    "your", "my", "our", "you", "new", "guide", "tutorial", "tool", "tools",
  ]);
  return String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

/**
 * 1. Documented Google Search Algorithm Updates Timeline
 */
export const GOOGLE_ALGORITHM_UPDATES = [
  { id: "core-2025-03", date: "2025-03-13", name: "March 2025 Core Update", type: "core", severity: "high", note: "Broad ranking recalibration focused on surfacing creator depth and original insights." },
  { id: "core-2024-12", date: "2024-12-12", name: "December 2024 Core Update", type: "core", severity: "high", note: "Second major late-year core update reshaping commercial and informational SERPs." },
  { id: "spam-2024-12", date: "2024-12-19", name: "December 2024 Spam Update", type: "spam", severity: "medium", note: "Targeted scaled low-value content and link abuse across global indexes." },
  { id: "core-2024-11", date: "2024-11-11", name: "November 2024 Core Update", type: "core", severity: "high", note: "Quality evaluation rollout affecting thin affiliate and programmatic pages." },
  { id: "core-2024-08", date: "2024-08-15", name: "August 2024 Core Update", type: "core", severity: "high", note: "Addressed feedback from smaller independent publishers post-HCU." },
  { id: "spam-2024-06", date: "2024-06-20", name: "June 2024 Spam Update", type: "spam", severity: "medium", note: "Global spam enforcement targeting site reputation abuse." },
  { id: "core-2024-03", date: "2024-03-05", name: "March 2024 Core + Spam Update", type: "core", severity: "high", note: "Folded Helpful Content into core ranking systems; cut low-quality content significantly." },
  { id: "core-2023-11", date: "2023-11-02", name: "November 2023 Core Update", type: "core", severity: "medium", note: "Core update emphasizing E-E-A-T and fresher search intent satisfaction." },
  { id: "hcu-2023-09", date: "2023-09-14", name: "September 2023 Helpful Content Update", type: "helpful", severity: "high", note: "Major classifier shift penalizing search-first content over people-first pages." },
];

export function correlateUpdatesWithTrends(dailyPoints = [], updates = GOOGLE_ALGORITHM_UPDATES) {
  if (!Array.isArray(dailyPoints) || dailyPoints.length < 4) return [];
  const results = [];
  for (const upd of updates) {
    const updTime = Date.parse(upd.date);
    if (!Number.isFinite(updTime)) continue;
    const before = dailyPoints.filter((p) => {
      const t = Date.parse(p.date);
      return Number.isFinite(t) && t >= updTime - 7 * 86_400_000 && t < updTime;
    });
    const after = dailyPoints.filter((p) => {
      const t = Date.parse(p.date);
      return Number.isFinite(t) && t >= updTime && t <= updTime + 10 * 86_400_000;
    });
    if (before.length === 0 || after.length === 0) continue;
    const avgBefore = before.reduce((acc, p) => acc + toNum(p.clicks), 0) / before.length;
    const avgAfter = after.reduce((acc, p) => acc + toNum(p.clicks), 0) / after.length;
    const pctChange = avgBefore > 0 ? ((avgAfter - avgBefore) / avgBefore) * 100 : 0;
    results.push({
      ...upd,
      avgClicksBefore: Number(avgBefore.toFixed(1)),
      avgClicksAfter: Number(avgAfter.toFixed(1)),
      pctChange: Number(pctChange.toFixed(1)),
      impact: pctChange <= -10 ? "drop" : pctChange >= 10 ? "gain" : "neutral",
    });
  }
  return results;
}

/**
 * 2. Deterministic Traffic Drop Root-Cause Diagnostic Engine
 */
export function diagnoseTrafficDrop(report = null, annotations = []) {
  const sc = report?.searchConsole || {};
  const cur = sc.current || {};
  const prev = sc.previous || {};

  const clicksCur = toNum(cur.clicks);
  const clicksPrev = toNum(prev.clicks, clicksCur);
  const impCur = toNum(cur.impressions);
  const impPrev = toNum(prev.impressions, impCur);
  const ctrCur = impCur > 0 ? clicksCur / impCur : toNum(cur.ctr);
  const ctrPrev = impPrev > 0 ? clicksPrev / impPrev : toNum(prev.ctr, ctrCur);
  const posCur = toNum(cur.position);
  const posPrev = toNum(prev.position, posCur);

  const clickDeltaPct = clicksPrev > 0 ? ((clicksCur - clicksPrev) / clicksPrev) * 100 : 0;
  const impDeltaPct = impPrev > 0 ? ((impCur - impPrev) / impPrev) * 100 : 0;
  const ctrDeltaPct = ctrPrev > 0 ? ((ctrCur - ctrPrev) / ctrPrev) * 100 : 0;
  const posDelta = posCur - posPrev; // positive = worse rank

  const signals = [];
  const actions = [];
  let primaryCause = "Stable performance";
  let severity = "healthy";

  if (clicksPrev === 0 && clicksCur === 0) {
    return {
      status: "insufficient_data",
      severity: "neutral",
      headline: "Connect Search Console or import a CSV to run automated drop diagnostics.",
      clickDeltaPct: 0,
      impDeltaPct: 0,
      ctrDeltaPct: 0,
      posDelta: 0,
      signals: [],
      actions: ["Import a GSC CSV export in Strategy Lab or connect your Google account."],
      matchedAnnotations: [],
      matchedUpdates: [],
    };
  }

  if (clickDeltaPct <= -15 && Math.abs(impDeltaPct) < 8 && ctrDeltaPct <= -10) {
    primaryCause = "CTR / Snippet Erosion (impressions held steady while click rate fell)";
    severity = "high";
    signals.push(`CTR dropped ${ctrDeltaPct.toFixed(1)}% while impressions stayed near baseline (${impDeltaPct.toFixed(1)}%).`);
    actions.push("Refresh title tags and meta descriptions on top high-impression pages.");
    actions.push("Check whether SERP features (AI Overviews, ads, or featured snippets) pushed organic links lower.");
  } else if (clickDeltaPct <= -15 && posDelta >= 1.5) {
    primaryCause = "Ranking Position Decline";
    severity = "high";
    signals.push(`Average rank slipped by ${posDelta.toFixed(1)} positions (from #${posPrev.toFixed(1)} to #${posCur.toFixed(1)}).`);
    actions.push("Audit top declining URLs for content freshness, internal links, and canonical errors.");
    actions.push("Inspect competing pages to resolve any keyword cannibalization.");
  } else if (clickDeltaPct <= -15 && impDeltaPct <= -15) {
    primaryCause = "Visibility & Indexation Loss (impressions and clicks fell together)";
    severity = "critical";
    signals.push(`Impressions fell ${impDeltaPct.toFixed(1)}% alongside a ${clickDeltaPct.toFixed(1)}% click decline.`);
    actions.push("Run the Sitemap Mini-Crawler and Indexation Watchdog to check for accidental noindex or 4xx errors.");
    actions.push("Compare drop dates against the Google Algorithm Update Radar.");
  } else if (clickDeltaPct >= 10) {
    primaryCause = "Positive Organic Growth";
    severity = "healthy";
    signals.push(`Organic clicks grew +${clickDeltaPct.toFixed(1)}% compared to the prior period.`);
    actions.push("Double down on top winning clusters with stronger internal links and FAQ schema.");
  } else {
    signals.push(`Traffic remained within a normal band (${clickDeltaPct >= 0 ? "+" : ""}${clickDeltaPct.toFixed(1)}% clicks).`);
    actions.push("Target striking-distance keywords (positions 4–15) to unlock quick-win growth.");
  }

  const recentAnns = Array.isArray(annotations) ? annotations.slice(0, 5) : [];
  const daily = Array.isArray(sc.daily) ? sc.daily : [];
  const matchedUpdates = correlateUpdatesWithTrends(daily).filter((u) => u.impact === "drop");

  if (matchedUpdates.length > 0) {
    signals.push(`Overlap detected with ${matchedUpdates[0].name} (${matchedUpdates[0].date}).`);
  }

  return {
    status: "ok",
    severity,
    headline: primaryCause,
    clickDeltaPct: Number(clickDeltaPct.toFixed(1)),
    impDeltaPct: Number(impDeltaPct.toFixed(1)),
    ctrDeltaPct: Number(ctrDeltaPct.toFixed(1)),
    posDelta: Number(posDelta.toFixed(1)),
    signals,
    actions,
    matchedAnnotations: recentAnns,
    matchedUpdates,
  };
}

/**
 * 3. High-CTR Title & Meta Variants Generator (Rule-based, zero hallucination)
 */
export function generateTitleMetaVariants(query, currentCtr = 0.02, position = 7, brandName = "") {
  const clean = String(query || "").trim();
  if (!clean) return [];
  const titled = clean.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  const year = new Date().getFullYear();
  const brandSuffix = brandName ? ` | ${String(brandName).trim().slice(0, 24)}` : "";

  const formulas = [
    {
      angle: "Exact-Match + Proof",
      title: `${titled}: Complete Guide & Proven Checklist (${year})${brandSuffix}`,
      meta: `Master ${clean} with step-by-step benchmarks, real examples, and a quick checklist to improve results faster.`,
    },
    {
      angle: "Comparison / Choice",
      title: `Best ${titled} Options Compared (${year} Benchmarks)${brandSuffix}`,
      meta: `Compare top approaches to ${clean} side by side—features, pricing clarity, and which option wins for your goals.`,
    },
    {
      angle: "Action / Speed",
      title: `How to Improve ${titled} in 15 Minutes (Free Tips)${brandSuffix}`,
      meta: `Practical fixes for ${clean} that remove guesswork and lift performance without complex setup.`,
    },
    {
      angle: "Question / Snippet Hook",
      title: `What Is ${titled}? Key Strategies That Work in ${year}${brandSuffix}`,
      meta: `Clear answer on ${clean}, why it matters right now, and the exact steps teams use to outrank competitors.`,
    },
    {
      angle: "Executive Summary",
      title: `${titled} — 7 Data-Backed Takeaways You Can Use Today${brandSuffix}`,
      meta: `Skip the fluff: see the 7 highest-impact ${clean} actions ranked by effort and expected click lift.`,
    },
  ];

  const urgency = toNum(currentCtr) < 0.03 && toNum(position) <= 10 ? "High CTR lift potential" : "Optimization test candidate";

  return formulas.map((item) => {
    const titleLen = item.title.length;
    const metaLen = item.meta.length;
    const fitScore =
      (titleLen >= 42 && titleLen <= 65 ? 50 : titleLen <= 75 ? 36 : 24) +
      (metaLen >= 110 && metaLen <= 160 ? 50 : metaLen <= 175 ? 36 : 24);
    return {
      ...item,
      titleLength: titleLen,
      metaLength: metaLen,
      fitScore,
      urgency,
    };
  });
}

/**
 * 4. Structured Content Brief Builder
 */
export function generateContentBrief(query, relatedQueries = [], targetUrl = "") {
  const clean = String(query || "").trim();
  const titled = clean.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  const lower = clean.toLowerCase();
  const intent = /(buy|price|pricing|cost|cheap|deal|plan)/.test(lower)
    ? "Commercial / Transactional"
    : /(vs|compare|best|top|review|alternative)/.test(lower)
      ? "Commercial Investigation"
      : /(how|what|why|guide|tutorial|checklist|meaning)/.test(lower)
        ? "Informational"
        : "Mixed / Navigational";

  const wordCount =
    intent === "Informational" ? 1600 : intent === "Commercial Investigation" ? 1900 : 1200;

  const secondary = (Array.isArray(relatedQueries) ? relatedQueries : [])
    .map((q) => String(q || "").trim())
    .filter((q) => q && q.toLowerCase() !== lower)
    .slice(0, 8);

  return {
    primaryKeyword: clean,
    targetUrl: targetUrl || `/${slugify(clean)}`,
    intent,
    recommendedWordCount: wordCount,
    h1: intent === "Commercial Investigation" ? `Best ${titled}: Honest Comparison & Benchmarks` : `${titled}: Practical Guide & Action Steps`,
    outline: [
      { level: "H2", text: `Quick answer: why ${clean} matters right now` },
      { level: "H2", text: `Core framework & checklist for ${clean}` },
      { level: "H3", text: "Step 1: Audit your current baseline" },
      { level: "H3", text: "Step 2: Apply high-impact optimizations" },
      { level: "H3", text: "Step 3: Measure clicks, CTR, and conversions" },
      { level: "H2", text: `Common mistakes to avoid with ${clean}` },
      { level: "H2", text: `Frequently asked questions about ${clean}` },
    ],
    secondaryKeywords: secondary,
    faqIdeas: [
      `How long does it take to see results from ${clean}?`,
      `What are the most common mistakes with ${clean}?`,
      `How do you measure success for ${clean}?`,
    ],
    internalLinkTip: `Link from 2–3 high-authority hub pages using natural anchors related to "${clean}" and add FAQPage JSON-LD schema.`,
  };
}

/**
 * 5. Topic & Keyword Clustering (Token Overlap / Jaccard similarity)
 */
export function clusterKeywords(queries = []) {
  if (!Array.isArray(queries) || queries.length === 0) return [];
  const normalized = queries
    .slice(0, 150)
    .map((q) => {
      const label = String(q.key || q.query || "").trim();
      const tokens = new Set(normalizeTokens(label));
      return {
        label,
        tokens,
        clicks: toNum(q.clicks),
        impressions: toNum(q.impressions),
        position: toNum(q.position, 20),
      };
    })
    .filter((item) => item.label.length > 0)
    .sort((a, b) => b.impressions - a.impressions || b.clicks - a.clicks);

  const clusters = [];
  for (const item of normalized) {
    let bestCluster = null;
    let bestScore = 0;

    for (const cluster of clusters) {
      let overlap = 0;
      for (const tok of item.tokens) {
        if (cluster.tokenBag.has(tok)) overlap += 1;
      }
      const union = new Set([...item.tokens, ...cluster.seedTokens]).size || 1;
      const jaccard = overlap / union;
      if (overlap >= 1 && jaccard >= 0.34 && jaccard > bestScore) {
        bestScore = jaccard;
        bestCluster = cluster;
      }
    }

    if (bestCluster) {
      bestCluster.items.push(item);
      bestCluster.totalClicks += item.clicks;
      bestCluster.totalImpressions += item.impressions;
      bestCluster.weightedPos += item.position * Math.max(1, item.impressions);
      for (const tok of item.tokens) bestCluster.tokenBag.add(tok);
    } else {
      clusters.push({
        id: `clu_${clusters.length + 1}`,
        pillar: item.label,
        seedTokens: new Set(item.tokens),
        tokenBag: new Set(item.tokens),
        items: [item],
        totalClicks: item.clicks,
        totalImpressions: item.impressions,
        weightedPos: item.position * Math.max(1, item.impressions),
      });
    }
  }

  return clusters
    .map((c) => {
      const avgPosition = c.weightedPos / Math.max(1, c.totalImpressions);
      return {
        id: c.id,
        pillar: c.pillar,
        suggestedSlug: `/${slugify(c.pillar)}`,
        keywordCount: c.items.length,
        totalClicks: Math.round(c.totalClicks),
        totalImpressions: Math.round(c.totalImpressions),
        avgPosition: Number(avgPosition.toFixed(1)),
        cannibalRisk: c.items.length >= 4 && avgPosition > 6 ? "high" : c.items.length >= 2 ? "medium" : "low",
        keywords: c.items.map((x) => ({ label: x.label, clicks: x.clicks, impressions: x.impressions, position: x.position })),
      };
    })
    .sort((a, b) => b.totalImpressions - a.totalImpressions)
    .slice(0, 20);
}

/**
 * 6. SEO ROI Calculator
 */
export function calculateSeoRoi(input = {}) {
  const currentClicks = Math.max(0, toNum(input.currentClicks));
  const potentialClicks = Math.max(0, toNum(input.potentialClicks));
  const conversionRatePct = clamp(toNum(input.conversionRatePct, 2.5), 0, 100);
  const avgOrderValue = Math.max(0, toNum(input.avgOrderValue, 120));
  const closeRatePct = clamp(toNum(input.closeRatePct, 100), 0, 100);
  const monthlyCost = Math.max(0, toNum(input.monthlyCost, 0));

  const incrementalLeads = potentialClicks * (conversionRatePct / 100) * (closeRatePct / 100);
  const incrementalMonthlyRevenue = incrementalLeads * avgOrderValue;
  const currentMonthlyRevenue = currentClicks * (conversionRatePct / 100) * (closeRatePct / 100) * avgOrderValue;
  const netMonthlyProfit = incrementalMonthlyRevenue - monthlyCost;
  const annualRevenueLift = incrementalMonthlyRevenue * 12;
  const roiPct = monthlyCost > 0 ? ((incrementalMonthlyRevenue - monthlyCost) / monthlyCost) * 100 : 0;
  const valuePerClick = (conversionRatePct / 100) * (closeRatePct / 100) * avgOrderValue;
  const breakEvenClicks = valuePerClick > 0 && monthlyCost > 0 ? Math.ceil(monthlyCost / valuePerClick) : 0;

  return {
    currentMonthlyRevenue: Math.round(currentMonthlyRevenue),
    incrementalLeads: Number(incrementalLeads.toFixed(1)),
    incrementalMonthlyRevenue: Math.round(incrementalMonthlyRevenue),
    annualRevenueLift: Math.round(annualRevenueLift),
    netMonthlyProfit: Math.round(netMonthlyProfit),
    roiPct: Math.round(roiPct),
    breakEvenClicks,
    valuePerClick: Number(valuePerClick.toFixed(2)),
  };
}

/**
 * 7. JSON-LD Schema Studio Generator & Validator
 */
export function generateSchemaJsonLd(type = "Article", data = {}) {
  const safeStr = (v, fallback = "") => String(v || fallback).trim().slice(0, 400);
  const safeUrl = (v) => {
    const s = String(v || "").trim();
    if (!s) return "";
    try {
      const p = new URL(s);
      return p.protocol === "https:" || p.protocol === "http:" ? p.toString() : "";
    } catch {
      return "";
    }
  };

  let obj;
  if (type === "FAQPage") {
    const pairs = Array.isArray(data.faqs) && data.faqs.length
      ? data.faqs
      : [
          { q: safeStr(data.question, "How does OrgaRank work?"), a: safeStr(data.answer, "OrgaRank connects your Search Console and Analytics into actionable SEO insights.") },
        ];
    obj = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: pairs.slice(0, 10).map((f) => ({
        "@type": "Question",
        name: safeStr(f.q),
        acceptedAnswer: { "@type": "Answer", text: safeStr(f.a) },
      })),
    };
  } else if (type === "Product") {
    obj = {
      "@context": "https://schema.org",
      "@type": "Product",
      name: safeStr(data.name, "Product Name"),
      description: safeStr(data.description, "Clear summary of benefits and specs."),
      ...(safeUrl(data.url) ? { url: safeUrl(data.url) } : {}),
      offers: {
        "@type": "Offer",
        priceCurrency: safeStr(data.currency, "USD").toUpperCase().slice(0, 3),
        price: Number(toNum(data.price, 29).toFixed(2)),
        availability: "https://schema.org/InStock",
      },
    };
  } else if (type === "LocalBusiness") {
    obj = {
      "@context": "https://schema.org",
      "@type": "LocalBusiness",
      name: safeStr(data.name, "Your Business"),
      description: safeStr(data.description, "Local services description."),
      ...(safeUrl(data.url) ? { url: safeUrl(data.url) } : {}),
      telephone: safeStr(data.phone, "+1-555-0100"),
      address: {
        "@type": "PostalAddress",
        streetAddress: safeStr(data.street, "123 Main Street"),
        addressLocality: safeStr(data.city, "San Francisco"),
        addressCountry: safeStr(data.country, "US"),
      },
    };
  } else {
    obj = {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: safeStr(data.name || data.headline, "Article Headline"),
      description: safeStr(data.description, "Concise article summary."),
      ...(safeUrl(data.url) ? { mainEntityOfPage: safeUrl(data.url) } : {}),
      author: { "@type": "Person", name: safeStr(data.author, "Editorial Team") },
      datePublished: safeStr(data.datePublished, new Date().toISOString().slice(0, 10)),
    };
  }

  return JSON.stringify(obj, null, 2);
}

export function validateSchemaJsonLd(rawJson) {
  const warnings = [];
  const errors = [];
  let parsed;
  try {
    parsed = JSON.parse(String(rawJson || ""));
  } catch (err) {
    return { valid: false, errors: [`Invalid JSON syntax: ${err.message}`], warnings: [] };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { valid: false, errors: ["Schema root must be a JSON object."], warnings: [] };
  }
  if (!String(parsed["@context"] || "").includes("schema.org")) {
    errors.push('Missing "@context": "https://schema.org".');
  }
  if (!parsed["@type"]) {
    errors.push('Missing "@type" property.');
  }
  if (parsed["@type"] === "Article" && !parsed.headline) {
    warnings.push("Article schema should include a headline.");
  }
  if (parsed["@type"] === "Product" && !parsed.offers) {
    warnings.push("Product schema should include an offers object for rich price snippets.");
  }
  if (parsed["@type"] === "FAQPage" && (!Array.isArray(parsed.mainEntity) || parsed.mainEntity.length === 0)) {
    errors.push("FAQPage requires a non-empty mainEntity array.");
  }
  return { valid: errors.length === 0, errors, warnings };
}

/**
 * 8. Safe RFC-4180 CSV Builder (formula-injection hardened for Google Sheets)
 */
export function buildSafeCsv(headers = [], rows = []) {
  const esc = (cell) => {
    let s = String(cell ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [
    headers.map(esc).join(","),
    ...rows.map((r) => (Array.isArray(r) ? r.map(esc).join(",") : "")),
  ];
  return lines.join("\n");
}

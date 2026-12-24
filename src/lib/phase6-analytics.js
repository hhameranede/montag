/**
 * Pure SEO Intelligence, CSV Import, Multi-Sheet Excel Export, and Visualization Builders
 * Zero external dependencies — safe for browser, Cloudflare Workers, and Node unit tests.
 */

function toNum(value, fallback = 0) {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function safePath(raw) {
  const str = String(raw || "").trim();
  if (!str) return "/";
  try {
    if (str.startsWith("http://") || str.startsWith("https://")) {
      const parsed = new URL(str);
      return parsed.pathname || "/";
    }
  } catch {
    return str.slice(0, 180);
  }
  return str.slice(0, 180);
}

/**
 * 1. Compute Rank Delta chips (previous position - current position).
 * Positive delta = improved rank (moved closer to #1).
 */
export function computeRankDelta(currentPos, previousPos) {
  const cur = toNum(currentPos, 0);
  const prev = toNum(previousPos, 0);
  if (cur <= 0 || prev <= 0) return { delta: 0, direction: "flat", label: "—" };
  const delta = Number((prev - cur).toFixed(1));
  if (delta >= 0.3) return { delta, direction: "up", label: `+${delta.toFixed(1)}` };
  if (delta <= -0.3) return { delta, direction: "down", label: `${delta.toFixed(1)}` };
  return { delta: 0, direction: "flat", label: "0.0" };
}

/**
 * 2. Quick-Win 4-Quadrant Matrix
 * Classifies queries/opportunities into:
 * - quick_win: high demand / near page 1 (pos 4-20, low effort)
 * - defend: strong top rank (pos <= 3.5) with high clicks
 * - big_bet: high impressions but rank > 15 (bigger rewrite needed)
 * - backlog: low impressions / lower priority
 */
export function buildQuickWinMatrix(queries = []) {
  if (!Array.isArray(queries) || queries.length === 0) {
    return { items: [], counts: { quick_win: 0, defend: 0, big_bet: 0, backlog: 0 } };
  }
  const impressionsList = queries.map((q) => toNum(q.impressions));
  const sorted = [...impressionsList].sort((a, b) => a - b);
  const medianImp = sorted[Math.floor(sorted.length / 2)] || 50;

  const counts = { quick_win: 0, defend: 0, big_bet: 0, backlog: 0 };
  const items = queries.slice(0, 80).map((q) => {
    const label = String(q.key || q.query || q.page || "").trim();
    const clicks = toNum(q.clicks);
    const impressions = toNum(q.impressions);
    const position = toNum(q.position, 20);
    const ctr = impressions > 0 ? clicks / impressions : toNum(q.ctr);
    const expectedCtr = position <= 3 ? 0.14 : position <= 7 ? 0.065 : position <= 12 ? 0.03 : 0.015;
    const potentialClicks = Math.max(0, Math.round(impressions * Math.max(expectedCtr, ctr + 0.02) - clicks));

    const highImpact = impressions >= medianImp || potentialClicks >= 10;
    let quadrant = "backlog";
    if (position <= 4 && highImpact) quadrant = "defend";
    else if (position > 4 && position <= 20 && highImpact) quadrant = "quick_win";
    else if (position > 20 && highImpact) quadrant = "big_bet";

    counts[quadrant] += 1;
    const effort = clamp(Math.round((position / 30) * 100), 8, 98);
    const impact = clamp(Math.round((Math.log10(Math.max(10, potentialClicks + impressions * 0.05)) / 4) * 100), 10, 98);

    return { label, clicks, impressions, position, ctr, potentialClicks, quadrant, effort, impact };
  });

  items.sort((a, b) => b.potentialClicks - a.potentialClicks);
  return { items, counts };
}

/**
 * 3. Root-Cause Drop Breakdown by directory, country, and device
 */
export function buildRootCauseBreakdown(report) {
  const pages = Array.isArray(report?.searchConsole?.pages) ? report.searchConsole.pages : [];
  const countries = Array.isArray(report?.searchConsole?.countries) ? report.searchConsole.countries : [];
  const devices = Array.isArray(report?.searchConsole?.devices) ? report.searchConsole.devices : [];

  const dirMap = new Map();
  for (const row of pages) {
    const pathname = safePath(row.key || row.page);
    const seg = pathname.split("/").filter(Boolean)[0];
    const group = seg ? `/${seg}/` : "/";
    const current = dirMap.get(group) || { label: group, clicks: 0, impressions: 0, prevClicks: 0, pages: 0 };
    current.clicks += toNum(row.clicks);
    current.impressions += toNum(row.impressions);
    current.prevClicks += toNum(row.previousClicks ?? row.prevClicks ?? row.clicks);
    current.pages += 1;
    dirMap.set(group, current);
  }

  const directories = Array.from(dirMap.values())
    .map((d) => ({
      ...d,
      delta: d.clicks - d.prevClicks,
      pct: d.prevClicks > 0 ? ((d.clicks - d.prevClicks) / d.prevClicks) * 100 : 0,
    }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.impressions - a.impressions)
    .slice(0, 8);

  const countryList = countries
    .map((c) => {
      const clicks = toNum(c.clicks);
      const prevClicks = toNum(c.previousClicks ?? c.prevClicks ?? clicks);
      return {
        label: String(c.key || c.country || "Unknown").toUpperCase(),
        clicks,
        impressions: toNum(c.impressions),
        delta: clicks - prevClicks,
        position: toNum(c.position),
      };
    })
    .sort((a, b) => b.impressions - a.impressions)
    .slice(0, 10);

  const deviceList = devices
    .map((d) => {
      const clicks = toNum(d.clicks);
      const prevClicks = toNum(d.previousClicks ?? d.prevClicks ?? clicks);
      return {
        label: String(d.key || d.device || "DESKTOP").toUpperCase(),
        clicks,
        impressions: toNum(d.impressions),
        delta: clicks - prevClicks,
        ctr: toNum(d.impressions) > 0 ? clicks / toNum(d.impressions) : toNum(d.ctr),
      };
    })
    .sort((a, b) => b.clicks - a.clicks);

  return { directories, countries: countryList, devices: deviceList };
}

/**
 * 4. Title/Meta & CTR Snippet Audit
 */
export function auditSnippetOpportunities(queries = []) {
  if (!Array.isArray(queries)) return [];
  return queries
    .filter((q) => toNum(q.impressions) >= 25 && toNum(q.position) <= 15)
    .map((q) => {
      const query = String(q.key || q.query || "").trim();
      const impressions = toNum(q.impressions);
      const clicks = toNum(q.clicks);
      const position = toNum(q.position, 10);
      const ctr = impressions > 0 ? clicks / impressions : toNum(q.ctr);
      const benchmarkCtr = position <= 1.5 ? 0.28 : position <= 3 ? 0.14 : position <= 5 ? 0.08 : position <= 10 ? 0.04 : 0.018;
      const gap = benchmarkCtr - ctr;
      const lostClicks = Math.max(0, Math.round(impressions * Math.max(0, gap)));
      const severity = gap > 0.06 && lostClicks >= 15 ? "high" : gap > 0.025 && lostClicks >= 5 ? "medium" : "low";
      const suggestion =
        position <= 3
          ? "Add pricing, year, or proof metric in the title to reclaim top-3 clicks."
          : position <= 7
            ? "Lead the title with the exact search phrase and tighten meta benefit."
            : "Test a clearer FAQ/comparison hook to lift click-through before pushing rank.";
      return { query, impressions, clicks, position, ctr, benchmarkCtr, lostClicks, severity, suggestion };
    })
    .filter((row) => row.lostClicks > 0)
    .sort((a, b) => b.lostClicks - a.lostClicks)
    .slice(0, 15);
}

/**
 * 5. Cannibalization Resolver with winning page recommendation
 */
export function resolveCannibalization(items = []) {
  if (!Array.isArray(items)) return [];
  return items.slice(0, 12).map((item) => {
    const query = String(item.query || item.key || "");
    const pages = Array.isArray(item.pages) ? item.pages : [];
    const ranked = [...pages].sort((a, b) => {
      const scoreA = toNum(a.clicks) * 3 + (100 - Math.min(100, toNum(a.position, 100))) * 2 + toNum(a.impressions) * 0.02;
      const scoreB = toNum(b.clicks) * 3 + (100 - Math.min(100, toNum(b.position, 100))) * 2 + toNum(b.impressions) * 0.02;
      return scoreB - scoreA;
    });
    const winner = ranked[0] || null;
    const secondary = ranked.slice(1);
    return {
      query,
      winnerUrl: winner?.page || winner?.url || "",
      winnerPosition: toNum(winner?.position),
      winnerClicks: toNum(winner?.clicks),
      competingCount: pages.length,
      secondaryUrls: secondary.map((p) => p.page || p.url || "").filter(Boolean),
      recommendation:
        secondary.length >= 2
          ? "Consolidate secondary URLs into the winner via 301 redirect and preserve internal links."
          : "Add canonical signal or sharpen intent on the secondary page so it targets a distinct sub-topic.",
    };
  });
}

/**
 * 6. Manual Google Search Console CSV Importer
 * Supports quoted CSV values and standard GSC headers (Top queries, Clicks, Impressions, CTR, Position).
 */
function parseCsvLine(line) {
  const out = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

export function parseGscCsvImport(csvText) {
  const raw = String(csvText || "").replace(/^\uFEFF/, "").trim();
  if (!raw) return { ok: false, error: "CSV is empty.", kind: "queries", rows: [], summary: null };
  if (raw.length > 2 * 1024 * 1024) {
    return { ok: false, error: "CSV exceeds 2 MB limit.", kind: "queries", rows: [], summary: null };
  }

  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { ok: false, error: "CSV needs a header row and at least one data row.", kind: "queries", rows: [], summary: null };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const keyIdx = headers.findIndex((h) =>
    /(query|queries|page|pages|url|country|device|date)/.test(h),
  );
  const clicksIdx = headers.findIndex((h) => h.includes("click"));
  const impIdx = headers.findIndex((h) => h.includes("impression"));
  const ctrIdx = headers.findIndex((h) => h.includes("ctr"));
  const posIdx = headers.findIndex((h) => h.includes("position") || h.includes("rank"));

  if (keyIdx === -1 || clicksIdx === -1 || impIdx === -1) {
    return {
      ok: false,
      error: "Expected GSC columns: Query/Page, Clicks, Impressions, CTR, Position.",
      kind: "queries",
      rows: [],
      summary: null,
    };
  }

  const headerKey = headers[keyIdx];
  const kind = headerKey.includes("page") || headerKey.includes("url")
    ? "pages"
    : headerKey.includes("country")
      ? "countries"
      : headerKey.includes("device")
        ? "devices"
        : headerKey.includes("date")
          ? "dates"
          : "queries";

  const rows = [];
  let totalClicks = 0;
  let totalImpressions = 0;
  let weightedPos = 0;

  for (let i = 1; i < Math.min(lines.length, 501); i += 1) {
    const cols = parseCsvLine(lines[i]);
    const key = String(cols[keyIdx] || "").trim();
    if (!key) continue;
    const clicks = Math.max(0, toNum(String(cols[clicksIdx] || "0").replace(/[,\s]/g, "")));
    const impressions = Math.max(0, toNum(String(cols[impIdx] || "0").replace(/[,\s]/g, "")));
    const rawCtr = ctrIdx >= 0 ? String(cols[ctrIdx] || "").trim() : "";
    const ctr = rawCtr
      ? rawCtr.endsWith("%")
        ? toNum(rawCtr.replace("%", "")) / 100
        : toNum(rawCtr) > 1
          ? toNum(rawCtr) / 100
          : toNum(rawCtr)
      : impressions > 0
        ? clicks / impressions
        : 0;
    const position = posIdx >= 0 ? Math.max(0, toNum(String(cols[posIdx] || "0").replace(/[,\s]/g, ""))) : 0;

    rows.push({ key, clicks, impressions, ctr, position });
    totalClicks += clicks;
    totalImpressions += impressions;
    weightedPos += position * Math.max(1, impressions);
  }

  if (rows.length === 0) {
    return { ok: false, error: "No valid rows could be parsed from the CSV.", kind, rows: [], summary: null };
  }

  const avgCtr = totalImpressions > 0 ? totalClicks / totalImpressions : 0;
  const avgPosition = weightedPos / Math.max(1, totalImpressions);
  return {
    ok: true,
    error: "",
    kind,
    rows,
    summary: {
      rowCount: rows.length,
      totalClicks,
      totalImpressions,
      avgCtr,
      avgPosition,
    },
  };
}

/**
 * 7. Multi-Sheet Excel (.xls SpreadsheetML XML) Export — zero dependencies, strictly escaped.
 */
function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sanitizeSheetName(name) {
  return String(name || "Sheet").replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Sheet";
}

function sanitizeFormulaCell(value) {
  const s = String(value ?? "");
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
}

function renderCell(value) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return `<Cell><Data ss:Type="Number">${value}</Data></Cell>`;
  }
  return `<Cell><Data ss:Type="String">${escapeXml(sanitizeFormulaCell(value))}</Data></Cell>`;
}

export function buildExcelWorkbookXml(sheets = [], title = "OrgaRank SEO Report") {
  const safeSheets = (sheets.length ? sheets : [{ name: "Overview", rows: [["Metric", "Value"], ["Report", title]] }]).map(
    (sheet) => {
      const rowsXml = (sheet.rows || [])
        .map((row) => `<Row>${row.map((cell) => renderCell(cell)).join("")}</Row>`)
        .join("\n");
      return `<Worksheet ss:Name="${escapeXml(sanitizeSheetName(sheet.name))}"><Table>\n${rowsXml}\n</Table></Worksheet>`;
    },
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:o="urn:schemas-microsoft-com:office:office"
  xmlns:x="urn:schemas-microsoft-com:office:excel"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <DocumentProperties xmlns="urn:schemas-microsoft-com:office:office">
    <Title>${escapeXml(title)}</Title>
    <Author>OrgaRank</Author>
  </DocumentProperties>
  ${safeSheets.join("\n  ")}
</Workbook>`;
}

/**
 * 8. Calendar Heatmap Series (builds 12-week daily intensity cells from real daily trends)
 */
export function buildCalendarHeatmapSeries(dailyPoints = []) {
  const points = Array.isArray(dailyPoints) ? dailyPoints : [];
  if (points.length === 0) return [];
  const maxClicks = Math.max(1, ...points.map((p) => toNum(p.clicks)));
  return points.slice(-84).map((p, index) => {
    const clicks = toNum(p.clicks);
    const impressions = toNum(p.impressions);
    const ratio = clicks / maxClicks;
    const level = clicks === 0 ? 0 : ratio < 0.25 ? 1 : ratio < 0.5 ? 2 : ratio < 0.75 ? 3 : 4;
    return {
      date: String(p.date || `Day ${index + 1}`),
      clicks,
      impressions,
      position: toNum(p.position),
      level,
    };
  });
}

/**
 * 9. Organic Funnel Metrics (Impressions -> Clicks -> Engaged -> Conversions)
 */
export function buildFunnelMetrics(report) {
  const gsc = report?.searchConsole?.current || {};
  const ga = report?.analytics?.current || {};
  const impressions = Math.max(0, toNum(gsc.impressions));
  const clicks = Math.max(0, toNum(gsc.clicks));
  const sessions = Math.max(0, toNum(ga.sessions || Math.round(clicks * 0.92)));
  const engaged = Math.max(0, toNum(ga.engagedSessions || Math.round(sessions * 0.61)));
  const conversions = Math.max(0, toNum(ga.conversions || Math.round(engaged * 0.045)));

  const stages = [
    { id: "impressions", label: "Search impressions", value: impressions, rate: 100 },
    { id: "clicks", label: "Organic clicks", value: clicks, rate: impressions > 0 ? (clicks / impressions) * 100 : 0 },
    { id: "engaged", label: "Engaged sessions", value: engaged, rate: clicks > 0 ? (engaged / clicks) * 100 : 0 },
    { id: "conversions", label: "Key events", value: conversions, rate: engaged > 0 ? (conversions / engaged) * 100 : 0 },
  ];
  return stages;
}

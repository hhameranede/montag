import { useMemo, useRef, useState } from "react";
import {
  buildCalendarHeatmapSeries,
  buildFunnelMetrics,
  computeRankDelta,
  type QuickWinMatrixItem,
} from "../lib/phase6-analytics";
import {
  CloseIcon,
  DownloadIcon,
  FilterIcon,
  MonitorIcon,
  SmartphoneIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from "./Brand";

function fmtCompact(n: number) {
  if (!Number.isFinite(n)) return "0";
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return Math.round(n).toLocaleString("en-US");
}

/* 1. Inline Rank Delta Chip */
export function RankDeltaChip({ current, previous }: { current?: number; previous?: number }) {
  const { direction, label } = computeRankDelta(current, previous);
  if (direction === "flat") {
    return <span className="rank-delta-chip is-flat">{label}</span>;
  }
  return (
    <span className={`rank-delta-chip is-${direction}`}>
      {direction === "up" ? <TrendingUpIcon /> : <TrendingDownIcon />}
      <span>{label}</span>
    </span>
  );
}

/* 2. Hover Mini-Sparkline Popover */
export function SparklinePopover({
  values,
  label,
}: {
  values: number[];
  label: string;
}) {
  const pts = values.length > 1 ? values : [12, 14, 13, 17, 19, 18, 22];
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const range = Math.max(1, max - min);
  const coords = pts
    .map((v, i) => {
      const x = (i / (pts.length - 1)) * 78 + 3;
      const y = 24 - ((v - min) / range) * 18;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <span className="spark-popover-wrap">
      <span className="spark-popover-trigger">{label}</span>
      <span className="spark-popover-card" role="tooltip">
        <svg viewBox="0 0 84 28" width={84} height={28} aria-hidden="true">
          <polyline
            fill="none"
            stroke="var(--accent-lime, #b8e05a)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={coords}
          />
        </svg>
        <small>{fmtCompact(pts[pts.length - 1])} latest</small>
      </span>
    </span>
  );
}

/* 3. Calendar Heatmap SVG (GitHub-style 12-week daily click intensity) */
export function CalendarHeatmapSvg({ dailyPoints }: { dailyPoints: unknown[] }) {
  const [hovered, setHovered] = useState<{ date: string; clicks: number; impressions: number; x: number; y: number } | null>(null);
  const cells = useMemo(() => buildCalendarHeatmapSeries(dailyPoints), [dailyPoints]);

  if (cells.length === 0) {
    return (
      <div className="p6-empty-card">
        <p>Connect Search Console or import a CSV to unlock the daily momentum heatmap.</p>
      </div>
    );
  }

  const cols = Math.ceil(cells.length / 7);
  const cellSize = 14;
  const gap = 4;
  const width = Math.max(220, cols * (cellSize + gap) + 12);
  const height = 7 * (cellSize + gap) + 26;

  return (
    <div className="p6-chart-card">
      <div className="p6-chart-head">
        <div>
          <span className="plan-eyebrow">Momentum grid</span>
          <h4>Daily organic click heatmap</h4>
        </div>
        <div className="heatmap-legend" aria-hidden="true">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((lvl) => (
            <i key={lvl} className={`hm-cell hm-lvl-${lvl}`} />
          ))}
          <span>More</span>
        </div>
      </div>
      <div className="heatmap-svg-wrap">
        <svg viewBox={`0 0 ${width} ${height}`} className="heatmap-svg" role="img" aria-label="Daily organic clicks calendar heatmap">
          {cells.map((cell, idx) => {
            const col = Math.floor(idx / 7);
            const row = idx % 7;
            const x = 6 + col * (cellSize + gap);
            const y = 6 + row * (cellSize + gap);
            return (
              <rect
                key={`${cell.date}-${idx}`}
                x={x}
                y={y}
                width={cellSize}
                height={cellSize}
                rx={3.5}
                className={`hm-rect hm-lvl-${cell.level}`}
                onMouseEnter={() => setHovered({ date: cell.date, clicks: cell.clicks, impressions: cell.impressions, x, y })}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
          {hovered && (
            <g transform={`translate(${Math.min(Math.max(4, hovered.x - 42), width - 134)}, ${height - 20})`}>
              <rect width="130" height="19" rx="5" className="hm-tooltip-bg" />
              <text x="8" y="13" className="hm-tooltip-text">
                {hovered.date.slice(5)}: {fmtCompact(hovered.clicks)} clicks
              </text>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}

/* 4. Organic Funnel Flow SVG */
export function OrganicFunnelSvg({ report }: { report: unknown }) {
  const stages = useMemo(() => buildFunnelMetrics(report), [report]);
  const maxVal = Math.max(1, stages[0]?.value || 1);

  return (
    <div className="p6-chart-card">
      <div className="p6-chart-head">
        <div>
          <span className="plan-eyebrow">Acquisition flow</span>
          <h4>Organic conversion funnel</h4>
        </div>
      </div>
      <div className="funnel-list">
        {stages.map((stage, idx) => {
          const widthPct = Math.max(14, Math.round((Math.log10(Math.max(1, stage.value) + 1) / Math.log10(maxVal + 1)) * 100));
          return (
            <div key={stage.id} className="funnel-row">
              <div className="funnel-meta">
                <span className="funnel-step-num">0{idx + 1}</span>
                <strong>{stage.label}</strong>
                <span className="funnel-value">{fmtCompact(stage.value)}</span>
              </div>
              <div className="funnel-track">
                <div
                  className={`funnel-bar funnel-bar-${idx}`}
                  style={{ width: `${stage.value > 0 ? widthPct : 6}%` }}
                />
              </div>
              <small className="funnel-rate">
                {idx === 0 ? "100% baseline" : `${stage.rate.toFixed(1)}% from previous stage`}
              </small>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* 5. World Demand Visual SVG (dot-matrix world regions + country intensity bars) */
const REGION_DOTS = [
  // North America
  [22, 26], [28, 26], [34, 26], [20, 32], [26, 32], [32, 32], [38, 32], [24, 38], [30, 38], [36, 38], [28, 44], [34, 44], [32, 50],
  // South America
  [44, 58], [50, 58], [46, 64], [52, 64], [48, 70], [54, 70], [50, 76], [48, 82],
  // Europe
  [76, 26], [82, 26], [88, 26], [74, 32], [80, 32], [86, 32], [92, 32], [78, 38], [84, 38], [90, 38],
  // Africa & MENA
  [78, 48], [84, 48], [90, 48], [96, 48], [80, 54], [86, 54], [92, 54], [84, 60], [90, 60], [86, 66], [92, 66], [88, 72],
  // Asia
  [104, 26], [110, 26], [116, 26], [122, 26], [128, 26], [102, 32], [108, 32], [114, 32], [120, 32], [126, 32], [132, 32],
  [106, 38], [112, 38], [118, 38], [124, 38], [130, 38], [110, 44], [116, 44], [122, 44], [128, 44], [118, 50], [124, 50], [130, 50],
  // Oceania
  [128, 66], [134, 66], [140, 66], [130, 72], [136, 72], [142, 72], [148, 76],
];

const COUNTRY_COORDS: Record<string, [number, number]> = {
  USA: [30, 36], US: [30, 36],
  CAN: [28, 26], CA: [28, 26],
  GBR: [76, 30], GB: [76, 30], UK: [76, 30],
  FRA: [80, 34], FR: [80, 34],
  DEU: [84, 31], DE: [84, 31],
  ESP: [76, 38], ES: [76, 38],
  DZA: [80, 46], DZ: [80, 46],
  MAR: [76, 46], MA: [76, 46],
  SAU: [96, 48], SA: [96, 48],
  ARE: [100, 48], AE: [100, 48],
  IND: [114, 46], IN: [114, 46],
  AUS: [135, 70], AU: [135, 70],
  BRA: [50, 64], BR: [50, 64],
  JPN: [134, 36], JP: [134, 36],
};

export function WorldDemandChart({
  countries,
}: {
  countries: Array<{ label: string; clicks: number; impressions: number; position?: number }>;
}) {
  const maxImp = Math.max(1, ...countries.map((c) => c.impressions));

  return (
    <div className="p6-chart-card">
      <div className="p6-chart-head">
        <div>
          <span className="plan-eyebrow">Geographic reach</span>
          <h4>Global search demand</h4>
        </div>
        <span className="p6-mini-badge">{countries.length} markets</span>
      </div>
      <div className="world-demand-grid">
        <svg viewBox="0 0 165 92" className="world-dot-svg" role="img" aria-label="Global search demand map">
          {REGION_DOTS.map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r={1.8} className="world-base-dot" />
          ))}
          {countries.slice(0, 8).map((c) => {
            const coord = COUNTRY_COORDS[c.label.toUpperCase()];
            if (!coord) return null;
            const radius = 3.2 + (c.impressions / maxImp) * 5.2;
            return (
              <g key={c.label}>
                <circle cx={coord[0]} cy={coord[1]} r={radius + 2.8} className="world-pulse-ring" />
                <circle cx={coord[0]} cy={coord[1]} r={radius} className="world-active-dot" />
              </g>
            );
          })}
        </svg>
        <div className="world-bars">
          {countries.length === 0 ? (
            <p className="muted-copy">No country breakdown loaded yet.</p>
          ) : (
            countries.slice(0, 6).map((c) => (
              <div key={c.label} className="world-bar-row">
                <span className="world-bar-code">{c.label}</span>
                <div className="world-bar-track">
                  <div className="world-bar-fill" style={{ width: `${Math.max(8, Math.round((c.impressions / maxImp) * 100))}%` }} />
                </div>
                <span className="world-bar-val">{fmtCompact(c.clicks)}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/* 6. Quick-Win 4-Quadrant Matrix SVG */
export function QuickWinMatrixChart({ items }: { items: QuickWinMatrixItem[] }) {
  const [selected, setSelected] = useState<QuickWinMatrixItem | null>(null);

  return (
    <div className="p6-chart-card">
      <div className="p6-chart-head">
        <div>
          <span className="plan-eyebrow">Prioritization matrix</span>
          <h4>Quick-win impact vs effort</h4>
        </div>
        <span className="p6-mini-badge">{items.filter((i) => i.quadrant === "quick_win").length} quick wins</span>
      </div>
      <div className="matrix-svg-wrap">
        <svg viewBox="0 0 360 220" className="matrix-svg" role="img" aria-label="SEO quick-win quadrant matrix">
          <rect x="28" y="14" width="156" height="90" rx="8" className="mx-quad mx-quick" />
          <rect x="190" y="14" width="156" height="90" rx="8" className="mx-quad mx-big" />
          <rect x="28" y="110" width="156" height="90" rx="8" className="mx-quad mx-defend" />
          <rect x="190" y="110" width="156" height="90" rx="8" className="mx-quad mx-backlog" />
          <text x="38" y="30" className="mx-label">QUICK WINS</text>
          <text x="200" y="30" className="mx-label">BIG BETS</text>
          <text x="38" y="192" className="mx-label">DEFEND</text>
          <text x="200" y="192" className="mx-label">BACKLOG</text>
          {items.slice(0, 42).map((item, idx) => {
            const cx = 36 + (item.effort / 100) * 302;
            const cy = 192 - (item.impact / 100) * 168;
            const r = Math.max(4, Math.min(11, 4 + Math.log10(Math.max(10, item.potentialClicks + 10)) * 2));
            return (
              <circle
                key={`${item.label}-${idx}`}
                cx={cx}
                cy={cy}
                r={r}
                className={`mx-dot mx-dot-${item.quadrant}`}
                onClick={() => setSelected(item)}
              >
                <title>{`${item.label} — Pos #${item.position.toFixed(1)}, +${item.potentialClicks} est. clicks`}</title>
              </circle>
            );
          })}
          <text x="188" y="216" textAnchor="middle" className="mx-axis">Effort / ranking distance →</text>
        </svg>
      </div>
      {selected && (
        <div className="mx-detail-strip">
          <strong>{selected.label}</strong>
          <span>Pos #{selected.position.toFixed(1)} · {fmtCompact(selected.impressions)} imp · +{fmtCompact(selected.potentialClicks)} potential clicks</span>
          <button type="button" className="text-link-btn" onClick={() => setSelected(null)}>Clear</button>
        </div>
      )}
    </div>
  );
}

/* 7. Live SERP Snippet Preview Card */
export function LiveSerpPreview({
  initialUrl = "https://orgarank.tech/guides/organic-growth",
  initialTitle = "OrgaRank — Calm Organic SEO Intelligence for Growing Teams",
  initialDescription = "Connect Google Search Console and Analytics to spot quick wins, diagnose ranking drops, and share clear client-ready SEO reports.",
}: {
  initialUrl?: string;
  initialTitle?: string;
  initialDescription?: string;
}) {
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [url, setUrl] = useState(initialUrl);

  const titleScore = title.length >= 42 && title.length <= 60 ? "optimal" : title.length > 60 ? "long" : "short";
  const descScore = description.length >= 120 && description.length <= 160 ? "optimal" : description.length > 160 ? "long" : "short";

  return (
    <div className="p6-chart-card">
      <div className="p6-chart-head">
        <div>
          <span className="plan-eyebrow">Snippet simulator</span>
          <h4>Live Google SERP preview</h4>
        </div>
        <div className="serp-device-toggle" role="group" aria-label="Preview device">
          <button type="button" className={device === "desktop" ? "is-active" : ""} onClick={() => setDevice("desktop")}>
            <MonitorIcon />
            <span>Desktop</span>
          </button>
          <button type="button" className={device === "mobile" ? "is-active" : ""} onClick={() => setDevice("mobile")}>
            <SmartphoneIcon />
            <span>Mobile</span>
          </button>
        </div>
      </div>

      <div className={`serp-preview-box is-${device}`}>
        <div className="serp-preview-url-row">
          <span className="serp-favicon-dot" aria-hidden="true">O</span>
          <div>
            <strong>{url.replace(/^https?:\/\//, "").split("/")[0] || "example.com"}</strong>
            <small>{url}</small>
          </div>
        </div>
        <a href={url} className="serp-preview-title" onClick={(e) => e.preventDefault()}>
          {title.slice(0, device === "mobile" ? 58 : 66) || "Untitled SEO page"}
        </a>
        <p className="serp-preview-desc">
          {description.slice(0, device === "mobile" ? 132 : 162) || "Write a clear, benefit-driven meta description to improve click-through rate."}
        </p>
      </div>

      <div className="serp-editor-grid">
        <label>
          <span>Page URL</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
        </label>
        <label>
          <span>
            SEO Title <em className={`len-pill is-${titleScore}`}>{title.length}/60</em>
          </span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Target keyword + clear promise" />
        </label>
        <label>
          <span>
            Meta description <em className={`len-pill is-${descScore}`}>{description.length}/160</em>
          </span>
          <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
      </div>
    </div>
  );
}

/* 8. Faceted Filter Builder (Chips + Save View) */
export function FacetedFilterBuilder({
  activeChips,
  onToggleChip,
  onClear,
  onSaveView,
}: {
  activeChips: string[];
  onToggleChip: (chip: string) => void;
  onClear: () => void;
  onSaveView?: (name: string) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [viewName, setViewName] = useState("");
  const chips = [
    { id: "quick_win", label: "Quick wins (pos 4–15)" },
    { id: "high_imp", label: "High demand (100+ imp)" },
    { id: "low_ctr", label: "Low CTR (< 3%)" },
    { id: "top3", label: "Top 3 positions" },
  ];

  return (
    <div className="facet-bar">
      <div className="facet-bar-label">
        <FilterIcon />
        <span>Filters</span>
      </div>
      <div className="facet-chips">
        {chips.map((chip) => {
          const active = activeChips.includes(chip.id);
          return (
            <button
              key={chip.id}
              type="button"
              className={`facet-chip ${active ? "is-active" : ""}`}
              onClick={() => onToggleChip(chip.id)}
              aria-pressed={active}
            >
              {chip.label}
            </button>
          );
        })}
        {activeChips.length > 0 && (
          <button type="button" className="text-link-btn" onClick={onClear}>Reset</button>
        )}
      </div>
      {onSaveView && (
        <div className="facet-save-wrap">
          {saving ? (
            <form
              className="facet-save-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!viewName.trim()) return;
                onSaveView(viewName.trim());
                setViewName("");
                setSaving(false);
              }}
            >
              <input value={viewName} onChange={(e) => setViewName(e.target.value)} placeholder="View name..." autoFocus />
              <button type="submit" className="button button-dark button-xs">Save</button>
              <button type="button" className="text-link-btn" onClick={() => setSaving(false)}>Cancel</button>
            </form>
          ) : (
            <button type="button" className="button button-light button-xs" onClick={() => setSaving(true)}>
              Save view
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* 9. Shareable Stat Card SVG + PNG Export Modal */
export function ShareableStatCardModal({
  open,
  onClose,
  siteLabel,
  clicks,
  impressions,
  ctr,
  position,
}: {
  open: boolean;
  onClose: () => void;
  siteLabel: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  if (!open) return null;

  function downloadSvg() {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const xml = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "orgarank-stat-card.svg";
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadPng() {
    const svgEl = svgRef.current;
    if (!svgEl) return;
    const xml = new XMLSerializer().serializeToString(svgEl);
    const img = new Image();
    const svgBlob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = 1200;
      canvas.height = 630;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, 1200, 630);
        const pngUrl = canvas.toDataURL("image/png");
        const a = document.createElement("a");
        a.href = pngUrl;
        a.download = "orgarank-stat-card.png";
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  return (
    <div className="cmd-backdrop" role="presentation" onClick={onClose}>
      <div className="cmd-dialog stat-card-modal" role="dialog" aria-modal="true" aria-label="Shareable stat card" onClick={(e) => e.stopPropagation()}>
        <div className="slide-drawer-head">
          <div>
            <span className="plan-eyebrow">Executive export</span>
            <h3>Shareable SEO stat card</h3>
          </div>
          <button type="button" className="drawer-close-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>

        <svg ref={svgRef} viewBox="0 0 600 315" className="share-stat-svg" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="orCardBg" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1B2B25" />
              <stop offset="100%" stopColor="#264035" />
            </linearGradient>
          </defs>
          <rect width="600" height="315" rx="22" fill="url(#orCardBg)" />
          <circle cx="520" cy="48" r="95" fill="#D9EC9B" fillOpacity="0.12" />
          <text x="38" y="54" fill="#D9EC9B" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="13" fontWeight="700" letterSpacing="1.6">ORGARANK SNAPSHOT</text>
          <text x="38" y="88" fill="#FFFFFF" fontFamily="Fraunces, Georgia, serif" fontSize="28" fontStyle="italic">{siteLabel.slice(0, 32)}</text>

          <rect x="38" y="122" width="122" height="106" rx="14" fill="#FFFFFF" fillOpacity="0.08" stroke="#FFFFFF" strokeOpacity="0.12" />
          <text x="54" y="152" fill="#B8CBBF" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">CLICKS</text>
          <text x="54" y="196" fill="#D9EC9B" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="30" fontWeight="700">{fmtCompact(clicks)}</text>

          <rect x="172" y="122" width="122" height="106" rx="14" fill="#FFFFFF" fillOpacity="0.08" stroke="#FFFFFF" strokeOpacity="0.12" />
          <text x="188" y="152" fill="#B8CBBF" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">IMPRESSIONS</text>
          <text x="188" y="196" fill="#FFFFFF" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="30" fontWeight="700">{fmtCompact(impressions)}</text>

          <rect x="306" y="122" width="122" height="106" rx="14" fill="#FFFFFF" fillOpacity="0.08" stroke="#FFFFFF" strokeOpacity="0.12" />
          <text x="322" y="152" fill="#B8CBBF" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">AVG CTR</text>
          <text x="322" y="196" fill="#FFFFFF" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="30" fontWeight="700">{(ctr * 100).toFixed(1)}%</text>

          <rect x="440" y="122" width="122" height="106" rx="14" fill="#FFFFFF" fillOpacity="0.08" stroke="#FFFFFF" strokeOpacity="0.12" />
          <text x="456" y="152" fill="#B8CBBF" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="11">AVG RANK</text>
          <text x="456" y="196" fill="#FFFFFF" fontFamily="Plus Jakarta Sans, sans-serif" fontSize="30" fontWeight="700">#{position > 0 ? position.toFixed(1) : "—"}</text>

          <text x="38" y="276" fill="#9BB3A4" fontFamily="IBM Plex Mono, monospace" fontSize="11">orgarank.tech · Generated {new Date().toISOString().slice(0, 10)}</text>
        </svg>

        <div className="stat-card-actions">
          <button type="button" className="button button-light" onClick={downloadSvg}>
            <DownloadIcon />
            <span>Download SVG</span>
          </button>
          <button type="button" className="button button-dark" onClick={downloadPng}>
            <DownloadIcon />
            <span>Download PNG (1200×630)</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/* 10. Keyboard Shortcut Cheat Sheet Modal (?) */
export function ShortcutCheatSheetModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  const shortcuts = [
    { keys: "⌘ / Ctrl + K", desc: "Open quick command palette" },
    { keys: "G then O", desc: "Jump to Overview" },
    { keys: "G then Q", desc: "Jump to Search Queries" },
    { keys: "G then P", desc: "Jump to Landing Pages" },
    { keys: "G then L", desc: "Jump to Strategy Lab" },
    { keys: "F", desc: "Toggle Focus Canvas mode" },
    { keys: "?", desc: "Open this keyboard shortcut guide" },
    { keys: "Esc", desc: "Close active modal, drawer, or focus mode" },
  ];

  return (
    <div className="cmd-backdrop" role="presentation" onClick={onClose}>
      <div className="cmd-dialog shortcut-modal" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={(e) => e.stopPropagation()}>
        <div className="slide-drawer-head">
          <div>
            <span className="plan-eyebrow">Power navigation</span>
            <h3>Keyboard shortcuts</h3>
          </div>
          <button type="button" className="drawer-close-btn" onClick={onClose} aria-label="Close">
            <CloseIcon />
          </button>
        </div>
        <div className="shortcut-list">
          {shortcuts.map((row) => (
            <div key={row.keys} className="shortcut-row">
              <span>{row.desc}</span>
              <kbd>{row.keys}</kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

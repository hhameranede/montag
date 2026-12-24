import { useEffect, useMemo, useRef, useState } from "react";
import { CloseIcon, GlobeIcon, SearchIcon } from "./Brand";

export type PaletteItem = {
  id: string;
  group: string;
  label: string;
  hint?: string;
  onSelect: () => void;
};

export type ToastMessage = {
  id: string;
  tone: "success" | "info" | "warning";
  text: string;
};

export function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}) {
  if (!toasts.length) return null;
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast-item is-${toast.tone}`} role="status">
          <span className="toast-dot" aria-hidden="true" />
          <span className="toast-text">{toast.text}</span>
          <button type="button" className="toast-close" onClick={() => onDismiss(toast.id)} aria-label="Dismiss notification">
            <CloseIcon />
          </button>
          <span className="toast-progress" aria-hidden="true" />
        </div>
      ))}
    </div>
  );
}

export function AnimatedNumber({
  value,
  decimals = 0,
  suffix = "",
  prefix = "",
}: {
  value: number;
  decimals?: number;
  suffix?: string;
  prefix?: string;
}) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const startVal = prevRef.current;
    prevRef.current = value;
    if (!Number.isFinite(value) || startVal === value) {
      setDisplay(value);
      return;
    }
    const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setDisplay(value);
      return;
    }
    const duration = 420;
    const startTime = performance.now();
    let frame = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(startVal + (value - startVal) * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        setDisplay(value);
      }
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  const formatted = decimals > 0
    ? display.toFixed(decimals)
    : Math.round(display).toLocaleString();

  return (
    <span className="animated-num">
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

export function CommandPalette({
  open,
  items,
  onClose,
}: {
  open: boolean;
  items: PaletteItem[];
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return items;
    return items.filter((item) =>
      item.label.toLowerCase().includes(term) ||
      item.group.toLowerCase().includes(term) ||
      (item.hint || "").toLowerCase().includes(term),
    );
  }, [items, query]);

  useEffect(() => {
    if (activeIndex >= filtered.length) setActiveIndex(0);
  }, [filtered.length, activeIndex]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((idx) => (filtered.length ? (idx + 1) % filtered.length : 0));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((idx) => (filtered.length ? (idx - 1 + filtered.length) % filtered.length : 0));
      } else if (event.key === "Enter" && filtered[activeIndex]) {
        event.preventDefault();
        filtered[activeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, filtered, activeIndex, onClose]);

  if (!open) return null;

  return (
    <div className="cmd-backdrop" role="presentation" onClick={onClose}>
      <div
        className="cmd-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Quick navigation"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="cmd-input-row">
          <SearchIcon />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Jump to a section, site, or action…"
            aria-label="Search workspace commands"
          />
          <button type="button" className="cmd-close" onClick={onClose} aria-label="Close quick jump">
            <CloseIcon />
          </button>
        </div>

        <div className="cmd-list" role="listbox">
          {filtered.length === 0 ? (
            <p className="cmd-empty">No matching sections or sites.</p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                role="option"
                aria-selected={idx === activeIndex}
                className={`cmd-item ${idx === activeIndex ? "is-selected" : ""}`}
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => {
                  item.onSelect();
                  onClose();
                }}
              >
                {item.group === "Sites" && <GlobeIcon />}
                <span className="cmd-item-label">{item.label}</span>
                <small className="cmd-item-meta">{item.hint || item.group}</small>
              </button>
            ))
          )}
        </div>

        <div className="cmd-footer">
          <span><kbd>↑↓</kbd> navigate</span>
          <span>·</span>
          <span><kbd>Enter</kbd> open</span>
          <span>·</span>
          <span><kbd>Esc</kbd> close</span>
        </div>
      </div>
    </div>
  );
}

function buildSmoothCurve(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  let d = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

export function KpiSparkline({
  values,
  color = "#66804d",
}: {
  values: number[];
  color?: string;
}) {
  if (values.length < 2) return null;
  const max = Math.max(1, ...values);
  const min = Math.min(0, ...values);
  const span = Math.max(1, max - min);
  const coords = values.map((val, idx) => ({
    x: (idx / (values.length - 1)) * 108,
    y: 26 - ((val - min) / span) * 22,
  }));
  const line = buildSmoothCurve(coords);
  const last = coords[coords.length - 1];
  return (
    <svg className="kpi-sparkline" viewBox="0 0 112 30" aria-hidden="true">
      <path
        className="svg-draw-path"
        pathLength={1}
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r="2.6" fill={color} className="spark-end-dot" />
    </svg>
  );
}

export function HealthScoreRing({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const strokeColor = clamped >= 75 ? "#526b3d" : clamped >= 50 ? "#91ad58" : "#9b7a3c";

  return (
    <div className="health-ring-wrap" aria-hidden="true">
      <svg className="health-ring" viewBox="0 0 92 92">
        <circle cx="46" cy="46" r={radius} stroke="#e3e7df" strokeWidth="7" fill="none" />
        <circle
          className="health-ring-arc"
          cx="46"
          cy="46"
          r={radius}
          stroke={strokeColor}
          strokeWidth="7"
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          transform="rotate(-90 46 46)"
        />
      </svg>
      <span className="health-ring-value"><AnimatedNumber value={clamped} /></span>
    </div>
  );
}

export function SmoothTrendChart({
  label,
  points,
  previousValues,
  markers,
}: {
  label: string;
  points: Array<{ date: string; value: number }>;
  previousValues?: number[];
  markers?: Array<{ date: string; title: string; category?: string }>;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const markerMap = useMemo(() => {
    const map = new Map<string, Array<{ date: string; title: string; category?: string }>>();
    for (const marker of markers || []) {
      const list = map.get(marker.date) || [];
      list.push(marker);
      map.set(marker.date, list);
    }
    return map;
  }, [markers]);

  if (!points.length) {
    return <p className="trend-empty">No daily data is available for this metric in the selected period.</p>;
  }

  const hasPrevious = Array.isArray(previousValues) && previousValues.length === points.length;
  const maxVal = Math.max(
    1,
    ...points.map((pt) => pt.value),
    ...(hasPrevious ? previousValues : []),
  );
  const padLeft = 18;
  const padRight = 18;
  const plotWidth = 720 - padLeft - padRight;
  const topY = 24;
  const bottomY = 148;
  const plotHeight = bottomY - topY;

  const coords = points.map((pt, idx) => ({
    x: points.length < 2 ? 360 : padLeft + (idx / (points.length - 1)) * plotWidth,
    y: bottomY - (pt.value / maxVal) * plotHeight,
  }));
  const prevCoords = hasPrevious
    ? previousValues.map((val, idx) => ({
      x: points.length < 2 ? 360 : padLeft + (idx / (points.length - 1)) * plotWidth,
      y: bottomY - (val / maxVal) * plotHeight,
    }))
    : [];

  const mainPath = buildSmoothCurve(coords);
  const areaPath = `${mainPath} L ${coords[coords.length - 1].x.toFixed(2)} ${bottomY} L ${coords[0].x.toFixed(2)} ${bottomY} Z`;
  const prevPath = prevCoords.length ? buildSmoothCurve(prevCoords) : "";

  const activeIdx = hoverIdx !== null && hoverIdx < points.length ? hoverIdx : null;
  const activePoint = activeIdx !== null ? points[activeIdx] : null;
  const activeCoord = activeIdx !== null ? coords[activeIdx] : null;
  const activePrev = activeIdx !== null && hasPrevious ? previousValues[activeIdx] : null;
  const activeMarkers = activePoint ? markerMap.get(activePoint.date) || [] : [];

  function formatShortDate(iso: string) {
    return new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
  }

  const tooltipLeftPct = activeCoord ? Math.min(82, Math.max(18, (activeCoord.x / 720) * 100)) : 50;
  const chartKey = `${label}-${points[0].date}-${points[points.length - 1].date}-${points.length}`;

  return (
    <div className="smooth-chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
      <svg
        key={chartKey}
        className="trend-chart smooth-trend-svg"
        viewBox="0 0 720 172"
        role="img"
        aria-label={`${label} daily trend from ${points[0].date} to ${points[points.length - 1].date}`}
      >
        <defs>
          <linearGradient id="liveSmoothFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#91ad58" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#91ad58" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        <line x1={padLeft} y1={topY} x2={720 - padRight} y2={topY} strokeDasharray="3 4" />
        <line x1={padLeft} y1={(topY + bottomY) / 2} x2={720 - padRight} y2={(topY + bottomY) / 2} strokeDasharray="3 4" />
        <line x1={padLeft} y1={bottomY} x2={720 - padRight} y2={bottomY} />

        <path className="trend-area-fade" d={areaPath} fill="url(#liveSmoothFill)" />
        {prevPath && <path className="trend-compare-line" d={prevPath} fill="none" />}
        <path className="trend-main-curve svg-draw-path" pathLength={1} d={mainPath} fill="none" />

        {points.map((pt, idx) => {
          const dayMarkers = markerMap.get(pt.date);
          if (!dayMarkers?.length) return null;
          const x = coords[idx].x;
          return (
            <g key={`pin-${pt.date}`} className="trend-pin-group">
              <line x1={x} y1={topY - 8} x2={x} y2={bottomY} className="trend-pin-line" strokeDasharray="2 3" />
              <circle cx={x} cy={topY - 10} r="4.5" className="trend-pin-dot" />
            </g>
          );
        })}

        {activeCoord && (
          <line
            className="trend-crosshair"
            x1={activeCoord.x}
            y1={topY}
            x2={activeCoord.x}
            y2={bottomY}
            strokeDasharray="3 3"
          />
        )}
        {activeCoord && activeIdx !== null && hasPrevious && prevCoords[activeIdx] && (
          <circle cx={prevCoords[activeIdx].x} cy={prevCoords[activeIdx].y} r="3.5" fill="#8c998e" stroke="#ffffff" strokeWidth="1.5" />
        )}
        {activeCoord && (
          <circle cx={activeCoord.x} cy={activeCoord.y} r="4.5" fill="#526b3d" stroke="#ffffff" strokeWidth="2" />
        )}

        {coords.map((pt, idx) => {
          const hitWidth = points.length < 2 ? plotWidth : plotWidth / (points.length - 1);
          return (
            <rect
              key={points[idx].date}
              x={Math.max(0, pt.x - hitWidth / 2)}
              y={0}
              width={hitWidth}
              height={172}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(idx)}
            />
          );
        })}
      </svg>

      {activePoint && activeCoord && (
        <div className="trend-tooltip" style={{ left: `${tooltipLeftPct}%` }} role="status">
          <small>{formatShortDate(activePoint.date)}</small>
          <b>{activePoint.value.toLocaleString()} {label.toLowerCase()}</b>
          {activePrev !== null && (
            <span className="trend-tooltip-prev">Prior half: {activePrev.toLocaleString()}</span>
          )}
          {activeMarkers.length > 0 && (
            <div className="trend-tooltip-pins">
              {activeMarkers.slice(0, 2).map((pin, pinIdx) => (
                <span key={`${pin.title}-${pinIdx}`}>Change: {pin.title}</span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="trend-chart-dates">
        <span>{formatShortDate(points[0].date)}</span>
        <span>{hasPrevious ? "Dashed line = prior half" : ""}</span>
        <span>{formatShortDate(points[points.length - 1].date)}</span>
      </div>
    </div>
  );
}

export function PositionDistributionChart({
  queries,
}: {
  queries: Array<{ position: number; clicks: number; impressions: number }>;
}) {
  const buckets = useMemo(() => {
    const groups = [
      { key: "top3", label: "Top 1–3", count: 0, clicks: 0, color: "#1b2b25" },
      { key: "p4_10", label: "Page 1 (4–10)", count: 0, clicks: 0, color: "#526b3d" },
      { key: "p11_20", label: "Striking (11–20)", count: 0, clicks: 0, color: "#91ad58" },
      { key: "p20p", label: "20+", count: 0, clicks: 0, color: "#cfd8c5" },
    ];
    for (const row of queries) {
      if (row.position <= 3.5) {
        groups[0].count += 1;
        groups[0].clicks += row.clicks;
      } else if (row.position <= 10.5) {
        groups[1].count += 1;
        groups[1].clicks += row.clicks;
      } else if (row.position <= 20.5) {
        groups[2].count += 1;
        groups[2].clicks += row.clicks;
      } else {
        groups[3].count += 1;
        groups[3].clicks += row.clicks;
      }
    }
    return groups;
  }, [queries]);

  const total = Math.max(1, queries.length);
  if (!queries.length) return null;

  return (
    <div className="dist-chart-card">
      <div className="dist-chart-head">
        <span>Ranking distribution</span>
        <small>{queries.length} tracked queries</small>
      </div>
      <div className="dist-stack-bar" role="img" aria-label="Distribution of query ranking positions">
        {buckets.map((bucket) => {
          const pct = (bucket.count / total) * 100;
          if (pct <= 0) return null;
          return (
            <span
              key={bucket.key}
              className="dist-segment"
              style={{ width: `${pct}%`, background: bucket.color }}
              title={`${bucket.label}: ${bucket.count} queries (${Math.round(pct)}%)`}
            />
          );
        })}
      </div>
      <div className="dist-legend">
        {buckets.map((bucket) => {
          const pct = Math.round((bucket.count / total) * 100);
          return (
            <div key={bucket.key} className="dist-legend-item">
              <span className="dist-swatch" style={{ background: bucket.color }} aria-hidden="true" />
              <span className="dist-label">{bucket.label}</span>
              <b>{bucket.count}</b>
              <small>{pct}%</small>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BrandSplitDonut({
  brandedClicks,
  nonBrandedClicks,
}: {
  brandedClicks: number;
  nonBrandedClicks: number;
}) {
  const total = brandedClicks + nonBrandedClicks;
  if (total <= 0) return null;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const nonBrandedRatio = nonBrandedClicks / total;
  const nonBrandedDash = nonBrandedRatio * circumference;
  const brandedPct = Math.round((brandedClicks / total) * 100);
  const nonBrandedPct = 100 - brandedPct;

  return (
    <div className="brand-donut-card">
      <div className="brand-donut-svg-wrap">
        <svg viewBox="0 0 88 88" className="brand-donut-svg" role="img" aria-label={`Non-branded ${nonBrandedPct}%, Branded ${brandedPct}%`}>
          <circle cx="44" cy="44" r={radius} fill="none" stroke="#d9ec9b" strokeWidth="10" />
          <circle
            className="health-ring-arc"
            cx="44"
            cy="44"
            r={radius}
            fill="none"
            stroke="#1b2b25"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${nonBrandedDash} ${circumference}`}
            transform="rotate(-90 44 44)"
          />
        </svg>
        <div className="brand-donut-center">
          <b>{nonBrandedPct}%</b>
          <small>non-brand</small>
        </div>
      </div>
      <div className="brand-donut-legend">
        <div>
          <span className="dist-swatch" style={{ background: "#1b2b25" }} aria-hidden="true" />
          <span>Non-branded</span>
          <b>{nonBrandedClicks.toLocaleString()}</b>
        </div>
        <div>
          <span className="dist-swatch" style={{ background: "#d9ec9b" }} aria-hidden="true" />
          <span>Branded</span>
          <b>{brandedClicks.toLocaleString()}</b>
        </div>
      </div>
    </div>
  );
}

export function OpportunityScatterChart({
  queries,
}: {
  queries: Array<{ name: string; position: number; ctr: number; impressions: number; clicks: number }>;
}) {
  const [active, setActive] = useState<number | null>(null);
  const sample = useMemo(
    () => queries.filter((q) => q.impressions > 0 && q.position > 0 && q.position <= 25).slice(0, 48),
    [queries],
  );
  if (sample.length < 3) return null;

  const maxImp = Math.max(1, ...sample.map((q) => q.impressions));
  const maxCtr = Math.max(0.08, Math.min(0.6, ...sample.map((q) => q.ctr), 0.12));
  const padL = 42;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const w = 680;
  const h = 210;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const activeRow = active !== null ? sample[active] : null;

  return (
    <div className="scatter-live-wrap" onMouseLeave={() => setActive(null)}>
      <div className="scatter-live-head">
        <span>Position vs CTR opportunity map</span>
        <small>Bubble size = impressions · Hover a dot to inspect</small>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="scatter-live-svg" role="img" aria-label="Scatter plot comparing query ranking position and click-through rate">
        <rect x={padL} y={padT} width={(plotW * 9) / 24} height={plotH * 0.55} fill="#edf2e4" fillOpacity="0.65" rx="6" />
        <text x={padL + 10} y={padT + 16} className="scatter-zone-label">High-leverage zone (pos 1–10, low CTR)</text>

        <line x1={padL} y1={padT + plotH} x2={w - padR} y2={padT + plotH} className="scatter-axis" />
        <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} className="scatter-axis" />

        {[1, 5, 10, 15, 20, 25].map((pos) => {
          const x = padL + ((pos - 1) / 24) * plotW;
          return (
            <g key={pos}>
              <line x1={x} y1={padT} x2={x} y2={padT + plotH} className="scatter-grid" strokeDasharray="3 4" />
              <text x={x} y={h - 10} textAnchor="middle" className="scatter-tick">#{pos}</text>
            </g>
          );
        })}

        <text x={padL - 8} y={padT + 6} textAnchor="end" className="scatter-tick">{(maxCtr * 100).toFixed(0)}%</text>
        <text x={padL - 8} y={padT + plotH / 2 + 3} textAnchor="end" className="scatter-tick">{((maxCtr / 2) * 100).toFixed(0)}%</text>
        <text x={padL - 8} y={padT + plotH + 3} textAnchor="end" className="scatter-tick">0%</text>

        {sample.map((row, idx) => {
          const x = padL + ((Math.max(1, Math.min(25, row.position)) - 1) / 24) * plotW;
          const y = padT + plotH - (Math.min(maxCtr, row.ctr) / maxCtr) * plotH;
          const r = 4 + Math.sqrt(row.impressions / maxImp) * 9;
          const isHighLeverage = row.position <= 10.5 && row.ctr < maxCtr * 0.45;
          const isActive = active === idx;
          return (
            <circle
              key={`${row.name}-${idx}`}
              cx={x}
              cy={y}
              r={isActive ? r + 2 : r}
              className={`scatter-dot ${isHighLeverage ? "is-opportunity" : "is-steady"} ${isActive ? "is-active" : ""}`}
              onMouseEnter={() => setActive(idx)}
            />
          );
        })}
      </svg>
      {activeRow && (
        <div className="scatter-live-readout">
          <b>{activeRow.name}</b>
          <span>Pos {activeRow.position.toFixed(1)}</span>
          <span>CTR {(activeRow.ctr * 100).toFixed(2)}%</span>
          <span>{activeRow.impressions.toLocaleString()} impressions</span>
          <span>{activeRow.clicks.toLocaleString()} clicks</span>
        </div>
      )}
    </div>
  );
}

export function EmptyStateIllustration({
  variant,
}: {
  variant: "watchlist" | "clusters" | "alerts" | "changelog";
}) {
  return (
    <svg className="empty-art-svg" viewBox="0 0 120 84" fill="none" aria-hidden="true">
      <rect x="14" y="14" width="92" height="56" rx="10" stroke="#c8d1c2" strokeWidth="1.4" strokeDasharray="4 4" fill="#f8f9f5" />
      {variant === "watchlist" && (
        <>
          <circle cx="48" cy="42" r="16" stroke="#526b3d" strokeWidth="1.5" />
          <circle cx="48" cy="42" r="8" stroke="#91ad58" strokeWidth="1.4" />
          <circle cx="48" cy="42" r="2.6" fill="#526b3d" />
          <path d="M74 34h18M74 42h14M74 50h10" stroke="#66804d" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {variant === "clusters" && (
        <>
          <circle cx="60" cy="29" r="5" fill="#d9ec9b" stroke="#526b3d" strokeWidth="1.5" />
          <circle cx="40" cy="52" r="5" fill="#ffffff" stroke="#66804d" strokeWidth="1.5" />
          <circle cx="60" cy="56" r="4" fill="#ffffff" stroke="#91ad58" strokeWidth="1.5" />
          <circle cx="80" cy="52" r="5" fill="#ffffff" stroke="#66804d" strokeWidth="1.5" />
          <path d="M56 33 43 48M60 34v18M64 33l13 15" stroke="#85967a" strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}
      {variant === "alerts" && (
        <>
          <path d="M26 48h16l7-16 10 24 8-14h27" stroke="#526b3d" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="49" cy="32" r="3" fill="#d9ec9b" stroke="#526b3d" strokeWidth="1.4" />
        </>
      )}
      {variant === "changelog" && (
        <>
          <rect x="30" y="25" width="60" height="34" rx="5" fill="#ffffff" stroke="#66804d" strokeWidth="1.5" />
          <path d="M40 36h26M40 43h18M40 50h30" stroke="#9aa892" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="78" cy="38" r="7" fill="#d9ec9b" stroke="#526b3d" strokeWidth="1.4" />
          <path d="m75 38 2 2 4-4" stroke="#1b2b25" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export function WorkspaceReportSkeleton() {
  return (
    <div className="app-section-stack" aria-busy="true" aria-label="Loading live analytics">
      <div className="report-kpi-row">
        <div className="report-kpi-card skeleton-card">
          <span className="skeleton-line w-30" />
          <span className="skeleton-line h-lg w-55" />
          <span className="skeleton-line w-75" />
        </div>
        <div className="report-kpi-card skeleton-card">
          <span className="skeleton-line w-30" />
          <span className="skeleton-line h-lg w-55" />
          <span className="skeleton-line w-75" />
        </div>
      </div>
      <section className="app-panel skeleton-card">
        <span className="skeleton-line w-25" />
        <span className="skeleton-line h-xl w-100" />
        <div className="skeleton-table">
          <span className="skeleton-line w-100" />
          <span className="skeleton-line w-90" />
          <span className="skeleton-line w-80" />
        </div>
      </section>
    </div>
  );
}

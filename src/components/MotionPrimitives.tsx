import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CloseIcon, DownloadIcon, FileSearchIcon } from "./Brand";

export function applyThemeWithWipe(
  nextTheme: "light" | "dark",
  event?: { clientX: number; clientY: number } | null,
  onCommit?: (theme: "light" | "dark") => void,
) {
  const apply = () => {
    document.documentElement.dataset.theme = nextTheme;
    try {
      localStorage.setItem("orgarank-theme", nextTheme);
    } catch {
      // ignore storage failures
    }
    onCommit?.(nextTheme);
  };

  const reduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => { ready: Promise<void> };
  };

  if (!event || reduced || typeof doc.startViewTransition !== "function") {
    apply();
    return;
  }

  const x = event.clientX;
  const y = event.clientY;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );

  const transition = doc.startViewTransition(() => {
    apply();
  });

  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 520,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => {
      // ignore aborted transitions
    });
}

export function useGlobalSpotlight() {
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const handleMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(
        ".signal-bento-card, .pricing-card, .report-kpi-card, .health-score-panel, .app-panel, .dist-chart-card, .trust-item, .spotlight-card",
      );
      if (!target) return;
      const rect = target.getBoundingClientRect();
      target.style.setProperty("--mx", `${event.clientX - rect.left}px`);
      target.style.setProperty("--my", `${event.clientY - rect.top}px`);
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    return () => window.removeEventListener("pointermove", handleMove);
  }, []);
}

export function useScrollChoreography() {
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>(
        ".trust-strip, .ba-section, .theater-section, .bento-section, .pricing-section, .faq-section, .cta-band, .signal-bento-card, .pricing-card, .trust-item",
      ),
    );
    if (!nodes.length) return;

    if (reduced || typeof IntersectionObserver === "undefined") {
      nodes.forEach((node) => node.classList.add("is-revealed"));
      return;
    }

    nodes.forEach((node, idx) => {
      node.setAttribute("data-reveal", "true");
      if (node.classList.contains("signal-bento-card") || node.classList.contains("pricing-card") || node.classList.contains("trust-item")) {
        node.style.setProperty("--reveal-delay", `${(idx % 4) * 65}ms`);
      }
    });

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -40px 0px" },
    );

    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);
}

export function MagneticButton({
  children,
  className = "",
  strength = 0.2,
}: {
  children: ReactNode;
  className?: string;
  strength?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  function onMove(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "touch") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dx = (event.clientX - (rect.left + rect.width / 2)) * strength;
    const dy = (event.clientY - (rect.top + rect.height / 2)) * strength;
    el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  }

  function onLeave() {
    if (ref.current) ref.current.style.transform = "translate3d(0, 0, 0)";
  }

  return (
    <div
      ref={ref}
      className={`magnetic-wrap ${className}`}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      {children}
    </div>
  );
}

const MARQUEE_ITEMS = [
  "CTR GAP DETECTION",
  "STRIKING DISTANCE 4–15",
  "KEYWORD CANNIBALIZATION",
  "CONTENT DECAY MONITOR",
  "GSC + GA4 ATTRIBUTION",
  "BRANDED VS NON-BRANDED",
  "HEALTH SCORE ENGINE",
  "CHANGE LOG IMPACT",
  "CONTENT CLUSTERS",
  "WHITE-LABEL PDF",
  "ANOMALY ALERTS",
  "URL INSPECTION AUDIT",
];

export function SignalMarquee() {
  return (
    <div className="signal-marquee" aria-label="Platform capabilities ticker">
      <div className="signal-marquee-track">
        {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
          <span key={`${item}-${idx}`} className="signal-marquee-item">
            <i aria-hidden="true" />
            {item}
          </span>
        ))}
      </div>
    </div>
  );
}

export function ClickLiftSimulator({
  impressions,
  currentCtr,
  currentClicks,
}: {
  impressions: number;
  currentCtr: number;
  currentClicks: number;
}) {
  const baselinePct = Math.max(0.5, Number((currentCtr * 100).toFixed(1)));
  const maxPct = Math.min(24, Math.max(8, Number((baselinePct * 2.6).toFixed(1))));
  const [targetCtrPct, setTargetCtrPct] = useState<number>(() =>
    Math.min(maxPct, Number((baselinePct * 1.45).toFixed(1))),
  );

  const metrics = useMemo(() => {
    const projectedClicks = Math.round(impressions * (targetCtrPct / 100));
    const delta = projectedClicks - currentClicks;
    const pctLift = currentClicks > 0 ? Math.round((delta / currentClicks) * 100) : 0;
    const barCurrent = Math.max(8, Math.min(100, (currentClicks / Math.max(1, projectedClicks, currentClicks)) * 100));
    const barProjected = Math.max(8, Math.min(100, (projectedClicks / Math.max(1, projectedClicks, currentClicks)) * 100));
    return { projectedClicks, delta, pctLift, barCurrent, barProjected };
  }, [impressions, targetCtrPct, currentClicks]);

  if (impressions <= 0) return null;

  return (
    <div className="roi-sim-card">
      <div className="roi-sim-head">
        <div>
          <span className="plan-eyebrow">Interactive scenario</span>
          <b>Live CTR click-lift simulator</b>
        </div>
        <div className="roi-sim-badge">
          <strong className={metrics.delta >= 0 ? "is-pos" : "is-neg"}>
            {metrics.delta >= 0 ? "+" : ""}{metrics.delta.toLocaleString()} clicks
          </strong>
          <small>{metrics.pctLift >= 0 ? "+" : ""}{metrics.pctLift}% vs current window</small>
        </div>
      </div>

      <div className="roi-sim-slider-row">
        <label htmlFor="roi-ctr-slider">
          Target average CTR: <b>{targetCtrPct.toFixed(1)}%</b>
          <span> (current {baselinePct.toFixed(1)}%)</span>
        </label>
        <input
          id="roi-ctr-slider"
          type="range"
          min={baselinePct}
          max={maxPct}
          step={0.1}
          value={targetCtrPct}
          onChange={(event) => setTargetCtrPct(Number(event.target.value))}
        />
      </div>

      <div className="roi-sim-bars" aria-hidden="true">
        <div>
          <small>Current</small>
          <div className="roi-bar-track">
            <span className="roi-bar-fill is-current" style={{ width: `${metrics.barCurrent}%` }} />
          </div>
          <b>{currentClicks.toLocaleString()}</b>
        </div>
        <div>
          <small>Projected</small>
          <div className="roi-bar-track">
            <span className="roi-bar-fill is-projected" style={{ width: `${metrics.barProjected}%` }} />
          </div>
          <b>{metrics.projectedClicks.toLocaleString()}</b>
        </div>
      </div>
    </div>
  );
}

export function FloatingBulkDock({
  count,
  busy,
  onInspect,
  onExport,
  onClear,
}: {
  count: number;
  busy: boolean;
  onInspect: () => void;
  onExport: () => void;
  onClear: () => void;
}) {
  if (count <= 0) return null;
  return (
    <div className="floating-bulk-dock no-print" role="region" aria-label="Selected URL actions">
      <div className="bulk-dock-count">
        <span className="bulk-dock-pill">{count}</span>
        <span>selected</span>
      </div>
      <div className="bulk-dock-actions">
        <button type="button" className="bulk-dock-primary" onClick={onInspect} disabled={busy}>
          <FileSearchIcon />
          <span>{busy ? "Inspecting…" : "Inspect"}</span>
        </button>
        <button type="button" className="bulk-dock-btn" onClick={onExport}>
          <DownloadIcon />
          <span>Export CSV</span>
        </button>
        <button type="button" className="bulk-dock-clear" onClick={onClear} aria-label="Clear selection">
          <CloseIcon />
        </button>
      </div>
    </div>
  );
}

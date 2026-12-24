import { useEffect, useState } from "react";
import type { KeywordCluster } from "../lib/enterprise-analytics";
import type { DeckGoal } from "./ExecutiveDeckModal";
import { CloseIcon, PulseIcon } from "./Brand";

export function LiveTvMode({
  open,
  onClose,
  siteUrl,
  report,
  clusters,
  goals,
}: {
  open: boolean;
  onClose: () => void;
  siteUrl: string;
  report: Record<string, unknown> | null;
  clusters: KeywordCluster[];
  goals: DeckGoal[];
}) {
  const [slide, setSlide] = useState(0);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const slideTimer = window.setInterval(() => setSlide((s) => (s + 1) % 3), 9000);
    const clockTimer = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    }, 15_000);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearInterval(slideTimer);
      window.clearInterval(clockTimer);
    };
  }, [open, onClose]);

  if (!open) return null;

  const sc = (report as { searchConsole?: { current?: Record<string, number> } } | null)?.searchConsole;
  const cur = sc?.current || {};

  return (
    <div className="tv-wallboard" role="dialog" aria-modal="true" aria-label="Live TV Wallboard" dir="ltr">
      <header className="tv-head">
        <div className="tv-brand">
          <PulseIcon />
          <span>OrgaRank Live Wallboard</span>
          <small>{siteUrl || "Workspace Monitor"}</small>
        </div>
        <div className="tv-meta">
          <time>{clock}</time>
          <button type="button" className="tv-exit-btn" onClick={onClose} aria-label="Exit TV mode">
            <CloseIcon />
            <span>ESC</span>
          </button>
        </div>
      </header>

      <main className="tv-stage">
        {slide === 0 && (
          <section className="tv-slide">
            <span className="tv-eyebrow">Organic pulse · Slide 1 / 3</span>
            <div className="tv-kpi-grid">
              <div className="tv-kpi-card">
                <small>Clicks</small>
                <strong>{Number(cur.clicks || 0).toLocaleString("en-US")}</strong>
              </div>
              <div className="tv-kpi-card">
                <small>Impressions</small>
                <strong>{Number(cur.impressions || 0).toLocaleString("en-US")}</strong>
              </div>
              <div className="tv-kpi-card">
                <small>Average CTR</small>
                <strong>{(Number(cur.ctr || 0) * 100).toFixed(2)}%</strong>
              </div>
              <div className="tv-kpi-card">
                <small>Average Position</small>
                <strong>#{Number(cur.position || 0).toFixed(1)}</strong>
              </div>
            </div>
          </section>
        )}

        {slide === 1 && (
          <section className="tv-slide">
            <span className="tv-eyebrow">Top Topic Clusters · Slide 2 / 3</span>
            <div className="tv-cluster-list">
              {(clusters.length ? clusters : [{ id: "empty", pillar: "Import GSC CSV or connect Search Console", keywordCount: 0, totalImpressions: 0, avgPosition: 0 }]).slice(0, 6).map((c) => (
                <div key={c.id} className="tv-cluster-row">
                  <strong>{c.pillar}</strong>
                  <span>{c.keywordCount} keywords</span>
                  <span>{c.totalImpressions.toLocaleString("en-US")} imp</span>
                  <b>#{Number(c.avgPosition || 0).toFixed(1)}</b>
                </div>
              ))}
            </div>
          </section>
        )}

        {slide === 2 && (
          <section className="tv-slide">
            <span className="tv-eyebrow">Quarterly OKR Goals · Slide 3 / 3</span>
            <div className="tv-cluster-list">
              {(goals.length ? goals : [{ id: "empty", label: "Add OKR goals inside Enterprise Suite > Radar & OKR", targetValue: 100, currentValue: 40, periodLabel: "Q1 2027" }]).slice(0, 5).map((g) => {
                const pct = Math.min(100, Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100));
                return (
                  <div key={g.id} className="tv-goal-row">
                    <div>
                      <strong>{g.label}</strong>
                      <small>{g.periodLabel}</small>
                    </div>
                    <div className="tv-bar"><div style={{ width: `${pct}%` }} /></div>
                    <b>{pct}%</b>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </main>

      <footer className="tv-dots">
        {[0, 1, 2].map((i) => (
          <button
            key={i}
            type="button"
            className={slide === i ? "is-active" : ""}
            onClick={() => setSlide(i)}
            aria-label={`Go to slide ${i + 1}`}
          />
        ))}
      </footer>
    </div>
  );
}

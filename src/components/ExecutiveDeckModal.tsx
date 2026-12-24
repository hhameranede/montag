import type { DropDiagnosis, KeywordCluster } from "../lib/enterprise-analytics";
import { CloseIcon, PrinterIcon } from "./Brand";

export type DeckGoal = {
  id: string;
  label: string;
  metric: string;
  targetValue: number;
  currentValue: number;
  periodLabel: string;
  yoyDeltaPct: number | null;
};

export function ExecutiveDeckModal({
  open,
  onClose,
  siteUrl,
  brandName,
  report,
  diagnosis,
  clusters,
  goals,
}: {
  open: boolean;
  onClose: () => void;
  siteUrl: string;
  brandName?: string;
  report: Record<string, unknown> | null;
  diagnosis: DropDiagnosis;
  clusters: KeywordCluster[];
  goals: DeckGoal[];
}) {
  if (!open) return null;

  const sc = (report as { searchConsole?: { current?: Record<string, number> } } | null)?.searchConsole;
  const cur = sc?.current || {};
  const today = new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
  const heading = brandName?.trim() || "OrgaRank";

  return (
    <div className="ent-modal-backdrop" role="dialog" aria-modal="true" aria-label="Executive PDF Deck">
      <div className="ent-deck-modal">
        <div className="ent-deck-toolbar no-print">
          <div>
            <span className="plan-eyebrow">Executive presentation deck</span>
            <strong>Printable Client PDF Report</strong>
          </div>
          <div className="ent-deck-actions">
            <button type="button" className="button button-dark button-sm" onClick={() => window.print()}>
              <PrinterIcon />
              <span>Save / Print PDF</span>
            </button>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close deck">
              <CloseIcon />
            </button>
          </div>
        </div>

        <article className="ent-deck-paper" dir="ltr">
          <header className="ent-deck-cover">
            <span className="ent-deck-kicker">{heading} · Executive SEO Briefing</span>
            <h1>{siteUrl || "Workspace Performance Report"}</h1>
            <p>{today} · Organic search performance, root-cause diagnostics, topic clusters &amp; roadmap.</p>
          </header>

          <section className="ent-deck-kpis">
            <div>
              <small>Organic Clicks</small>
              <strong>{Number(cur.clicks || 0).toLocaleString("en-US")}</strong>
            </div>
            <div>
              <small>Impressions</small>
              <strong>{Number(cur.impressions || 0).toLocaleString("en-US")}</strong>
            </div>
            <div>
              <small>Avg. CTR</small>
              <strong>{(Number(cur.ctr || 0) * 100).toFixed(2)}%</strong>
            </div>
            <div>
              <small>Avg. Position</small>
              <strong>#{Number(cur.position || 0).toFixed(1)}</strong>
            </div>
          </section>

          <section className="ent-deck-block">
            <h3>1. Diagnostic Summary</h3>
            <p className="ent-deck-lead">{diagnosis.headline}</p>
            <ul>
              {diagnosis.signals.map((sig) => (
                <li key={sig}>{sig}</li>
              ))}
            </ul>
          </section>

          {goals.length > 0 && (
            <section className="ent-deck-block">
              <h3>2. Quarterly OKR Progress</h3>
              <div className="ent-deck-goals">
                {goals.slice(0, 5).map((g) => {
                  const pct = Math.min(100, Math.round((g.currentValue / Math.max(1, g.targetValue)) * 100));
                  return (
                    <div key={g.id} className="ent-deck-goal-row">
                      <span>{g.label} <small>({g.periodLabel})</small></span>
                      <div className="ent-progress-track"><div style={{ width: `${pct}%` }} /></div>
                      <b>{pct}%</b>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="ent-deck-block">
            <h3>3. Top Topic Clusters</h3>
            {clusters.length === 0 ? (
              <p className="muted-copy">Connect Search Console or import a CSV to populate clusters.</p>
            ) : (
              <table className="ent-deck-table">
                <thead>
                  <tr><th>Pillar Topic</th><th>Keywords</th><th>Impressions</th><th>Avg. Pos</th></tr>
                </thead>
                <tbody>
                  {clusters.slice(0, 6).map((c) => (
                    <tr key={c.id}>
                      <td><strong>{c.pillar}</strong></td>
                      <td>{c.keywordCount}</td>
                      <td>{c.totalImpressions.toLocaleString("en-US")}</td>
                      <td>#{c.avgPosition.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="ent-deck-block">
            <h3>4. Next 30-Day Action Plan</h3>
            <ol>
              {diagnosis.actions.map((act) => (
                <li key={act}>{act}</li>
              ))}
            </ol>
          </section>
        </article>
      </div>
    </div>
  );
}

import { useEffect, useState, type CSSProperties } from "react";
import { AlertTriangleIcon, Brand, DownloadIcon, RefreshIcon } from "./Brand";

type SharedSnapshot = {
  range: { startDate: string; endDate: string };
  searchConsole: { clicks: number; impressions: number; ctr: number; averagePosition: number };
  analytics: { sessions: number; users: number; engagementRate: number; conversions: number };
  queries: Array<{ name: string; clicks: number; impressions: number; ctr: number; position: number }>;
  pages: Array<{
    url: string;
    clicks: number;
    impressions: number;
    ctr: number;
    position: number;
    sessions: number | null;
    engagementRate: number | null;
    conversions: number | null;
    conversionRate: number | null;
    signal: string;
  }>;
  opportunities: Array<{
    priority: "high" | "medium";
    type: string;
    target: string;
    impressions: number;
    clicks: number;
    ctr: number;
    position: number;
    estimatedExtraClicks: number;
    nextStep: string;
  }>;
};

type SharedBranding = {
  agencyName?: string;
  logoUrl?: string;
  accentColor?: string;
  hideOrgarankBrand?: boolean;
  footerNote?: string;
};

type SharedReportPayload = {
  title: string;
  siteLabel: string;
  dateRangeLabel: string;
  createdAt: string;
  expiresAt: string;
  branding?: SharedBranding;
  snapshot: SharedSnapshot;
};

const SIGNAL_LABELS: Record<string, string> = {
  high_traffic_low_conv: "Review conversion",
  high_converting: "Top converter",
  low_engagement: "Low engagement",
  matched: "Matched",
  gsc_only: "GSC only",
};

export default function SharedReportPage({ token }: { token: string }) {
  const [report, setReport] = useState<SharedReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`/api/public/reports/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json() as { report?: SharedReportPayload; message?: string };
        if (!res.ok || !data.report) {
          throw new Error(data.message || "This shared report link is invalid or has expired.");
        }
        return data.report;
      })
      .then((data) => { if (active) setReport(data); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Could not load report."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  if (loading) {
    return (
      <main className="shared-report-shell">
        <div className="auth-loading" role="status">
          <RefreshIcon className="spin-icon" />
          <span>Loading shared report…</span>
        </div>
      </main>
    );
  }

  if (error || !report) {
    return (
      <main className="shared-report-shell">
        <div className="shared-report-error">
          <AlertTriangleIcon />
          <h1>Report unavailable</h1>
          <p>{error || "This shared report link is no longer active."}</p>
          <a className="button button-dark" href="/">Back to OrgaRank</a>
        </div>
      </main>
    );
  }

  const { snapshot } = report;
  const branding = report.branding;
  const hasAgencyBrand = Boolean(branding?.agencyName || branding?.logoUrl);
  const accentStyle = branding?.accentColor && /^#[0-9a-fA-F]{6}$/.test(branding.accentColor)
    ? ({ "--report-accent": branding.accentColor } as CSSProperties)
    : undefined;

  return (
    <main className="shared-report-shell" style={accentStyle}>
      <div className="shared-report-toolbar no-print">
        {branding?.hideOrgarankBrand && hasAgencyBrand ? (
          <div className="shared-agency-mark">
            {branding.logoUrl && <img src={branding.logoUrl} alt={branding.agencyName || "Agency"} referrerPolicy="no-referrer" />}
            {branding.agencyName && <b>{branding.agencyName}</b>}
          </div>
        ) : (
          <Brand href="/" />
        )}
        <button className="button button-dark" type="button" onClick={() => window.print()}>
          <DownloadIcon />
          <span>Print / Save PDF</span>
        </button>
      </div>

      <article className="shared-report-doc">
        <header className="shared-report-head">
          <div>
            {hasAgencyBrand && (
              <div className="shared-agency-mark shared-agency-head-mark">
                {branding?.logoUrl && <img src={branding.logoUrl} alt={branding?.agencyName || "Agency"} referrerPolicy="no-referrer" />}
                {branding?.agencyName && <b>{branding.agencyName}</b>}
              </div>
            )}
            <span className="plan-eyebrow">Organic search snapshot</span>
            <h1>{report.title}</h1>
            <p className="shared-report-meta">
              <b>{report.siteLabel}</b>
              <span>·</span>
              <span>{report.dateRangeLabel || `${snapshot.range.startDate} – ${snapshot.range.endDate}`}</span>
            </p>
          </div>
          <div className="shared-report-dates">
            <small>Generated {new Date(report.createdAt).toLocaleDateString()}</small>
            <small>Link expires {new Date(report.expiresAt).toLocaleDateString()}</small>
          </div>
        </header>

        <section className="shared-kpi-grid">
          <div>
            <small>Organic clicks</small>
            <b>{snapshot.searchConsole.clicks.toLocaleString()}</b>
            <span>Search Console</span>
          </div>
          <div>
            <small>Impressions</small>
            <b>{snapshot.searchConsole.impressions.toLocaleString()}</b>
            <span>Avg pos {snapshot.searchConsole.averagePosition.toFixed(1)}</span>
          </div>
          <div>
            <small>Average CTR</small>
            <b>{(snapshot.searchConsole.ctr * 100).toFixed(1)}%</b>
            <span>Click-through rate</span>
          </div>
          <div>
            <small>GA4 sessions</small>
            <b>{snapshot.analytics.sessions.toLocaleString()}</b>
            <span>{snapshot.analytics.conversions.toLocaleString()} conversions</span>
          </div>
        </section>

        {snapshot.opportunities.length > 0 && (
          <section className="shared-section">
            <h2>Priority opportunities</h2>
            <div className="shared-opp-list">
              {snapshot.opportunities.map((opp, idx) => (
                <article key={`${opp.target}-${idx}`} className="shared-opp-card">
                  <div className="seo-opportunity-top">
                    <span className={`seo-priority ${opp.priority}`}>{opp.priority} priority</span>
                    <span className="seo-opportunity-kind">· {opp.type.replaceAll("_", " ")}</span>
                    {opp.estimatedExtraClicks > 0 && (
                      <span className="impact-estimate-label">Est. +{opp.estimatedExtraClicks.toLocaleString()} clicks</span>
                    )}
                  </div>
                  <b>{opp.target}</b>
                  <p>{opp.nextStep}</p>
                  <small className="mono-target">
                    {opp.impressions.toLocaleString()} impr. · {opp.clicks.toLocaleString()} clicks · {(opp.ctr * 100).toFixed(1)}% CTR · Pos {opp.position.toFixed(1)}
                  </small>
                </article>
              ))}
            </div>
          </section>
        )}

        {snapshot.pages.length > 0 && (
          <section className="shared-section">
            <h2>Landing page performance &amp; attribution</h2>
            <div className="integration-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Landing page</th>
                    <th className="num">Clicks</th>
                    <th className="num">Impr.</th>
                    <th className="num">Sessions</th>
                    <th className="num">Conv.</th>
                    <th>Signal</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.pages.map((page) => (
                    <tr key={page.url}>
                      <td>{page.url}</td>
                      <td className="num">{page.clicks.toLocaleString()}</td>
                      <td className="num">{page.impressions.toLocaleString()}</td>
                      <td className="num">{page.sessions !== null ? page.sessions.toLocaleString() : "—"}</td>
                      <td className="num">{page.conversions !== null ? page.conversions.toLocaleString() : "—"}</td>
                      <td>{SIGNAL_LABELS[page.signal] || page.signal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {snapshot.queries.length > 0 && (
          <section className="shared-section">
            <h2>Top search queries</h2>
            <div className="integration-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Query</th>
                    <th className="num">Clicks</th>
                    <th className="num">Impr.</th>
                    <th className="num">CTR</th>
                    <th className="num">Position</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.queries.map((q) => (
                    <tr key={q.name}>
                      <td>{q.name}</td>
                      <td className="num">{q.clicks.toLocaleString()}</td>
                      <td className="num">{q.impressions.toLocaleString()}</td>
                      <td className="num">{(q.ctr * 100).toFixed(1)}%</td>
                      <td className="num">{q.position.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <footer className="shared-report-footer">
          <span>{branding?.footerNote || "Read-only snapshot generated from verified Search Console & GA4 data."}</span>
          <span>{branding?.hideOrgarankBrand && branding?.agencyName ? branding.agencyName : "OrgaRank"}</span>
        </footer>
      </article>
    </main>
  );
}

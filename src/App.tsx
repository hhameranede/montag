import { useState } from "react";

type TimeRange = "7D" | "28D" | "90D";

const chartData: Record<
  TimeRange,
  { clicks: string; impressions: string; ctr: string; position: string; current: string; previous: string }
> = {
  "7D": {
    clicks: "3,218",
    impressions: "68.4K",
    ctr: "4.71%",
    position: "8.1",
    current: "M 0 76 C 28 69, 42 76, 66 57 S 104 66, 132 46 S 171 48, 198 36 S 238 46, 264 25 S 306 40, 330 14",
    previous: "M 0 91 C 30 83, 42 88, 66 78 S 105 82, 132 69 S 171 73, 198 65 S 238 73, 264 54 S 306 64, 330 48",
  },
  "28D": {
    clicks: "12,846",
    impressions: "264K",
    ctr: "4.86%",
    position: "8.3",
    current: "M 0 84 C 24 78, 35 91, 59 67 S 91 79, 111 52 S 146 66, 169 40 S 203 56, 225 31 S 263 42, 283 19 S 313 33, 330 12",
    previous: "M 0 96 C 24 90, 35 96, 59 81 S 91 90, 111 71 S 146 82, 169 64 S 203 72, 225 54 S 263 69, 283 47 S 313 56, 330 41",
  },
  "90D": {
    clicks: "39,410",
    impressions: "810K",
    ctr: "4.72%",
    position: "8.7",
    current: "M 0 92 C 24 84, 42 91, 63 71 S 102 79, 128 57 S 166 65, 190 46 S 221 52, 247 32 S 287 41, 308 20 S 324 23, 330 10",
    previous: "M 0 100 C 24 94, 42 99, 63 87 S 102 91, 128 76 S 166 82, 190 68 S 221 76, 247 59 S 287 66, 308 52 S 324 56, 330 43",
  },
};

const features = [
  {
    number: "01",
    title: "Find the clicks you're missing",
    description:
      "Surface pages earning impressions but not enough clicks, then inspect the query, position, and page context behind the gap.",
    tag: "CTR opportunities",
    icon: "target",
  },
  {
    number: "02",
    title: "Move promising queries forward",
    description:
      "Bring high-intent searches sitting just outside page one into focus, with the data needed to prioritize the next improvement.",
    tag: "Position opportunities",
    icon: "trending",
  },
  {
    number: "03",
    title: "Understand what changed",
    description:
      "Compare periods, spot meaningful drops, and trace the movement back to the pages and queries behind it.",
    tag: "Performance changes",
    icon: "pulse",
  },
];

const steps = [
  {
    number: "01",
    title: "Connect your search data",
    text: "Authorize your Google Search Console property. OrgaRank works with the data you choose to share.",
  },
  {
    number: "02",
    title: "See the signals that matter",
    text: "Explore query and page performance, with opportunity rules grounded in your actual reporting data.",
  },
  {
    number: "03",
    title: "Choose the next action",
    text: "Use the evidence and context behind each insight to decide what deserves attention first.",
  },
];

function BrandMark() {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true" className="brand-mark">
      <rect x="1" y="1" width="34" height="34" rx="11" fill="currentColor" opacity=".1" />
      <path d="M9 24.5 15.1 18l4.1 3.5L27 11.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20.8 11.5H27v6.2" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ArrowUpRight() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 15 15 5M6 5h9v9" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function FeatureIcon({ name }: { name: string }) {
  if (name === "target") {
    return (
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="9" />
        <circle cx="14" cy="14" r="4" />
        <path d="m17 11 7-7M19 4h5v5" />
      </svg>
    );
  }
  if (name === "trending") {
    return (
      <svg viewBox="0 0 28 28" aria-hidden="true">
        <path d="M4 22V6M4 22h20M7 18l6-6 4 3 7-9" />
        <path d="M18 6h6v6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true">
      <path d="M3.5 14h4l3-7 5.5 14 3.5-9 2 2h3" />
      <path d="M3.5 5v18M24.5 5v18" opacity=".28" />
    </svg>
  );
}

function App() {
  const [range, setRange] = useState<TimeRange>("28D");
  const [menuOpen, setMenuOpen] = useState(false);
  const selected = chartData[range];

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="site-shell">
      <header className="site-header">
        <a className="brand" href="#" aria-label="OrgaRank home" onClick={closeMenu}>
          <BrandMark />
          <span>OrgaRank</span>
        </a>

        <button
          type="button"
          className="mobile-menu-button"
          aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span />
          <span />
        </button>

        <nav className={menuOpen ? "site-nav is-open" : "site-nav"} aria-label="Main navigation">
          <a href="#intelligence" onClick={closeMenu}>Intelligence</a>
          <a href="#workflow" onClick={closeMenu}>How it works</a>
          <a href="#data" onClick={closeMenu}>Data & trust</a>
          <a className="nav-cta" href="#product" onClick={closeMenu}>
            Explore the platform <ArrowUpRight />
          </a>
        </nav>
      </header>

      <main>
        <section className="hero section-wrap">
          <div className="hero-copy">
            <div className="eyebrow">
              <span className="eyebrow-dot" />
              ORGANIC SEARCH INTELLIGENCE
            </div>
            <h1>Make your search data <em>mean something.</em></h1>
            <p className="hero-description">
              OrgaRank turns organic search performance into clear priorities.
              Find the opportunities, understand the movement, and know what to
              improve next.
            </p>
            <div className="hero-actions">
              <a className="button button-primary" href="#product">
                Explore the platform <ArrowUpRight />
              </a>
              <a className="text-link" href="#workflow">
                See how it works <span>↓</span>
              </a>
            </div>
            <div className="hero-note">
              <span className="note-check">✓</span>
              Built around your own authorized search data.
            </div>
          </div>

          <div className="hero-visual" id="product">
            <div className="visual-caption">
              <span className="visual-caption-mark"><BrandMark /></span>
              <span>THE ORGARANK WORKSPACE</span>
              <span className="sample-pill">ILLUSTRATIVE SAMPLE</span>
            </div>

            <div className="dashboard-card">
              <div className="dashboard-top">
                <div>
                  <div className="dashboard-overline">SEARCH PERFORMANCE</div>
                  <h2>Organic overview</h2>
                </div>
                <div className="data-source-chip">
                  <span className="source-dot" />
                  Search Console model
                </div>
              </div>

              <div className="metric-grid">
                <div className="metric-card">
                  <span>Total clicks</span>
                  <strong>{selected.clicks}</strong>
                  <small>Selected period</small>
                </div>
                <div className="metric-card">
                  <span>Impressions</span>
                  <strong>{selected.impressions}</strong>
                  <small>Selected period</small>
                </div>
                <div className="metric-card">
                  <span>Average CTR</span>
                  <strong>{selected.ctr}</strong>
                  <small>Selected period</small>
                </div>
                <div className="metric-card">
                  <span>Avg. position</span>
                  <strong>{selected.position}</strong>
                  <small>Selected period</small>
                </div>
              </div>

              <div className="chart-panel">
                <div className="chart-heading">
                  <div>
                    <span className="chart-label">CLICKS OVER TIME</span>
                    <span className="chart-subtitle">Compare search performance</span>
                  </div>
                  <div className="range-tabs" role="group" aria-label="Illustrative chart period">
                    {(["7D", "28D", "90D"] as TimeRange[]).map((item) => (
                      <button
                        type="button"
                        key={item}
                        className={range === item ? "range-tab active" : "range-tab"}
                        aria-pressed={range === item}
                        onClick={() => setRange(item)}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="chart-area">
                  <div className="chart-y-labels">
                    <span>16k</span>
                    <span>12k</span>
                    <span>8k</span>
                    <span>4k</span>
                    <span>0</span>
                  </div>
                  <svg className="performance-chart" viewBox="0 0 330 112" role="img" aria-label="Illustrative search clicks trend chart">
                    <defs>
                      <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#86c6a2" stopOpacity=".22" />
                        <stop offset="100%" stopColor="#86c6a2" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <path className="chart-gridline" d="M0 12H330M0 36H330M0 60H330M0 84H330M0 108H330" />
                    <path d={selected.current + " L330 108 L0 108 Z"} fill="url(#chartFill)" />
                    <path d={selected.previous} className="chart-previous" />
                    <path d={selected.current} className="chart-current" />
                    <circle cx="330" cy={range === "7D" ? "14" : range === "28D" ? "12" : "10"} r="3.7" className="chart-point" />
                  </svg>
                </div>
                <div className="chart-legend">
                  <span><i className="legend-current" /> Current period</span>
                  <span><i className="legend-previous" /> Previous period</span>
                  <span className="chart-disclaimer">Illustrative data</span>
                </div>
              </div>

              <div className="insight-strip">
                <div className="insight-icon">↗</div>
                <div>
                  <strong>Opportunity-led, not just metric-led.</strong>
                  <span>Move from a number to the page or query behind it.</span>
                </div>
                <span className="insight-arrow">→</span>
              </div>
            </div>
            <div className="visual-footnote">
              <span>PREVIEW CONCEPT</span>
              <span>Sample values only · no live account connected</span>
            </div>
          </div>
        </section>

        <section className="signal-band">
          <div className="section-wrap signal-inner">
            <span>LESS REPORTING NOISE</span>
            <i />
            <strong>More useful search decisions.</strong>
            <i />
            <span>GROUNDED IN YOUR DATA</span>
          </div>
        </section>

        <section className="intelligence-section section-wrap" id="intelligence">
          <div className="section-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-dot" /> THE INTELLIGENCE LAYER</div>
              <h2>Find the signal.<br /><em>Act on the evidence.</em></h2>
            </div>
            <p>
              A strong SEO workflow is not about watching more charts. It is
              about seeing what changed, why it matters, and where your next
              hour of work can have the greatest impact.
            </p>
          </div>

          <div className="feature-grid">
            {features.map((feature) => (
              <article className="feature-card" key={feature.number}>
                <div className="feature-card-top">
                  <span className="feature-number">{feature.number}</span>
                  <span className="feature-icon"><FeatureIcon name={feature.icon} /></span>
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
                <div className="feature-tag"><span />{feature.tag}</div>
              </article>
            ))}
          </div>
        </section>

        <section className="workflow-section" id="workflow">
          <div className="section-wrap workflow-inner">
            <div className="workflow-intro">
              <div className="eyebrow eyebrow-light"><span className="eyebrow-dot" /> A CLEARER WORKFLOW</div>
              <h2>From search data<br />to <em>next steps.</em></h2>
              <p>
                OrgaRank starts with the search data you already own. No
                mystery scores, no invented benchmarks — just a more useful
                way to work with the numbers.
              </p>
              <a className="button button-light" href="#data">
                Our data principles <ArrowUpRight />
              </a>
            </div>
            <div className="workflow-steps">
              {steps.map((step) => (
                <div className="workflow-step" key={step.number}>
                  <span className="step-number">{step.number}</span>
                  <div>
                    <h3>{step.title}</h3>
                    <p>{step.text}</p>
                  </div>
                  <span className="step-arrow">↗</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="data-section section-wrap" id="data">
          <div className="data-copy">
            <div className="eyebrow"><span className="eyebrow-dot" /> BUILT ON TRUSTED INPUTS</div>
            <h2>Your data.<br /><em>Your decisions.</em></h2>
            <p>
              Every recommendation should have a source. OrgaRank is being
              designed around customer-authorized search performance data,
              transparent rules, and clear data freshness.
            </p>
            <div className="data-points">
              <div><span>✓</span> Source metrics attached to every insight</div>
              <div><span>✓</span> Clear date ranges and data freshness</div>
              <div><span>✓</span> No fabricated traffic or ranking claims</div>
            </div>
          </div>

          <div className="integration-panel">
            <div className="integration-panel-heading">
              <span>DATA SOURCES</span>
              <span className="panel-status">ROADMAP</span>
            </div>
            <div className="integration-item is-primary">
              <div className="integration-logo google-logo">G</div>
              <div className="integration-info">
                <strong>Google Search Console</strong>
                <span>First planned integration</span>
              </div>
              <span className="integration-state">FIRST</span>
            </div>
            <div className="integration-item">
              <div className="integration-logo analytics-logo">A</div>
              <div className="integration-info">
                <strong>Google Analytics 4</strong>
                <span>Landing-page and outcome context</span>
              </div>
              <span className="integration-state future">LATER</span>
            </div>
            <div className="integration-item">
              <div className="integration-logo bing-logo">b</div>
              <div className="integration-info">
                <strong>Bing Webmaster Tools</strong>
                <span>Additional organic search coverage</span>
              </div>
              <span className="integration-state future">LATER</span>
            </div>
            <div className="integration-note">
              Integrations are planned, not live yet. Connection and data access
              will be implemented and tested before being shown as available.
            </div>
          </div>
        </section>

        <section className="closing-section section-wrap">
          <div className="closing-mark"><BrandMark /></div>
          <div>
            <div className="eyebrow"><span className="eyebrow-dot" /> ORGARANK IS TAKING SHAPE</div>
            <h2>Make your next SEO move<br /><em>a more informed one.</em></h2>
            <p>
              The foundation is underway. The first milestone is a focused,
              reliable Search Console intelligence experience.
            </p>
          </div>
          <a className="button button-primary" href="#intelligence">
            Explore the approach <ArrowUpRight />
          </a>
        </section>
      </main>

      <footer className="site-footer">
        <div className="section-wrap footer-inner">
          <a className="brand footer-brand" href="#">
            <BrandMark />
            <span>OrgaRank</span>
          </a>
          <span className="footer-tagline">Organic Search Intelligence</span>
          <span className="footer-status"><i /> Foundation in progress</span>
          <span className="footer-copyright">© {new Date().getFullYear()} OrgaRank</span>
        </div>
      </footer>
    </div>
  );
}

export default App;
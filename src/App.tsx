import { ArrowIcon, Brand, CheckIcon, GridIcon, PulseIcon, SearchIcon, SparkIcon } from "./components/Brand";
import AuthPage from "./components/AuthPage";
import { chartPoints, previewMetrics, previewOpportunities } from "./data/preview";

function DashboardPreview() {
  return (
    <div className="dashboard-frame" aria-label="Illustrative OrgaRank product dashboard preview">
      <div className="dashboard-window-bar">
        <div className="window-controls" aria-hidden="true"><i /><i /><i /></div>
        <span className="window-title">workspace.orgarank.tech</span>
        <span className="window-secure"><span /> Preview</span>
      </div>

      <div className="dashboard-layout">
        <aside className="dashboard-sidebar" aria-label="Preview sidebar">
          <div className="sidebar-brand"><Brand compact /></div>
          <div className="sidebar-label">WORKSPACE</div>
          <div className="sidebar-item active"><GridIcon /> Overview</div>
          <div className="sidebar-item"><SearchIcon /> Search performance</div>
          <div className="sidebar-item"><PulseIcon /> Opportunities</div>
          <div className="sidebar-divider" />
          <div className="sidebar-label">SOURCES</div>
          <div className="source-item"><span className="source-g">G</span><span>Search Console</span><span className="source-dot" /></div>
          <div className="source-item"><span className="source-g">G</span><span>Analytics 4</span><span className="source-dot" /></div>
          <div className="sidebar-bottom"><span className="avatar">OR</span><span><b>Sample workspace</b><small>Illustrative data</small></span></div>
        </aside>

        <div className="dashboard-main">
          <div className="dashboard-header">
            <div>
              <div className="breadcrumb">Workspace <span>/</span> Overview</div>
              <h3>Search overview</h3>
              <p>Understand the signals behind your organic growth.</p>
            </div>
            <div className="date-select">Last 28 days <span>⌄</span></div>
          </div>

          <div className="sample-notice"><span className="notice-dot" /> SAMPLE DATA — illustrative preview, not a live connection</div>

          <div className="metric-grid">
            {previewMetrics.map((metric) => (
              <div className="metric-card" key={metric.label}>
                <span className="metric-label">{metric.label}</span>
                <strong>{metric.value}</strong>
                <span className={`metric-change ${metric.tone}`}>{metric.change}</span>
              </div>
            ))}
          </div>

          <div className="performance-card">
            <div className="card-heading">
              <div><b>Search performance</b><span>Daily organic search activity</span></div>
              <span className="legend"><i /> Impressions <i className="legend-line" /> Clicks</span>
            </div>
            <div className="chart-wrap">
              <div className="chart-y-labels"><span>20k</span><span>15k</span><span>10k</span><span>5k</span><span>0</span></div>
              <svg className="performance-chart" viewBox="0 0 560 158" role="img" aria-label="Illustrative impressions and clicks trend chart">
                <defs>
                  <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#a9c76d" stopOpacity=".28" /><stop offset="100%" stopColor="#a9c76d" stopOpacity="0" /></linearGradient>
                </defs>
                {[20, 53, 86, 119, 152].map((y) => <line key={y} x1="0" x2="560" y1={y} y2={y} stroke="#e8ebe5" strokeWidth="1" />)}
                <path d={`M ${chartPoints.map((point) => `${point.x} ${point.y}`).join(" L ")} L 560 152 L 0 152 Z`} fill="url(#chartFill)" />
                <polyline points={chartPoints.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke="#91ad58" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
                <polyline points="0,127 46,121 92,125 138,112 184,116 230,105 276,110 322,97 368,102 414,90 460,95 506,81 560,77" fill="none" stroke="#273a32" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="4 5" opacity=".75" />
              </svg>
            </div>
            <div className="chart-x-labels"><span>Nov 01</span><span>Nov 07</span><span>Nov 14</span><span>Nov 21</span><span>Nov 28</span></div>
          </div>

          <div className="opportunity-card">
            <div className="opportunity-head"><div><b>Opportunities to review</b><span>Example signals surfaced from search data</span></div><span className="opportunity-count">03</span></div>
            {previewOpportunities.map((item) => (
              <div className="opportunity-row" key={item.title}>
                <span className={`opportunity-icon ${item.color}`}>{item.mark}</span>
                <div className="opportunity-copy"><b>{item.title}</b><span>{item.detail}</span></div>
                <span className="opportunity-arrow"><ArrowIcon /></span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function SectionEyebrow({ children }: { children: string }) {
  return <div className="section-eyebrow"><span />{children}</div>;
}

function App() {
  if (window.location.pathname === "/login" || window.location.pathname === "/app") return <AuthPage />;

  return (
    <div className="site-shell" id="top">
      <header className="site-header">
        <div className="container header-inner">
          <Brand />
          <nav className="main-nav" aria-label="Main navigation">
            <a href="#platform">Platform</a>
            <a href="#method">How it works</a>
            <a href="#principles">Our approach</a>
          </nav>
          <a className="header-cta" href="/login">Get started <ArrowIcon /></a>
        </div>
      </header>

      <main>
        <section className="hero-section">
          <div className="hero-grid container">
            <div className="hero-copy">
              <div className="hero-kicker"><span className="kicker-mark"><PulseIcon /></span> ORGANIC SEARCH, WITH A CLEARER DIRECTION</div>
              <h1>Know what to improve in <em>organic search.</em></h1>
              <p className="hero-lede">OrgaRank turns your search performance into clear opportunities — so your next SEO move comes from evidence, not guesswork.</p>
              <div className="hero-actions">
                <a className="button button-dark" href="#product-preview">Explore the platform <ArrowIcon /></a>
                <a className="text-link" href="#method">See how it works <span>↘</span></a>
              </div>
              <div className="hero-proof"><span className="proof-check"><CheckIcon /></span><span>Grounded in your own Search Console and Analytics data.</span></div>
            </div>
            <div className="hero-product" id="product-preview">
              <div className="product-orbit orbit-one" />
              <div className="product-orbit orbit-two" />
              <DashboardPreview />
              <div className="floating-note"><span className="floating-icon"><SparkIcon /></span><span><b>Make the next move clear.</b><small>Every insight has a reason behind it.</small></span></div>
            </div>
          </div>
          <div className="hero-bottom container">
            <span>SEARCH SIGNALS, NOT MORE NOISE</span>
            <div className="hero-bottom-rule" />
            <span className="hero-bottom-detail">A practical intelligence layer for modern SEO teams.</span>
          </div>
        </section>

        <section className="trust-strip" aria-label="Product principles">
          <div className="container trust-inner">
            <div className="trust-item"><span className="trust-icon"><SearchIcon /></span><span><b>First-party search data</b><small>Your verified properties</small></span></div>
            <div className="trust-item"><span className="trust-icon"><PulseIcon /></span><span><b>Explainable signals</b><small>Metrics behind every insight</small></span></div>
            <div className="trust-item"><span className="trust-icon"><CheckIcon /></span><span><b>Action over noise</b><small>Priorities you can work on</small></span></div>
          </div>
        </section>

        <section className="platform-section section-pad" id="platform">
          <div className="container">
            <div className="section-intro">
              <div>
                <SectionEyebrow>THE ORGARANK APPROACH</SectionEyebrow>
                <h2>From search data<br />to <em>decisive action.</em></h2>
              </div>
              <p>SEO data is everywhere. The hard part is knowing which signal matters, why it matters, and what deserves attention first. OrgaRank brings that context into one focused workspace.</p>
            </div>
            <div className="feature-grid">
              <article className="feature-card feature-large">
                <div className="feature-topline"><span>01 / SEE THE SIGNAL</span><span className="feature-icon"><SearchIcon /></span></div>
                <div className="feature-visual query-visual">
                  <div className="query-visual-head"><span>Search queries</span><span>28 days</span></div>
                  <div className="query-line"><span className="query-dot dot-green" /><b>best running shoes for beginners</b><span className="query-value">8.2k</span></div>
                  <div className="query-line"><span className="query-dot dot-blue" /><b>how to improve site speed</b><span className="query-value">5.7k</span></div>
                  <div className="query-line"><span className="query-dot dot-orange" /><b>organic search checklist</b><span className="query-value">3.1k</span></div>
                  <div className="query-foot">Illustrative interface · not customer data</div>
                </div>
                <h3>Understand what people actually search for.</h3>
                <p>Bring queries, landing pages, clicks, impressions, CTR and position together without losing the context behind them.</p>
              </article>

              <article className="feature-card">
                <div className="feature-topline"><span>02 / FIND THE OPPORTUNITY</span><span className="feature-icon"><PulseIcon /></span></div>
                <div className="feature-visual opportunity-visual">
                  <div className="signal-label">CTR OPPORTUNITY <span>EXAMPLE</span></div>
                  <div className="signal-big">High visibility.<br /><em>Room to improve.</em></div>
                  <div className="signal-meter"><span /></div>
                  <div className="signal-meta"><span>Impressions</span><b>Strong</b></div>
                </div>
                <h3>Find the work worth doing next.</h3>
                <p>Spot high-impression pages with weak CTR, promising queries and meaningful performance changes.</p>
              </article>

              <article className="feature-card">
                <div className="feature-topline"><span>03 / ACT WITH CONTEXT</span><span className="feature-icon"><CheckIcon /></span></div>
                <div className="feature-visual action-visual">
                  <div className="action-title"><span className="action-check"><CheckIcon /></span><b>Recommended next step</b></div>
                  <p>Review the title and description on the page that earns impressions but fewer clicks than expected.</p>
                  <div className="action-tags"><span>Page-level</span><span>Evidence linked</span></div>
                </div>
                <h3>Turn analysis into a practical next step.</h3>
                <p>Each recommendation should show the affected page or query, the supporting metrics and the reason it was surfaced.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="method-section section-pad" id="method">
          <div className="container method-layout">
            <div className="method-heading">
              <SectionEyebrow>A SIMPLE, TRACEABLE LOOP</SectionEyebrow>
              <h2>Better decisions start with <em>better context.</em></h2>
              <p>OrgaRank is designed to help you move from a connected data source to a clear, reviewable action.</p>
            </div>
            <div className="method-steps">
              <div className="method-step"><span className="step-number">01</span><div><h3>Connect your property</h3><p>Connect Google Search Console and Analytics with read-only access. Choose the properties you want to analyse.</p></div><span className="step-state">YOUR DATA</span></div>
              <div className="method-step"><span className="step-number">02</span><div><h3>Read the search picture</h3><p>Organize query and page performance across a clear date range, with data freshness visible.</p></div><span className="step-state">REAL METRICS</span></div>
              <div className="method-step"><span className="step-number">03</span><div><h3>Prioritize what matters</h3><p>Surface changes and opportunities with the evidence and logic needed to evaluate them.</p></div><span className="step-state">CLEAR ACTION</span></div>
            </div>
          </div>
        </section>

        <section className="principles-section section-pad" id="principles">
          <div className="container principles-panel">
            <div className="principles-copy">
              <SectionEyebrow>BUILT ON TRUST, NOT ESTIMATES</SectionEyebrow>
              <h2>Clarity you can <em>trace back.</em></h2>
              <p>Search decisions matter too much for black-box scores or made-up precision. OrgaRank is being built around the data you authorize and the reasoning you can inspect.</p>
              <a className="principles-link" href="#top">Back to the top <ArrowIcon /></a>
            </div>
            <div className="principle-list">
              <div><span className="principle-number">01</span><span><b>Evidence first</b><small>Every insight should point to its source metrics and date range.</small></span></div>
              <div><span className="principle-number">02</span><span><b>No borrowed certainty</b><small>No invented volume, competitor ranking or performance claims.</small></span></div>
              <div><span className="principle-number">03</span><span><b>Designed for useful work</b><small>Priorities should help teams decide what to inspect and improve.</small></span></div>
            </div>
          </div>
        </section>

        <section className="closing-section">
          <div className="container closing-inner">
            <div className="closing-mark"><Brand compact /></div>
            <div><span className="closing-eyebrow">ORGANIC SEARCH INTELLIGENCE</span><h2>Make your next SEO move <em>count.</em></h2></div>
            <a className="button button-light" href="/login">Create your workspace <ArrowIcon /></a>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <Brand />
          <span>Independent SEO intelligence, grounded in your data.</span>
          <div className="footer-meta"><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="https://orgarank.tech">orgarank.tech</a><span>© {new Date().getFullYear()} OrgaRank</span></div>
        </div>
      </footer>
    </div>
  );
}

export default App;

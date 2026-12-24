import { useEffect, useRef, useState } from "react";
import {
  AnalyticsIcon,
  ArrowDownRightIcon,
  ArrowIcon,
  ArrowUpIcon,
  BarChartIcon,
  Brand,
  CalendarIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  CompassIcon,
  GridIcon,
  InfoIcon,
  LayersIcon,
  MenuIcon,
  MoonIcon,
  PulseIcon,
  SearchConsoleIcon,
  ShieldCheckIcon,
  SunIcon,
  TargetIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from "./components/Brand";
import AuthPage from "./components/AuthPage";
import SharedReportPage from "./components/SharedReportPage";
import {
  AnimatedMetricValue,
  BeforeAfterShowcase,
  EditorialFaq,
  PricingMatrix,
  ProductTheater,
  SignalExplorerBento,
} from "./components/ShowcaseSections";
import {
  MagneticButton,
  SignalMarquee,
  applyThemeWithWipe,
  useGlobalSpotlight,
  useScrollChoreography,
} from "./components/MotionPrimitives";
import { PWAInstallButton } from "./components/PWAControls";
import { TRANSLATIONS } from "./lib/i18n";
import {
  previewChartsByRange,
  previewMetricsByRange,
  previewOpportunities,
  previewQueries,
  previewRangeLabels,
  type PreviewChartPoint,
  type PreviewOpportunity,
  type PreviewRange,
} from "./data/preview";

function buildSmoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
  }
  return d;
}

function OpportunityGlyph({ kind }: { kind: PreviewOpportunity["kind"] }) {
  if (kind === "ctr") return <TrendingUpIcon />;
  if (kind === "query") return <TargetIcon />;
  return <TrendingDownIcon />;
}

function DashboardPreview() {
  const [activeTab, setActiveTab] = useState<"overview" | "performance" | "opportunities">("overview");
  const [range, setRange] = useState<PreviewRange>("28d");
  const [rangeMenuOpen, setRangeMenuOpen] = useState(false);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setRangeMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const metrics = previewMetricsByRange[range];
  const chartData = previewChartsByRange[range];
  const impPoints = chartData.map((p) => ({ x: p.x, y: p.yImp }));
  const clkPoints = chartData.map((p) => ({ x: p.x, y: p.yClk }));
  const impPath = buildSmoothPath(impPoints);
  const clkPath = buildSmoothPath(clkPoints);
  const areaPath = `${impPath} L 560 152 L 0 152 Z`;
  const yAxisLabels = range === "7d" ? ["1k", "750", "500", "250", "0"] : range === "90d" ? ["60k", "45k", "30k", "15k", "0"] : ["20k", "15k", "10k", "5k", "0"];
  const activePoint: PreviewChartPoint | null = hoveredIndex !== null ? chartData[hoveredIndex] ?? null : null;

  return (
    <div className="dashboard-frame" dir="ltr" aria-label="Illustrative OrgaRank product dashboard preview">
      <div className="dashboard-window-bar">
        <div className="window-controls" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
        <span className="window-title">workspace.orgarank.tech</span>
        <span className="window-secure">Preview mode</span>
      </div>

      <div className="dashboard-layout">
        <aside className="dashboard-sidebar" aria-label="Preview navigation">
          <div className="sidebar-brand">
            <Brand compact />
          </div>

          <div className="sidebar-label">Workspace</div>
          <button
            type="button"
            className={`sidebar-item ${activeTab === "overview" ? "active" : ""}`}
            onClick={() => setActiveTab("overview")}
          >
            <GridIcon />
            <span>Overview</span>
          </button>
          <button
            type="button"
            className={`sidebar-item ${activeTab === "performance" ? "active" : ""}`}
            onClick={() => setActiveTab("performance")}
          >
            <BarChartIcon />
            <span>Queries</span>
          </button>
          <button
            type="button"
            className={`sidebar-item ${activeTab === "opportunities" ? "active" : ""}`}
            onClick={() => setActiveTab("opportunities")}
          >
            <PulseIcon />
            <span>Opportunities</span>
          </button>

          <div className="sidebar-divider" />
          <div className="sidebar-label">Sources</div>
          <div className="source-item">
            <span className="source-icon">
              <SearchConsoleIcon />
            </span>
            <span>Search Console</span>
          </div>
          <div className="source-item">
            <span className="source-icon">
              <AnalyticsIcon />
            </span>
            <span>Analytics 4</span>
          </div>

          <div className="sidebar-bottom">
            <span className="avatar">OR</span>
            <span>
              <b>Sample workspace</b>
              <small>Illustrative data</small>
            </span>
          </div>
        </aside>

        <div className="dashboard-main">
          <div className="dashboard-header">
            <div>
              <div className="breadcrumb">
                Workspace <span>/</span> {activeTab === "overview" ? "Overview" : activeTab === "performance" ? "Queries" : "Opportunities"}
              </div>
              <h3>
                {activeTab === "overview"
                  ? "Search overview"
                  : activeTab === "performance"
                    ? "Query performance"
                    : "Opportunities"}
              </h3>
              <p>Understand the signals behind your organic growth.</p>
            </div>

            <div className="custom-dropdown" ref={dropdownRef}>
              <button
                type="button"
                className="date-select"
                aria-expanded={rangeMenuOpen}
                aria-haspopup="listbox"
                onClick={() => setRangeMenuOpen((open) => !open)}
              >
                <CalendarIcon className="date-select-icon" />
                <span>{previewRangeLabels[range]}</span>
                <ChevronDownIcon className={`date-select-chevron ${rangeMenuOpen ? "open" : ""}`} />
              </button>
              {rangeMenuOpen && (
                <div className="dropdown-menu" role="listbox" aria-label="Select preview date range">
                  {(["7d", "28d", "90d"] as PreviewRange[]).map((option) => (
                    <button
                      key={option}
                      type="button"
                      role="option"
                      aria-selected={range === option}
                      className={`dropdown-option ${range === option ? "selected" : ""}`}
                      onClick={() => {
                        setRange(option);
                        setHoveredIndex(null);
                        setRangeMenuOpen(false);
                      }}
                    >
                      <span>{previewRangeLabels[option]}</span>
                      {range === option && <CheckIcon />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="sample-notice">
            <InfoIcon />
            <span>Sample data — illustrative preview, not a live connection</span>
          </div>

          <div className="metric-grid">
            {metrics.map((metric) => (
              <div className="metric-card" key={metric.label}>
                <span className="metric-label">{metric.label}</span>
                <strong>
                  <AnimatedMetricValue
                    value={metric.numericValue}
                    decimals={metric.decimals}
                    suffix={metric.suffix}
                  />
                </strong>
                <span className={`metric-change ${metric.tone}`}>
                  {metric.trend === "up" ? <TrendingUpIcon /> : <TrendingDownIcon />}
                  <span>{metric.change}</span>
                </span>
              </div>
            ))}
          </div>

          {activeTab === "overview" && (
            <>
              <div className="performance-card">
                <div className="card-heading">
                  <div>
                    <b>Search performance</b>
                    <span>Daily organic impressions and clicks</span>
                  </div>
                  <div className="legend">
                    <span>
                      <i /> Impressions
                    </span>
                    <span>
                      <i className="legend-line" /> Clicks
                    </span>
                  </div>
                </div>
                <div className="chart-wrap">
                  <div className="chart-y-labels">
                    {yAxisLabels.map((label) => (
                      <span key={label}>{label}</span>
                    ))}
                  </div>
                  <div className="chart-canvas">
                    <svg
                      className="performance-chart"
                      viewBox="0 0 560 158"
                      role="img"
                      aria-label="Illustrative impressions and clicks trend chart"
                      onMouseLeave={() => setHoveredIndex(null)}
                    >
                      <defs>
                        <linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1">
                          <stop offset="0%" stopColor="#91ad58" stopOpacity="0.26" />
                          <stop offset="100%" stopColor="#91ad58" stopOpacity="0.01" />
                        </linearGradient>
                      </defs>
                      {[20, 53, 86, 119, 152].map((y) => (
                        <line key={y} x1="0" x2="560" y1={y} y2={y} stroke="#e8ebe5" strokeWidth="1" strokeDasharray="3 4" />
                      ))}
                      <path d={areaPath} fill="url(#chartFill)" />
                      <path d={impPath} fill="none" stroke="#91ad58" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                      <path d={clkPath} fill="none" stroke="#273a32" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="5 5" opacity="0.82" />
                      {activePoint && (
                        <>
                          <line x1={activePoint.x} x2={activePoint.x} y1="16" y2="152" stroke="#cbd6c3" strokeWidth="1" />
                          <circle cx={activePoint.x} cy={activePoint.yImp} r="4.5" fill="#fff" stroke="#91ad58" strokeWidth="2.4" />
                          <circle cx={activePoint.x} cy={activePoint.yClk} r="3.8" fill="#fff" stroke="#273a32" strokeWidth="2" />
                        </>
                      )}
                      {chartData.map((point, index) => (
                        <rect
                          key={point.label}
                          x={index === 0 ? 0 : (chartData[index - 1].x + point.x) / 2}
                          y="0"
                          width={
                            index === 0
                              ? (chartData[1].x - point.x) / 2
                              : index === chartData.length - 1
                                ? 560 - (chartData[index - 1].x + point.x) / 2
                                : (chartData[index + 1].x - chartData[index - 1].x) / 2
                          }
                          height="158"
                          fill="transparent"
                          onMouseEnter={() => setHoveredIndex(index)}
                        />
                      ))}
                    </svg>
                    {activePoint && (
                      <div
                        className="chart-tooltip"
                        style={{
                          left: `${Math.min(Math.max((activePoint.x / 560) * 100, 18), 82)}%`,
                        }}
                      >
                        <b>{activePoint.label}</b>
                        <span>{activePoint.impressions.toLocaleString()} impressions</span>
                        <span>{activePoint.clicks.toLocaleString()} clicks</span>
                      </div>
                    )}
                  </div>
                </div>
                <div className="chart-x-labels">
                  <span>{chartData[0].label}</span>
                  <span>{chartData[Math.floor(chartData.length / 4)].label}</span>
                  <span>{chartData[Math.floor(chartData.length / 2)].label}</span>
                  <span>{chartData[Math.floor((chartData.length * 3) / 4)].label}</span>
                  <span>{chartData[chartData.length - 1].label}</span>
                </div>
              </div>

              <div className="opportunity-card">
                <div className="opportunity-head">
                  <div>
                    <b>Opportunities to review</b>
                    <span>Example signals surfaced from search data</span>
                  </div>
                  <span className="opportunity-count">03</span>
                </div>
                {previewOpportunities.map((item) => (
                  <button
                    type="button"
                    className="opportunity-row"
                    key={item.id}
                    onClick={() => setActiveTab("opportunities")}
                  >
                    <span className={`opportunity-icon ${item.color}`}>
                      <OpportunityGlyph kind={item.kind} />
                    </span>
                    <div className="opportunity-copy">
                      <b>{item.title}</b>
                      <span>{item.detail}</span>
                    </div>
                    <span className="opportunity-arrow">
                      <ChevronRightIcon />
                    </span>
                  </button>
                ))}
              </div>
            </>
          )}

          {activeTab === "performance" && (
            <div className="preview-panel">
              <div className="card-heading">
                <div>
                  <b>Top search queries</b>
                  <span>Illustrative query breakdown for {previewRangeLabels[range].toLowerCase()}</span>
                </div>
                <span className="opportunity-count">{previewQueries.length}</span>
              </div>
              <div className="preview-table-wrap">
                <table className="preview-table">
                  <thead>
                    <tr>
                      <th>Query</th>
                      <th className="num">Clicks</th>
                      <th className="num">Impr.</th>
                      <th className="num">CTR</th>
                      <th className="num">Pos.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewQueries.map((row) => (
                      <tr key={row.query}>
                        <td>{row.query}</td>
                        <td className="num">{row.clicks.toLocaleString()}</td>
                        <td className="num">{row.impressions.toLocaleString()}</td>
                        <td className="num">{row.ctr}</td>
                        <td className="num">
                          <span className={`pos-value ${row.tone}`}>
                            {row.position} ({row.delta})
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === "opportunities" && (
            <div className="preview-panel">
              <div className="card-heading">
                <div>
                  <b>Prioritized opportunities</b>
                  <span>Each signal links back to source metrics</span>
                </div>
                <span className="opportunity-count">03</span>
              </div>
              <div className="preview-opportunity-list">
                {previewOpportunities.map((item) => (
                  <div className="preview-opportunity-detail" key={item.id}>
                    <span className={`opportunity-icon ${item.color}`}>
                      <OpportunityGlyph kind={item.kind} />
                    </span>
                    <div className="preview-opportunity-body">
                      <b>{item.title}</b>
                      <small className="mono-target">{item.target}</small>
                      <span className="preview-opportunity-meta">{item.metric}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SectionEyebrow({ children }: { children: string }) {
  return (
    <div className="section-eyebrow">
      <span className="eyebrow-rule" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

function App() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [parallaxOffset, setParallaxOffset] = useState(0);
  const [heroTiltDeg, setHeroTiltDeg] = useState(6.5);
  const [headerScrolled, setHeaderScrolled] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    try {
      return localStorage.getItem("orgarank-theme") === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });
  const [rtl, setRtl] = useState<boolean>(() => {
    try {
      return localStorage.getItem("orgarank-rtl") === "1";
    } catch {
      return false;
    }
  });
  const [activeChapter, setActiveChapter] = useState<string>("top");
  const t = TRANSLATIONS[rtl ? "ar" : "en"];

  useGlobalSpotlight();
  useScrollChoreography();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.dir = rtl ? "rtl" : "ltr";
    document.documentElement.lang = rtl ? "ar" : "en";
    try {
      localStorage.setItem("orgarank-rtl", rtl ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [rtl]);

  useEffect(() => {
    const ids = ["top", "transform", "showcase", "signals", "method", "pricing", "faq"];
    const onScrollChapter = () => {
      const mid = window.scrollY + window.innerHeight * 0.35;
      let current = "top";
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.offsetTop <= mid) current = id;
      }
      setActiveChapter(current);
    };
    window.addEventListener("scroll", onScrollChapter, { passive: true });
    return () => window.removeEventListener("scroll", onScrollChapter);
  }, []);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    const handleScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const y = window.scrollY;
        const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        setHeaderScrolled(y > 24);
        setScrollProgress(Math.max(0, Math.min(1, y / maxScroll)));
        if (!prefersReduced) {
          setParallaxOffset(Math.min(y, 640) * 0.045);
          const tilt = Math.max(0, 6.5 - (Math.min(y, 420) / 420) * 6.5);
          setHeroTiltDeg(tilt);
        } else {
          setHeroTiltDeg(0);
        }
      });
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", handleScroll);
    };
  }, []);

  const sharedReportMatch = window.location.pathname.match(/^\/report\/([a-f0-9]{48})$/);
  if (sharedReportMatch) return <SharedReportPage token={sharedReportMatch[1]} />;
  if (window.location.pathname === "/login" || window.location.pathname === "/app") return <AuthPage />;

  return (
    <div className="site-shell" id="top">
      <header className={`site-header ${headerScrolled ? "is-scrolled" : ""}`}>
        <div
          className="scroll-progress-bar"
          style={{ transform: `scaleX(${scrollProgress})` }}
          aria-hidden="true"
        />
        <div className="container header-inner">
          <Brand />
          <nav className="main-nav" aria-label="Main navigation">
            <a href="#showcase">{t.navPlatform}</a>
            <a href="#signals">{t.navSignals}</a>
            <a href="#pricing">{t.navPricing}</a>
            <a href="#faq">{t.navFaq}</a>
          </nav>
          <div className="header-actions">
            <PWAInstallButton compact />
            <button
              type="button"
              className="rtl-toggle-btn"
              onClick={() => setRtl((curr) => !curr)}
              aria-label={rtl ? "Switch to English LTR" : "Switch to Arabic RTL"}
              title={rtl ? "English (LTR)" : "العربية (RTL)"}
            >
              {rtl ? "EN" : "AR"}
            </button>
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={(event) => {
                const next = theme === "dark" ? "light" : "dark";
                applyThemeWithWipe(next, event, setTheme);
              }}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={theme === "dark" ? "Light mode" : "Forest dark mode"}
            >
              {theme === "dark" ? <SunIcon /> : <MoonIcon />}
            </button>
            <MagneticButton strength={0.16}>
              <a className="button button-primary header-cta" href="/login">
                <span>{t.getStarted}</span>
                <ArrowIcon />
              </a>
            </MagneticButton>
            <button
              type="button"
              className="mobile-menu-toggle"
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              {mobileMenuOpen ? <CloseIcon /> : <MenuIcon />}
            </button>
          </div>
        </div>
        {mobileMenuOpen && (
          <nav className="mobile-drawer" aria-label="Mobile navigation">
            <a href="#showcase" onClick={() => setMobileMenuOpen(false)}>Platform</a>
            <a href="#signals" onClick={() => setMobileMenuOpen(false)}>Signals</a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)}>Pricing</a>
            <a href="#faq" onClick={() => setMobileMenuOpen(false)}>FAQ</a>
            <a className="button button-dark" href="/login" onClick={() => setMobileMenuOpen(false)}>
              <span>Open workspace</span>
              <ArrowIcon />
            </a>
          </nav>
        )}
      </header>

      <nav className="chapter-rail no-print" aria-label="Page chapters">
        {[
          { id: "top", label: "Intro" },
          { id: "showcase", label: "Platform" },
          { id: "signals", label: "Signals" },
          { id: "method", label: "Method" },
          { id: "pricing", label: "Pricing" },
          { id: "faq", label: "FAQ" },
        ].map((chapter) => (
          <a
            key={chapter.id}
            href={`#${chapter.id}`}
            className={`chapter-rail-dot ${activeChapter === chapter.id ? "is-active" : ""}`}
            aria-label={`Jump to ${chapter.label}`}
            title={chapter.label}
          >
            <span className="chapter-rail-label">{chapter.label}</span>
          </a>
        ))}
      </nav>

      <main>
        <section className="hero-section">
          <div className="hero-grid container">
            <div className="hero-copy">
              <div className="hero-kicker">
                <span className="kicker-mark">
                  <PulseIcon />
                </span>
                <span>{t.heroKicker}</span>
              </div>
              <h1>
                {t.heroTitleLead} <em>{t.heroTitleEm}</em>
              </h1>
              <p className="hero-lede">
                {t.heroLede}
              </p>
              <div className="hero-actions">
                <MagneticButton strength={0.18}>
                  <a className="button button-dark" href="#product-preview">
                    <span>{t.heroExplore}</span>
                    <ArrowIcon />
                  </a>
                </MagneticButton>
                <a className="text-link" href="#method">
                  <span>{t.heroMethod}</span>
                  <ArrowDownRightIcon />
                </a>
              </div>
              <div className="hero-proof">
                <span className="proof-check">
                  <ShieldCheckIcon />
                </span>
                <span>{t.heroProof}</span>
              </div>
            </div>

            <div
              className="hero-product hero-3d-stage"
              id="product-preview"
              style={{
                transform: `perspective(1200px) translate3d(0, ${(-parallaxOffset).toFixed(1)}px, 0) rotateX(${heroTiltDeg.toFixed(2)}deg)`,
              }}
            >
              <div className="hero-aurora" aria-hidden="true" />
              <div className="product-orbit orbit-one" aria-hidden="true" />
              <div className="product-orbit orbit-two" aria-hidden="true" />
              <DashboardPreview />
              <div className="floating-note">
                <span className="floating-icon">
                  <CompassIcon />
                </span>
                <span>
                  <b>Make the next move clear.</b>
                  <small>Every insight links to its source metrics.</small>
                </span>
              </div>
            </div>
          </div>

          <div className="hero-bottom container">
            <span className="hero-bottom-label">{t.heroBottomLabel}</span>
            <div className="hero-bottom-rule" />
            <span className="hero-bottom-detail">{t.heroBottomDetail}</span>
          </div>
        </section>

        <SignalMarquee />

        <section className="trust-strip" aria-label="Product principles">
          <div className="container trust-inner">
            <div className="trust-item">
              <span className="trust-icon">
                <SearchConsoleIcon />
              </span>
              <span>
                <b>{t.trust1Title}</b>
                <small>{t.trust1Sub}</small>
              </span>
            </div>
            <div className="trust-item">
              <span className="trust-icon">
                <PulseIcon />
              </span>
              <span>
                <b>{t.trust2Title}</b>
                <small>{t.trust2Sub}</small>
              </span>
            </div>
            <div className="trust-item">
              <span className="trust-icon">
                <CheckCircleIcon />
              </span>
              <span>
                <b>{t.trust3Title}</b>
                <small>{t.trust3Sub}</small>
              </span>
            </div>
          </div>
        </section>

        <BeforeAfterShowcase />

        <ProductTheater />

        <SignalExplorerBento />

        <section className="method-section section-pad" id="method">
          <div className="container method-layout">
            <div className="method-heading">
              <SectionEyebrow>A simple, traceable loop</SectionEyebrow>
              <h2>
                Better decisions start with <em>better context.</em>
              </h2>
              <p>OrgaRank is designed to help you move from a connected data source to a clear, reviewable action.</p>
            </div>

            <div className="method-steps">
              <div className="method-step">
                <span className="step-number">01</span>
                <div>
                  <h3>Connect your property</h3>
                  <p>Connect Google Search Console and Analytics with read-only access. Choose the properties you want to analyse.</p>
                </div>
                <span className="step-state">
                  <SearchConsoleIcon />
                  <span>Your data</span>
                </span>
              </div>
              <div className="method-step">
                <span className="step-number">02</span>
                <div>
                  <h3>Read the search picture</h3>
                  <p>Organize query and page performance across a clear date range, with data freshness visible.</p>
                </div>
                <span className="step-state">
                  <BarChartIcon />
                  <span>Real metrics</span>
                </span>
              </div>
              <div className="method-step">
                <span className="step-number">03</span>
                <div>
                  <h3>Prioritize what matters</h3>
                  <p>Surface changes and opportunities with the evidence and logic needed to evaluate them.</p>
                </div>
                <span className="step-state">
                  <CompassIcon />
                  <span>Clear action</span>
                </span>
              </div>
            </div>
          </div>
        </section>

        <PricingMatrix />

        <section className="principles-section section-pad" id="principles">
          <div className="container principles-panel">
            <div className="principles-copy">
              <SectionEyebrow>Built on trust, not estimates</SectionEyebrow>
              <h2>
                Clarity you can <em>trace back.</em>
              </h2>
              <p>
                Search decisions matter too much for black-box scores or made-up precision. OrgaRank is built around the data you authorize and the reasoning you can inspect.
              </p>
              <a className="principles-link" href="#top">
                <span>Back to the top</span>
                <ArrowUpIcon />
              </a>
            </div>
            <div className="principle-list">
              <div>
                <span className="principle-icon">
                  <LayersIcon />
                </span>
                <span>
                  <b>Evidence first</b>
                  <small>Every insight points directly to its source metrics and date range.</small>
                </span>
              </div>
              <div>
                <span className="principle-icon">
                  <ShieldCheckIcon />
                </span>
                <span>
                  <b>No borrowed certainty</b>
                  <small>No invented keyword volumes, competitor rankings or fabricated claims.</small>
                </span>
              </div>
              <div>
                <span className="principle-icon">
                  <CompassIcon />
                </span>
                <span>
                  <b>Designed for useful work</b>
                  <small>Priorities help teams decide what to inspect and improve first.</small>
                </span>
              </div>
            </div>
          </div>
        </section>

        <EditorialFaq />

        <section className="closing-section">
          <div className="container closing-inner">
            <div className="closing-mark">
              <Brand compact />
            </div>
            <div>
              <span className="closing-eyebrow">{t.closingEyebrow}</span>
              <h2>
                {t.closingTitleLead} <em>{t.closingTitleEm}</em>
              </h2>
            </div>
            <a className="button button-light" href="/login">
              <span>{t.closingCta}</span>
              <ArrowIcon />
            </a>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container">
          <div className="footer-grid">
            <div className="footer-brand-col">
              <Brand />
              <p>
                Independent organic search intelligence built on your verified Search Console and Analytics 4 data.
              </p>
            </div>

            <div className="footer-col">
              <b>Product</b>
              <a href="#transform">Raw to priority</a>
              <a href="#showcase">Product showcase</a>
              <a href="#signals">Signal library</a>
              <a href="/pricing.html">Pricing & plans</a>
              <a href="#pricing">Plan entitlements</a>
            </div>

            <div className="footer-col">
              <b>Approach</b>
              <a href="#method">How it works</a>
              <a href="#principles">Evidence principles</a>
              <a href="#faq">Common questions</a>
              <a href="/login">Open workspace</a>
            </div>

            <div className="footer-col">
              <b>Account &amp; Legal</b>
              <a href="/login">Sign in with Google</a>
              <a href="/pricing.html">Pricing</a>
              <a href="/terms.html">Terms of Service</a>
              <a href="/privacy.html">Privacy Policy</a>
              <a href="/refunds.html">Refund Policy</a>
              <a href="https://orgarank.tech">orgarank.tech</a>
            </div>
          </div>

          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} OrgaRank. All rights reserved.</span>
            <span>Read-only Google API access · No fabricated SEO metrics</span>
          </div>
        </div>
      </footer>
    </div>
  );
}

export default App;

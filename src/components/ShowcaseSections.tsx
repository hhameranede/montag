import { useEffect, useRef, useState } from "react";
import {
  AlertTriangleIcon,
  ArrowIcon,
  BarChartIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  CompassIcon,
  FileSearchIcon,
  LayersIcon,
  PulseIcon,
  ShieldCheckIcon,
  TargetIcon,
  TrendingDownIcon,
  TrendingUpIcon,
} from "./Brand";
import {
  comparisonSeries,
  faqItems,
  pricingMatrixRows,
  rawSpreadsheetRows,
  scatterPoints,
  signalExplorerItems,
  theaterAudit,
  theaterCannibalization,
  type ScatterPoint,
} from "../data/preview";

function SectionHeading({
  eyebrow,
  title,
  accent,
  description,
}: {
  eyebrow: string;
  title: string;
  accent: string;
  description: string;
}) {
  return (
    <div className="section-intro">
      <div>
        <div className="section-eyebrow">
          <span className="eyebrow-rule" aria-hidden="true" />
          <span>{eyebrow}</span>
        </div>
        <h2>
          {title} <em>{accent}</em>
        </h2>
      </div>
      <p>{description}</p>
    </div>
  );
}

export function AnimatedMetricValue({
  value,
  decimals = 0,
  suffix = "",
}: {
  value: number;
  decimals?: number;
  suffix?: string;
}) {
  const [display, setDisplay] = useState(value);
  const previousRef = useRef(value);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      setDisplay(value);
      previousRef.current = value;
      return;
    }

    const from = previousRef.current;
    const to = value;
    if (from === to) return;

    const start = performance.now();
    const duration = 360;
    let frame = 0;

    function tick(now: number) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - progress) ** 3;
      setDisplay(from + (to - from) * eased);
      if (progress < 1) {
        frame = requestAnimationFrame(tick);
      } else {
        previousRef.current = to;
      }
    }

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  const formatted =
    decimals > 0
      ? display.toFixed(decimals)
      : Math.round(display).toLocaleString();

  return (
    <>
      {formatted}
      {suffix}
    </>
  );
}

export function BeforeAfterShowcase() {
  const [split, setSplit] = useState(52);
  const [dragging, setDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  function updateFromClientX(clientX: number) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplit(Math.min(86, Math.max(14, pct)));
  }

  useEffect(() => {
    if (!dragging) return;
    const onMove = (event: MouseEvent) => updateFromClientX(event.clientX);
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches[0]) updateFromClientX(event.touches[0].clientX);
    };
    const onUp = () => setDragging(false);

    window.addEventListener("mousemove", onMove);
    window.addEventListener("touchmove", onTouchMove);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchend", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("touchend", onUp);
    };
  }, [dragging]);

  return (
    <section className="ba-section section-pad" id="transform">
      <div className="container">
        <SectionHeading
          eyebrow="Signal clarity"
          title="Raw exports in,"
          accent="priorities out."
          description="Drag the handle to compare a raw Search Console spreadsheet export against the same signals structured inside OrgaRank."
        />

        <div className="ba-shell">
          <div className="ba-toolbar">
            <span>Raw spreadsheet export</span>
            <span className="ba-toolbar-note">Illustrative sample · Drag divider to compare</span>
            <span className="ba-toolbar-accent">OrgaRank workspace</span>
          </div>

          <div
            className="ba-stage"
            ref={containerRef}
            onMouseDown={(event) => {
              setDragging(true);
              updateFromClientX(event.clientX);
            }}
          >
            {/* Base layer: OrgaRank structured view */}
            <div className="ba-layer ba-after">
              <div className="ba-after-grid">
                <article className="ba-priority-card is-lead">
                  <div className="ba-card-head">
                    <span className="ba-icon green"><TrendingUpIcon /></span>
                    <div>
                      <b>Review title &amp; snippet CTR</b>
                      <small>/guides/organic-search-checklist</small>
                    </div>
                    <span className="ba-rank">High priority</span>
                  </div>
                  <p>Earns strong impressions on page one while clicking below your property average.</p>
                  <div className="ba-evidence-line">
                    <span>4,812 impr.</span>
                    <span>·</span>
                    <span>1.41% CTR</span>
                    <span>·</span>
                    <span>Pos 9.8</span>
                  </div>
                </article>

                <article className="ba-priority-card">
                  <div className="ba-card-head">
                    <span className="ba-icon orange"><TrendingDownIcon /></span>
                    <div>
                      <b>Investigate recent visibility shift</b>
                      <small>/blog/site-speed-metrics</small>
                    </div>
                    <span className="ba-rank warm">Review</span>
                  </div>
                  <div className="ba-evidence-line">
                    <span>3,290 impr.</span>
                    <span>·</span>
                    <span>2.67% CTR</span>
                    <span>·</span>
                    <span>Pos 12.4</span>
                  </div>
                </article>

                <article className="ba-priority-card">
                  <div className="ba-card-head">
                    <span className="ba-icon blue"><TargetIcon /></span>
                    <div>
                      <b>Strengthen near-page-one guide</b>
                      <small>/resources/technical-seo-audit</small>
                    </div>
                    <span className="ba-rank muted">Next up</span>
                  </div>
                  <div className="ba-evidence-line">
                    <span>2,940 impr.</span>
                    <span>·</span>
                    <span>2.18% CTR</span>
                    <span>·</span>
                    <span>Pos 11.1</span>
                  </div>
                </article>
              </div>
            </div>

            {/* Clipped top layer: Raw chaotic spreadsheet */}
            <div
              className="ba-layer ba-before"
              style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
            >
              <div className="ba-raw-wrap">
                <div className="ba-raw-head">
                  <span>export_pages_last28d_final_v2.csv</span>
                  <span>Unranked · 6 of 1,420 rows</span>
                </div>
                <table className="ba-raw-table">
                  <thead>
                    <tr>
                      <th>Landing page URL</th>
                      <th>Clicks</th>
                      <th>Impr.</th>
                      <th>CTR</th>
                      <th>Pos.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rawSpreadsheetRows.map((row) => (
                      <tr key={row[0]}>
                        <td>{row[0]}</td>
                        <td>{row[1]}</td>
                        <td>{row[2]}</td>
                        <td>{row[3]}</td>
                        <td>{row[4]}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Handle */}
            <div className="ba-divider" style={{ left: `${split}%` }} aria-hidden="true">
              <div className="ba-handle">
                <span />
                <span />
              </div>
            </div>

            <input
              type="range"
              min={14}
              max={86}
              value={Math.round(split)}
              onChange={(event) => setSplit(Number(event.target.value))}
              aria-label="Compare raw spreadsheet export with structured OrgaRank view"
              className="ba-range-input"
            />
          </div>
        </div>
      </div>
    </section>
  );
}

function OpportunityScatterSvg() {
  const [hovered, setHovered] = useState<ScatterPoint | null>(null);
  const xFor = (pos: number) => 42 + ((pos - 1) / 19) * 518;
  const yFor = (ctr: number) => 210 - (ctr / 9) * 176;

  return (
    <div className="theater-viz-box">
      <div className="theater-viz-head">
        <div>
          <b>Opportunity matrix</b>
          <span>Position vs. CTR · bubble size reflects impressions</span>
        </div>
        <div className="theater-legend">
          <span><i className="dot-olive" /> Striking distance</span>
          <span><i className="dot-forest" /> Top performers</span>
        </div>
      </div>

      <div className="scatter-canvas">
        <svg viewBox="0 0 600 248" role="img" aria-label="Scatter plot mapping query position against click-through rate">
          {/* Striking distance highlight zone */}
          <rect
            x={xFor(4)}
            y={yFor(3.8)}
            width={xFor(14) - xFor(4)}
            height={yFor(0.2) - yFor(3.8)}
            rx="10"
            fill="#eef3e5"
            stroke="#c5d6b1"
            strokeDasharray="4 4"
          />
          <text x={xFor(4.4)} y={yFor(3.25)} fill="#526b3d" fontSize="10.5" fontWeight="600">
            Striking distance zone
          </text>

          {/* Gridlines */}
          {[2, 4, 6, 8].map((ctr) => (
            <g key={ctr}>
              <line x1="42" x2="560" y1={yFor(ctr)} y2={yFor(ctr)} stroke="#e6ebe1" strokeDasharray="3 4" />
              <text x="32" y={yFor(ctr) + 3.5} textAnchor="end" fill="#89948b" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                {ctr}%
              </text>
            </g>
          ))}
          {[1, 5, 10, 15, 20].map((pos) => (
            <text key={pos} x={xFor(pos)} y="232" textAnchor="middle" fill="#89948b" fontSize="10" fontFamily="IBM Plex Mono, monospace">
              #{pos}
            </text>
          ))}

          {/* Points */}
          {scatterPoints.map((pt) => {
            const radius = 5 + (pt.impressions / 5800) * 10;
            const fill = pt.zone === "striking" ? "#91ad58" : pt.zone === "win" ? "#20372d" : "#8aa4bf";
            const isSelected = hovered?.id === pt.id;
            return (
              <circle
                key={pt.id}
                cx={xFor(pt.position)}
                cy={yFor(pt.ctr)}
                r={isSelected ? radius + 2.5 : radius}
                fill={fill}
                fillOpacity={isSelected ? 0.95 : 0.78}
                stroke="#ffffff"
                strokeWidth={isSelected ? 2.5 : 1.5}
                className="scatter-node"
                onMouseEnter={() => setHovered(pt)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
        </svg>

        {hovered && (
          <div
            className="scatter-tooltip"
            style={{
              left: `${Math.min(Math.max((xFor(hovered.position) / 600) * 100, 18), 82)}%`,
              top: `${Math.max((yFor(hovered.ctr) / 248) * 100 - 12, 8)}%`,
            }}
          >
            <b>{hovered.query}</b>
            <span>Pos #{hovered.position.toFixed(1)} · {hovered.ctr.toFixed(1)}% CTR</span>
            <span>{hovered.impressions.toLocaleString()} impr. · {hovered.clicks.toLocaleString()} clicks</span>
          </div>
        )}
      </div>
    </div>
  );
}

function ComparisonOverlaySvg() {
  const xFor = (i: number) => 42 + (i / (comparisonSeries.labels.length - 1)) * 518;
  const yFor = (val: number) => 196 - ((val - 220) / 270) * 160;
  const prevPoints = comparisonSeries.previous.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(" ");
  const currPoints = comparisonSeries.current.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`).join(" ");
  const gapPoly = [
    ...comparisonSeries.previous.map((v, i) => `${xFor(i).toFixed(1)},${yFor(v).toFixed(1)}`),
    ...[...comparisonSeries.current].reverse().map((v, i) => {
      const idx = comparisonSeries.current.length - 1 - i;
      return `${xFor(idx).toFixed(1)},${yFor(v).toFixed(1)}`;
    }),
  ].join(" ");

  return (
    <div className="theater-viz-box">
      <div className="theater-viz-head">
        <div>
          <b>Period-over-period comparison</b>
          <span>Shaded gap highlights declining organic impressions</span>
        </div>
        <div className="theater-legend">
          <span><i className="dot-forest" /> Previous 28d</span>
          <span><i className="dot-amber" /> Current 28d</span>
        </div>
      </div>

      <svg className="overlay-svg" viewBox="0 0 600 232" role="img" aria-label="Comparison chart showing previous versus current 28-day impressions">
        {[260, 340, 420, 480].map((v) => (
          <g key={v}>
            <line x1="42" x2="560" y1={yFor(v)} y2={yFor(v)} stroke="#e6ebe1" strokeDasharray="3 4" />
            <text x="34" y={yFor(v) + 3.5} textAnchor="end" fill="#89948b" fontSize="10" fontFamily="IBM Plex Mono, monospace">
              {v}
            </text>
          </g>
        ))}
        <polygon points={gapPoly} fill="#f7ece4" opacity="0.72" />
        <polyline points={prevPoints} fill="none" stroke="#20372d" strokeWidth="2.3" strokeDasharray="5 5" strokeLinecap="round" strokeLinejoin="round" />
        <polyline points={currPoints} fill="none" stroke="#a36550" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        {comparisonSeries.labels.map((lbl, i) => (
          <text key={lbl} x={xFor(i)} y="218" textAnchor="middle" fill="#89948b" fontSize="10" fontFamily="IBM Plex Mono, monospace">
            {lbl}
          </text>
        ))}
      </svg>

      <div className="decay-summary-strip">
        <div>
          <small>Previous window</small>
          <b>2,965 impr.</b>
        </div>
        <div>
          <small>Current window</small>
          <b>2,404 impr.</b>
        </div>
        <div>
          <small>Net change</small>
          <b className="tone-negative">-18.9%</b>
        </div>
      </div>
    </div>
  );
}

function SitemapDonutSvg() {
  const total = theaterAudit.submitted;
  const r = 56;
  const c = 2 * Math.PI * r;
  const indexedDash = (theaterAudit.indexed / total) * c;
  const pendingDash = (theaterAudit.pending / total) * c;
  const excludedDash = (theaterAudit.excluded / total) * c;
  const coveragePct = Math.round((theaterAudit.indexed / total) * 100);

  return (
    <div className="theater-audit-layout">
      <div className="donut-card">
        <svg viewBox="0 0 156 156" className="donut-svg" role="img" aria-label="Sitemap indexing breakdown donut chart">
          <circle cx="78" cy="78" r={r} fill="none" stroke="#edf0eb" strokeWidth="14" />
          <circle
            cx="78"
            cy="78"
            r={r}
            fill="none"
            stroke="#20372d"
            strokeWidth="14"
            strokeDasharray={`${indexedDash} ${c}`}
            transform="rotate(-90 78 78)"
            strokeLinecap="butt"
          />
          <circle
            cx="78"
            cy="78"
            r={r}
            fill="none"
            stroke="#c6a65c"
            strokeWidth="14"
            strokeDasharray={`${pendingDash} ${c}`}
            strokeDashoffset={-indexedDash}
            transform="rotate(-90 78 78)"
          />
          <circle
            cx="78"
            cy="78"
            r={r}
            fill="none"
            stroke="#a36550"
            strokeWidth="14"
            strokeDasharray={`${excludedDash} ${c}`}
            strokeDashoffset={-(indexedDash + pendingDash)}
            transform="rotate(-90 78 78)"
          />
          <text x="78" y="75" textAnchor="middle" fill="#1b2822" fontSize="24" fontWeight="600" fontFamily="IBM Plex Mono, monospace">
            {coveragePct}%
          </text>
          <text x="78" y="94" textAnchor="middle" fill="#78847c" fontSize="10.5" fontWeight="500">
            Indexed
          </text>
        </svg>

        <div className="donut-legend">
          <div><i className="dot-forest" /><span>Indexed</span><b>{theaterAudit.indexed}</b></div>
          <div><i className="dot-amber-gold" /><span>Pending</span><b>{theaterAudit.pending}</b></div>
          <div><i className="dot-amber" /><span>Excluded</span><b>{theaterAudit.excluded}</b></div>
        </div>
      </div>

      <div className="audit-findings-preview">
        {theaterAudit.findings.map((finding) => (
          <article key={finding.title} className="audit-finding-row">
            <span className={`audit-icon-box ${finding.severity}`}>
              {finding.severity === "high" ? <AlertTriangleIcon /> : finding.severity === "medium" ? <FileSearchIcon /> : <PulseIcon />}
            </span>
            <div>
              <div className="audit-row-top">
                <b>{finding.title}</b>
                <span className={`audit-severity-text ${finding.severity}`}>{finding.severity}</span>
              </div>
              <small className="mono-target">{finding.target}</small>
              <p>{finding.note}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

type TheaterTab = "matrix" | "cannibalization" | "decay" | "audit";

const theaterTabs: Array<{ id: TheaterTab; label: string; icon: typeof TargetIcon }> = [
  { id: "matrix", label: "Opportunity matrix", icon: TargetIcon },
  { id: "cannibalization", label: "Cannibalization", icon: LayersIcon },
  { id: "decay", label: "Content decay", icon: TrendingDownIcon },
  { id: "audit", label: "Technical audit", icon: ShieldCheckIcon },
];

export function ProductTheater() {
  const [active, setActive] = useState<TheaterTab>("matrix");
  const activeIdx = theaterTabs.findIndex((tab) => tab.id === active);

  return (
    <section className="theater-section section-pad" id="showcase">
      <div className="container">
        <SectionHeading
          eyebrow="Product showcase"
          title="Every module built around"
          accent="explainable evidence."
          description="Explore four core analysis views powered by Search Console and Analytics 4 data — each showing the reasoning behind its findings."
        />

        <div className="theater-frame">
          <div className="theater-tabs" role="tablist" aria-label="Product showcase views">
            <div
              className="theater-tab-indicator"
              style={{
                width: `${100 / theaterTabs.length}%`,
                transform: `translateX(${activeIdx * 100}%)`,
              }}
              aria-hidden="true"
            />
            {theaterTabs.map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active === tab.id}
                  className={`theater-tab ${active === tab.id ? "is-active" : ""}`}
                  onClick={() => setActive(tab.id)}
                >
                  <Icon />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <div className="theater-stage">
            <div className="theater-meta-bar">
              <span>Illustrative sample interface</span>
              <span>·</span>
              <span>Not live customer data</span>
            </div>

            {active === "matrix" && <OpportunityScatterSvg />}

            {active === "cannibalization" && (
              <div className="theater-cannib-grid">
                {theaterCannibalization.map((item) => (
                  <article className="theater-cannib-card" key={item.query}>
                    <div className="theater-cannib-top">
                      <b>{item.query}</b>
                      <span className={`cannib-label ${item.signal === "Review first" ? "high" : ""}`}>{item.signal}</span>
                    </div>
                    <p>{item.reason}</p>
                    <div className="cannib-bars">
                      {item.pages.map((page) => (
                        <div className="cannib-page" key={page.url}>
                          <div className="cannib-page-head">
                            <span className="mono-target">{page.url}</span>
                            <small>{page.impressions} impr. · pos {page.pos}</small>
                          </div>
                          <div className="cannib-track">
                            <span style={{ width: `${page.share}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            )}

            {active === "decay" && <ComparisonOverlaySvg />}
            {active === "audit" && <SitemapDonutSvg />}
          </div>
        </div>
      </div>
    </section>
  );
}

export function SignalExplorerBento() {
  const [selectedId, setSelectedId] = useState(signalExplorerItems[0].id);

  return (
    <section className="bento-section section-pad" id="signals">
      <div className="container">
        <SectionHeading
          eyebrow="Signal library"
          title="Six focused lenses for"
          accent="organic growth."
          description="Select any signal below to inspect what evidence it checks and what practical action it recommends."
        />

        <div className="signal-bento-grid">
          {signalExplorerItems.map((item) => {
            const isSelected = selectedId === item.id;
            return (
              <button
                type="button"
                key={item.id}
                onClick={() => setSelectedId(item.id)}
                className={`signal-bento-card ${item.span === "wide" ? "is-wide" : ""} ${isSelected ? "is-selected" : ""}`}
              >
                <div className="bento-card-top">
                  <span>{item.kicker}</span>
                  <span className="bento-metric-pair">
                    {item.metricLabel} · <b>{item.metricValue}</b>
                  </span>
                </div>
                <h3>{item.title}</h3>
                <p>{item.summary}</p>
                <div className={`bento-evidence ${isSelected ? "is-open" : ""}`}>
                  <div className="bento-evidence-row">
                    <BarChartIcon />
                    <span>{item.evidenceExample}</span>
                  </div>
                  <div className="bento-evidence-row action">
                    <CompassIcon />
                    <span>{item.nextStep}</span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function PricingMatrix() {
  return (
    <section className="pricing-section section-pad" id="pricing">
      <div className="container">
        <SectionHeading
          eyebrow="Plan entitlements"
          title="Transparent limits enforced"
          accent="by the API."
          description="Every reporting window, row limit, and inspection allowance maps directly to the server-side entitlement rules."
        />

        <div className="pricing-matrix-wrap">
          <table className="pricing-matrix">
            <thead>
              <tr>
                <th className="matrix-feature-col">Capability</th>
                <th>
                  <b>Free</b>
                  <small>Core visibility</small>
                </th>
                <th className="is-highlighted">
                  <b>Developer</b>
                  <small>Deeper diagnostics</small>
                </th>
                <th>
                  <b>Pro</b>
                  <small>Full 16-month scale</small>
                </th>
              </tr>
            </thead>
            <tbody>
              {pricingMatrixRows.map((row) => (
                <tr key={row.label}>
                  <td className="matrix-feature-col">{row.label}</td>
                  {(["free", "developer", "pro"] as const).map((tier) => {
                    const value = row[tier];
                    return (
                      <td key={tier} className={tier === "developer" ? "is-highlighted" : ""}>
                        {typeof value === "boolean" ? (
                          value ? (
                            <span className="matrix-check" aria-label="Included">
                              <CheckIcon />
                            </span>
                          ) : (
                            <span className="matrix-dash" aria-label="Not included">—</span>
                          )
                        ) : (
                          <span className="matrix-value">{value}</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="pricing-foot">
          <span>Paid plans require a verified subscription grant; there is no client-side plan switch in this build.</span>
          <a className="button button-dark" href="/login">
            <span>Start with Free workspace</span>
            <ArrowIcon />
          </a>
        </div>
      </div>
    </section>
  );
}

export function EditorialFaq() {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section className="faq-section section-pad" id="faq">
      <div className="container faq-layout">
        <div className="faq-intro">
          <div className="section-eyebrow">
            <span className="eyebrow-rule" aria-hidden="true" />
            <span>Common questions</span>
          </div>
          <h2>
            Security &amp; clarity,<br />
            <em>answered plainly.</em>
          </h2>
          <p>Straight answers about how OrgaRank handles Google permissions, sample data, and account controls.</p>
        </div>

        <div className="faq-list">
          {faqItems.map((item, index) => {
            const isOpen = openIndex === index;
            return (
              <div className={`faq-item ${isOpen ? "is-open" : ""}`} key={item.question}>
                <button
                  type="button"
                  className="faq-trigger"
                  aria-expanded={isOpen}
                  onClick={() => setOpenIndex(isOpen ? null : index)}
                >
                  <span>{item.question}</span>
                  <ChevronDownIcon className={`faq-chevron ${isOpen ? "open" : ""}`} />
                </button>
                {isOpen && (
                  <div className="faq-answer">
                    <CheckCircleIcon />
                    <p>{item.answer}</p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

import { DownloadIcon, FolderTreeIcon, TagIcon } from "./Brand";
import { EmptyStateIllustration } from "./WorkspaceVisuals";
import type { ContentGroupRow, KeywordClusterRow } from "../lib/content-groups.js";
import { buildCsv } from "../lib/report-export.js";

function downloadRowsCsv(filename: string, rows: Array<Record<string, unknown>>, columns: Array<{ key: string; label: string }>) {
  if (!rows.length) return;
  const csv = buildCsv(rows, columns);
  const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(objectUrl);
}

export function ClustersGroupsPanel({
  hasReport,
  contentGroups,
  keywordClusters,
}: {
  hasReport: boolean;
  contentGroups: ContentGroupRow[];
  keywordClusters: KeywordClusterRow[];
}) {
  if (!hasReport) {
    return (
      <section className="app-panel">
        <div className="annotation-empty">
          <EmptyStateIllustration variant="clusters" />
          <p>Load a live Search Console + GA4 report from Overview to group landing pages by directory and cluster queries by topic.</p>
        </div>
      </section>
    );
  }

  return (
    <div className="app-section-stack">
      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b><FolderTreeIcon /> Content groups (by directory)</b>
            <span>Compare search demand, CTR, sessions, and conversions across top-level sections of your site.</span>
          </div>
          <button
            type="button"
            className="report-export-button"
            disabled={!contentGroups.length}
            onClick={() => downloadRowsCsv(
              "orgarank-content-groups.csv",
              contentGroups.map((row) => ({
                group: row.group,
                pageCount: row.pageCount,
                clicks: row.clicks,
                impressions: row.impressions,
                ctr: row.ctr,
                averagePosition: row.averagePosition,
                sessions: row.sessions ?? "",
                conversions: row.conversions ?? "",
              })),
              [
                { key: "group", label: "Directory" },
                { key: "pageCount", label: "Pages" },
                { key: "clicks", label: "Clicks" },
                { key: "impressions", label: "Impressions" },
                { key: "ctr", label: "CTR" },
                { key: "averagePosition", label: "Avg Position" },
                { key: "sessions", label: "Sessions" },
                { key: "conversions", label: "Conversions" },
              ],
            )}
          >
            <DownloadIcon />
            <span>Export CSV</span>
          </button>
        </div>

        {!contentGroups.length ? (
          <p className="inline-loading">No landing page URLs were returned for this period.</p>
        ) : (
          <div className="integration-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Directory</th>
                  <th className="num">Pages</th>
                  <th className="num">Clicks</th>
                  <th className="num">Impressions</th>
                  <th className="num">CTR</th>
                  <th className="num">Avg pos</th>
                  <th className="num">Sessions</th>
                  <th className="num">Conv.</th>
                </tr>
              </thead>
              <tbody>
                {contentGroups.map((row) => (
                  <tr key={row.group}>
                    <td><span className="mono-target">{row.group}</span></td>
                    <td className="num">{row.pageCount}</td>
                    <td className="num">{row.clicks.toLocaleString()}</td>
                    <td className="num">{row.impressions.toLocaleString()}</td>
                    <td className="num">{(row.ctr * 100).toFixed(1)}%</td>
                    <td className="num">{row.averagePosition.toFixed(1)}</td>
                    <td className="num">{row.sessions !== null ? row.sessions.toLocaleString() : "—"}</td>
                    <td className="num">{row.conversions !== null ? row.conversions.toLocaleString() : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b><TagIcon /> Keyword topic clusters</b>
            <span>Deterministic grouping of search queries by shared topic keywords to spot content pillars and gaps.</span>
          </div>
          <button
            type="button"
            className="report-export-button"
            disabled={!keywordClusters.length}
            onClick={() => downloadRowsCsv(
              "orgarank-keyword-clusters.csv",
              keywordClusters.map((row) => ({
                topic: row.topic,
                queryCount: row.queryCount,
                clicks: row.clicks,
                impressions: row.impressions,
                ctr: row.ctr,
                averagePosition: row.averagePosition,
                examples: row.examples.join(" | "),
              })),
              [
                { key: "topic", label: "Topic" },
                { key: "queryCount", label: "Queries" },
                { key: "clicks", label: "Clicks" },
                { key: "impressions", label: "Impressions" },
                { key: "ctr", label: "CTR" },
                { key: "averagePosition", label: "Avg Position" },
                { key: "examples", label: "Example queries" },
              ],
            )}
          >
            <DownloadIcon />
            <span>Export CSV</span>
          </button>
        </div>

        {!keywordClusters.length ? (
          <p className="inline-loading">No query rows were returned for this period.</p>
        ) : (
          <div className="cluster-grid">
            {keywordClusters.map((cluster) => (
              <article className="cluster-card" key={cluster.topic}>
                <div className="cluster-card-head">
                  <b>{cluster.topic}</b>
                  <span className="mono-target">{cluster.queryCount} {cluster.queryCount === 1 ? "query" : "queries"}</span>
                </div>
                <div className="cluster-metrics">
                  <span>{cluster.impressions.toLocaleString()} impr.</span>
                  <span>·</span>
                  <span>{cluster.clicks.toLocaleString()} clicks</span>
                  <span>·</span>
                  <span>{(cluster.ctr * 100).toFixed(1)}% CTR</span>
                  <span>·</span>
                  <span>Pos {cluster.averagePosition.toFixed(1)}</span>
                </div>
                <div className="cluster-examples">
                  {cluster.examples.map((ex) => (
                    <small key={ex}>{ex}</small>
                  ))}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

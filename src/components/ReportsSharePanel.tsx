import { useState, type FormEvent } from "react";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  ExternalLinkIcon,
  LinkIcon,
  PrinterIcon,
  TrashIcon,
} from "./Brand";

export type ShareLinkItem = {
  id: string;
  title: string;
  siteLabel: string;
  dateRangeLabel: string;
  createdAt: string;
  expiresAt: string;
};

export function ReportsSharePanel({
  shares,
  hasReport,
  selectedSite,
  dateRangeLabel,
  creating,
  error,
  latestUrl,
  onCreateShare,
  onRevokeShare,
}: {
  shares: ShareLinkItem[];
  hasReport: boolean;
  selectedSite: string;
  dateRangeLabel: string;
  creating: boolean;
  error: string;
  latestUrl: string;
  onCreateShare: (payload: { title: string; expiresDays: number }) => Promise<void>;
  onRevokeShare: (id: string) => Promise<void>;
}) {
  const [title, setTitle] = useState(selectedSite ? `${selectedSite} — Organic Search Report` : "Organic Search Report");
  const [expiresDays, setExpiresDays] = useState(30);
  const [copied, setCopied] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!hasReport) return;
    await onCreateShare({ title: title.trim() || "Organic Search Report", expiresDays });
  }

  async function handleCopy() {
    if (!latestUrl) return;
    try {
      await navigator.clipboard.writeText(latestUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="app-section-stack">
      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b><LinkIcon /> Create shareable client report</b>
            <span>Publish a read-only snapshot with an expiring link and built-in PDF print layout.</span>
          </div>
          <button
            type="button"
            className="report-export-button no-print"
            onClick={() => window.print()}
            disabled={!hasReport}
          >
            <PrinterIcon />
            <span>Print / Save PDF</span>
          </button>
        </div>

        {!hasReport ? (
          <div className="annotation-empty">
            <AlertTriangleIcon />
            <p>Your workspace report loads automatically after Google setup. Once it is ready, you can print a PDF or create a read-only share link here.</p>
          </div>
        ) : (
          <form className="annotation-form" onSubmit={handleSubmit}>
            <div className="annotation-form-grid">
              <label>
                <span>Report title</span>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
              <label>
                <span>Link expiration</span>
                <div className="select-wrap">
                  <select
                    value={expiresDays}
                    onChange={(event) => setExpiresDays(Number(event.target.value))}
                  >
                    <option value={7}>Expires in 7 days</option>
                    <option value={30}>Expires in 30 days</option>
                    <option value={90}>Expires in 90 days</option>
                  </select>
                  <ChevronDownIcon className="select-chevron" />
                </div>
              </label>
            </div>

            <div className="share-context-line">
              <span>Snapshot: <b>{selectedSite}</b> · {dateRangeLabel}</span>
            </div>

            {error && (
              <p className="integration-error auth-inline-alert" role="alert">
                <AlertTriangleIcon />
                <span>{error}</span>
              </p>
            )}

            <div className="annotation-form-actions">
              <button className="button button-dark" type="submit" disabled={creating}>
                <LinkIcon />
                <span>{creating ? "Creating link…" : "Create read-only share link"}</span>
              </button>
            </div>
          </form>
        )}

        {latestUrl && (
          <div className="share-created-box" role="status">
            <div className="share-created-head">
              <CheckCircleIcon />
              <b>One-time share URL ready</b>
            </div>
            <p>Copy this link now — for security, only its cryptographic hash is stored on the server.</p>
            <div className="share-url-row">
              <input type="text" readOnly value={latestUrl} aria-label="Generated shareable report URL" />
              <button type="button" className={`auth-secondary copy-morph-btn ${copied ? "is-copied" : ""}`} onClick={handleCopy}>
                <span className="copy-morph-icon">{copied ? <CheckIcon /> : <CopyIcon />}</span>
                <span>{copied ? "Copied" : "Copy link"}</span>
              </button>
              <a className="auth-secondary" href={latestUrl} target="_blank" rel="noreferrer">
                <ExternalLinkIcon />
                <span>Open</span>
              </a>
            </div>
          </div>
        )}
      </section>

      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b>Active shared links</b>
            <span>Revoke any link immediately to block further access.</span>
          </div>
          <span>{shares.length} active</span>
        </div>

        {!shares.length ? (
          <p className="inline-loading">No active shared report links yet.</p>
        ) : (
          <div className="share-links-list">
            {shares.map((item) => (
              <div className="share-link-row" key={item.id}>
                <div>
                  <b>{item.title}</b>
                  <small className="mono-target">
                    {item.siteLabel} · {item.dateRangeLabel}
                  </small>
                  <small>Expires {new Date(item.expiresAt).toLocaleDateString()}</small>
                </div>
                <button
                  type="button"
                  className="annotation-delete-btn"
                  aria-label={`Revoke ${item.title}`}
                  onClick={() => onRevokeShare(item.id)}
                >
                  <TrashIcon />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

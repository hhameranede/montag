import { useEffect, useState } from "react";
import { Brand, LockIcon } from "./Brand";

type PortalData = {
  slug: string;
  title: string;
  siteLabel: string;
  brandName: string;
  accentColor: string;
  requiresPassword: boolean;
  unlocked: boolean;
  snapshot?: {
    clicks?: number;
    impressions?: number;
    ctr?: number;
    position?: number;
    notes?: string;
  };
  expiresAt?: string | null;
};

export function ClientPortalPage({ slug }: { slug: string }) {
  const [data, setData] = useState<PortalData | null>(null);
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch(`/api/portal/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const body = (await res.json()) as PortalData & { message?: string };
        if (!res.ok) throw new Error(body.message || "Portal not found.");
        setData(body);
      })
      .catch((err: Error) => setError(err.message));
  }, [slug]);

  async function unlock(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch(`/api/portal/${encodeURIComponent(slug)}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const body = (await res.json()) as PortalData & { message?: string };
      if (!res.ok) {
        setError(body.message || "Incorrect password.");
        return;
      }
      setData(body);
      setPassword("");
    } catch {
      setError("Network error while unlocking portal.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="portal-shell">
      <div className="portal-card">
        <header className="portal-head">
          {data?.brandName ? (
            <strong className="portal-brand-name">{data.brandName}</strong>
          ) : (
            <Brand href="/" />
          )}
          <span className="plan-eyebrow">Client Report Portal</span>
        </header>

        {error && <p className="app-notice">{error}</p>}

        {!data && !error && <p className="muted-copy">Loading client report...</p>}

        {data && !data.unlocked && (
          <form className="lab-stack-form portal-lock-form" onSubmit={unlock}>
            <LockIcon />
            <h2>{data.title}</h2>
            <p className="muted-copy">
              {data.siteLabel ? `Protected SEO report for ${data.siteLabel}.` : "Enter your access password to view this report."}
            </p>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Portal password"
              required
            />
            <button type="submit" className="button button-dark" disabled={submitting}>
              {submitting ? "Verifying..." : "Unlock report"}
            </button>
          </form>
        )}

        {data && data.unlocked && (
          <section className="portal-body" dir="ltr">
            <h1>{data.title}</h1>
            {data.siteLabel && <p className="muted-copy">{data.siteLabel}</p>}
            <div className="ent-deck-kpis">
              <div>
                <small>Clicks</small>
                <strong>{Number(data.snapshot?.clicks || 0).toLocaleString("en-US")}</strong>
              </div>
              <div>
                <small>Impressions</small>
                <strong>{Number(data.snapshot?.impressions || 0).toLocaleString("en-US")}</strong>
              </div>
              <div>
                <small>CTR</small>
                <strong>{(Number(data.snapshot?.ctr || 0) * 100).toFixed(2)}%</strong>
              </div>
              <div>
                <small>Avg. Pos</small>
                <strong>#{Number(data.snapshot?.position || 0).toFixed(1)}</strong>
              </div>
            </div>
            {data.snapshot?.notes && <p className="portal-notes">{data.snapshot.notes}</p>}
          </section>
        )}
      </div>
    </main>
  );
}

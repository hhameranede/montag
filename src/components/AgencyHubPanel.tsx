import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangleIcon,
  BellIcon,
  ChevronDownIcon,
  GlobeIcon,
  LinkIcon,
  PaletteIcon,
  TrashIcon,
  UsersIcon,
} from "./Brand";
import type { ReportSnapshotItem } from "./AlertsHistoryPanel";

export type AgencyBranding = {
  agencyName: string;
  logoUrl: string;
  accentColor: string;
  hideOrgarankBrand: boolean;
  footerNote: string;
};

export type NotificationChannel = {
  id: string;
  label: string;
  provider: "slack" | "discord" | "webhook";
  maskedUrl: string;
  events: "critical_only" | "all_drops" | "weekly_digest";
  enabled: boolean;
  lastTestedAt: string | null;
  createdAt: string;
};

export type TeamMember = {
  userId: string;
  email: string;
  name: string;
  role: "owner" | "admin" | "member";
  joinedAt: string;
};

export type TeamInvite = {
  id: string;
  email: string;
  role: "admin" | "member";
  status: string;
  createdAt: string;
  expiresAt: string;
};

type SiteSummary = {
  id: string;
  displayName: string;
};

export function AgencyHubPanel({
  sites,
  selectedSite,
  snapshots,
  branding,
  savingBranding,
  brandingStatus,
  channels,
  channelStatus,
  teamRole,
  members,
  invites,
  teamStatus,
  onSelectSite,
  onSaveBranding,
  onCreateChannel,
  onTestChannel,
  onDeleteChannel,
  onInviteMember,
  onUpdateMemberRole,
  onRevokeInvite,
}: {
  sites: SiteSummary[];
  selectedSite: string;
  snapshots: ReportSnapshotItem[];
  branding: AgencyBranding;
  savingBranding: boolean;
  brandingStatus: string;
  channels: NotificationChannel[];
  channelStatus: string;
  teamRole: "owner" | "admin" | "member";
  members: TeamMember[];
  invites: TeamInvite[];
  teamStatus: string;
  onSelectSite: (siteId: string) => void;
  onSaveBranding: (next: AgencyBranding) => Promise<void>;
  onCreateChannel: (payload: { label: string; provider: NotificationChannel["provider"]; webhookUrl: string; events: NotificationChannel["events"] }) => Promise<boolean>;
  onTestChannel: (id: string) => Promise<void>;
  onDeleteChannel: (id: string) => Promise<void>;
  onInviteMember: (payload: { email: string; role: "admin" | "member" }) => Promise<boolean>;
  onUpdateMemberRole: (userId: string, role: "admin" | "member") => Promise<void>;
  onRevokeInvite: (id: string) => Promise<void>;
}) {
  const [brandDraft, setBrandDraft] = useState<AgencyBranding>(branding);
  const [chLabel, setChLabel] = useState("");
  const [chProvider, setChProvider] = useState<NotificationChannel["provider"]>("slack");
  const [chUrl, setChUrl] = useState("");
  const [chEvents, setChEvents] = useState<NotificationChannel["events"]>("all_drops");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member">("member");

  useEffect(() => {
    setBrandDraft(branding);
  }, [branding]);

  const canManage = teamRole === "owner" || teamRole === "admin";
  const isOwner = teamRole === "owner";

  async function handleBrandingSubmit(event: FormEvent) {
    event.preventDefault();
    await onSaveBranding(brandDraft);
  }

  async function handleChannelSubmit(event: FormEvent) {
    event.preventDefault();
    const ok = await onCreateChannel({
      label: chLabel.trim(),
      provider: chProvider,
      webhookUrl: chUrl.trim(),
      events: chEvents,
    });
    if (ok) {
      setChLabel("");
      setChUrl("");
    }
  }

  async function handleInviteSubmit(event: FormEvent) {
    event.preventDefault();
    const ok = await onInviteMember({ email: inviteEmail.trim(), role: inviteRole });
    if (ok) setInviteEmail("");
  }

  return (
    <div className="app-section-stack">
      {/* Multi-Site Portfolio Switcher */}
      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b><GlobeIcon /> Multi-site portfolio</b>
            <span>Switch between connected Search Console properties and review each site&apos;s latest saved health snapshot.</span>
          </div>
          <span>{sites.length} {sites.length === 1 ? "site" : "sites"}</span>
        </div>

        {!sites.length ? (
          <p className="inline-loading">Connect Google Search Console from Overview to populate your multi-site hub.</p>
        ) : (
          <div className="portfolio-grid">
            {sites.map((site) => {
              const latest = snapshots.find((snap) => snap.siteLabel === site.id) || null;
              const isCurrent = site.id === selectedSite;
              return (
                <article className={`portfolio-card ${isCurrent ? "is-current" : ""}`} key={site.id}>
                  <div className="portfolio-card-head">
                    <b className="mono-target">{site.displayName}</b>
                    {isCurrent && <span className="portfolio-active-tag">Active</span>}
                  </div>
                  {latest ? (
                    <div className="portfolio-stats">
                      <div><small>Health</small><b>{latest.healthScore}/100</b></div>
                      <div><small>Clicks</small><b>{latest.clicks.toLocaleString()}</b></div>
                      <div><small>Alerts</small><b>{latest.anomalyCount}</b></div>
                    </div>
                  ) : (
                    <small className="portfolio-empty-meta">No snapshot saved yet.</small>
                  )}
                  <button type="button" className="auth-secondary" onClick={() => onSelectSite(site.id)}>
                    <span>{isCurrent ? "Open overview" : "Switch to site"}</span>
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* White-Label Agency Branding */}
      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b><PaletteIcon /> White-label branding</b>
            <span>Applied automatically to every new shareable client report URL and PDF print layout.</span>
          </div>
          {brandingStatus && <span className="brand-terms-status">{brandingStatus}</span>}
        </div>
        <div className="branding-split-layout">
          <form className="annotation-form" onSubmit={handleBrandingSubmit}>
            <div className="annotation-form-grid">
              <label>
                <span>Agency name</span>
                <input
                  type="text"
                  maxLength={80}
                  disabled={!canManage}
                  placeholder="e.g. Atlas Search Studio"
                  value={brandDraft.agencyName}
                  onChange={(event) => setBrandDraft((curr) => ({ ...curr, agencyName: event.target.value }))}
                />
              </label>
              <label>
                <span>Logo URL (HTTPS only)</span>
                <input
                  type="url"
                  maxLength={500}
                  disabled={!canManage}
                  placeholder="https://example.com/logo.svg"
                  value={brandDraft.logoUrl}
                  onChange={(event) => setBrandDraft((curr) => ({ ...curr, logoUrl: event.target.value }))}
                />
              </label>
            </div>
            <div className="annotation-form-grid">
              <label>
                <span>Accent color (hex)</span>
                <div className="brand-color-row">
                  <input
                    type="color"
                    disabled={!canManage}
                    aria-label="Pick brand accent color"
                    value={/^#[0-9a-fA-F]{6}$/.test(brandDraft.accentColor) ? brandDraft.accentColor : "#1c3026"}
                    onChange={(event) => setBrandDraft((curr) => ({ ...curr, accentColor: event.target.value }))}
                  />
                  <input
                    type="text"
                    maxLength={7}
                    disabled={!canManage}
                    value={brandDraft.accentColor}
                    onChange={(event) => setBrandDraft((curr) => ({ ...curr, accentColor: event.target.value }))}
                  />
                </div>
              </label>
              <label>
                <span>Report footer note</span>
                <input
                  type="text"
                  maxLength={200}
                  disabled={!canManage}
                  placeholder="Prepared exclusively for client review."
                  value={brandDraft.footerNote}
                  onChange={(event) => setBrandDraft((curr) => ({ ...curr, footerNote: event.target.value }))}
                />
              </label>
            </div>
            <label className="brand-checkbox-row">
              <input
                type="checkbox"
                disabled={!canManage}
                checked={brandDraft.hideOrgarankBrand}
                onChange={(event) => setBrandDraft((curr) => ({ ...curr, hideOrgarankBrand: event.target.checked }))}
              />
              <span>Hide OrgaRank mark on newly created client reports (white-label mode)</span>
            </label>
            <div className="annotation-form-actions">
              <button type="submit" className="button button-dark" disabled={!canManage || savingBranding}>
                <span>{savingBranding ? "Saving…" : "Save branding"}</span>
              </button>
            </div>
          </form>

          <aside
            className="whitelabel-preview"
            aria-label="Live report branding preview"
            style={{
              ["--preview-accent" as string]: /^#[0-9a-fA-F]{6}$/.test(brandDraft.accentColor)
                ? brandDraft.accentColor
                : "#1c3026",
            }}
          >
            <div className="whitelabel-preview-top">
              <small>Live client preview</small>
              <span>{brandDraft.hideOrgarankBrand ? "White-label" : "Co-branded"}</span>
            </div>
            <div className="whitelabel-preview-doc">
              <div className="whitelabel-preview-brand">
                {/^https:\/\//i.test(brandDraft.logoUrl.trim()) && (
                  <img
                    src={brandDraft.logoUrl.trim()}
                    alt={brandDraft.agencyName || "Agency logo preview"}
                    referrerPolicy="no-referrer"
                    onError={(event) => { event.currentTarget.style.display = "none"; }}
                  />
                )}
                <b>{brandDraft.agencyName.trim() || "Your Agency Name"}</b>
              </div>
              <h4>Monthly Search Report</h4>
              <p className="whitelabel-preview-meta">example.com · Last 28 days</p>
              <div className="whitelabel-preview-kpis">
                <div><small>Clicks</small><b>12,480</b></div>
                <div><small>CTR</small><b>4.8%</b></div>
                <div><small>Conv.</small><b>142</b></div>
              </div>
              <div className="whitelabel-preview-foot">
                <span>{brandDraft.footerNote.trim() || "Prepared exclusively for client review."}</span>
                {!brandDraft.hideOrgarankBrand && <em>OrgaRank</em>}
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* Alert Webhooks (Slack / Discord / HTTPS Webhook) */}
      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b><BellIcon /> Alert webhooks</b>
            <span>Deliver anomaly alerts and scheduled summaries to Slack, Discord, or any HTTPS endpoint.</span>
          </div>
          {channelStatus && <span className="brand-terms-status">{channelStatus}</span>}
        </div>

        <form className="annotation-form" onSubmit={handleChannelSubmit}>
          <div className="watchlist-form-grid">
            <label>
              <span>Provider</span>
              <div className="select-wrap">
                <select value={chProvider} disabled={!canManage} onChange={(event) => setChProvider(event.target.value as NotificationChannel["provider"])}>
                  <option value="slack">Slack</option>
                  <option value="discord">Discord</option>
                  <option value="webhook">HTTPS Webhook</option>
                </select>
                <ChevronDownIcon className="select-chevron" />
              </div>
            </label>
            <label>
              <span>HTTPS Webhook URL</span>
              <input
                type="url"
                required
                disabled={!canManage}
                placeholder="https://hooks.slack.com/services/..."
                value={chUrl}
                onChange={(event) => setChUrl(event.target.value)}
              />
            </label>
            <label>
              <span>Event filter</span>
              <div className="select-wrap">
                <select value={chEvents} disabled={!canManage} onChange={(event) => setChEvents(event.target.value as NotificationChannel["events"])}>
                  <option value="all_drops">All drops</option>
                  <option value="critical_only">Critical only</option>
                  <option value="weekly_digest">Weekly digest</option>
                </select>
                <ChevronDownIcon className="select-chevron" />
              </div>
            </label>
            <label>
              <span>Label</span>
              <input
                type="text"
                required
                maxLength={80}
                disabled={!canManage}
                placeholder="e.g. #seo-alerts"
                value={chLabel}
                onChange={(event) => setChLabel(event.target.value)}
              />
            </label>
          </div>
          <div className="annotation-form-actions">
            <button type="submit" className="button button-dark" disabled={!canManage}>
              <LinkIcon />
              <span>Add channel</span>
            </button>
          </div>
        </form>

        {channels.length > 0 && (
          <div className="share-links-list" style={{ marginTop: 14 }}>
            {channels.map((ch) => (
              <div className="share-link-row" key={ch.id}>
                <div>
                  <b>{ch.label}</b>
                  <small className="mono-target">{ch.provider} · {ch.maskedUrl} · {ch.events.replaceAll("_", " ")}</small>
                  {ch.lastTestedAt && <small>Last tested {new Date(ch.lastTestedAt).toLocaleString()}</small>}
                </div>
                <div className="agency-row-actions">
                  <button type="button" className="auth-secondary" disabled={!canManage} onClick={() => onTestChannel(ch.id)}>
                    <span>Send test</span>
                  </button>
                  <button type="button" className="annotation-delete-btn" disabled={!canManage} aria-label={`Delete ${ch.label}`} onClick={() => onDeleteChannel(ch.id)}>
                    <TrashIcon />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Team Members & Invites (RBAC) */}
      <section className="app-panel">
        <div className="seo-opportunities-heading">
          <div>
            <b><UsersIcon /> Team &amp; access roles</b>
            <span>Your current role: {teamRole}. Admins can edit workspace tools; only owners can change member roles.</span>
          </div>
          {teamStatus && <span className="brand-terms-status">{teamStatus}</span>}
        </div>

        {!canManage && (
          <p className="account-retention-note auth-inline-alert" role="status">
            <AlertTriangleIcon />
            <span>You have member access. Ask a workspace owner or admin to invite collaborators or adjust settings.</span>
          </p>
        )}

        <form className="annotation-form" onSubmit={handleInviteSubmit} style={{ marginTop: 8 }}>
          <div className="annotation-form-grid">
            <label>
              <span>Invite by email</span>
              <input
                type="email"
                required
                disabled={!canManage}
                placeholder="teammate@agency.com"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
              />
            </label>
            <label>
              <span>Workspace role</span>
              <div className="select-wrap">
                <select value={inviteRole} disabled={!canManage} onChange={(event) => setInviteRole(event.target.value as "admin" | "member")}>
                  <option value="member">Member (view &amp; track)</option>
                  <option value="admin">Admin (manage settings)</option>
                </select>
                <ChevronDownIcon className="select-chevron" />
              </div>
            </label>
          </div>
          <div className="annotation-form-actions">
            <button type="submit" className="button button-dark" disabled={!canManage}>
              <span>Create invite</span>
            </button>
          </div>
        </form>

        <div className="integration-table-wrap" style={{ marginTop: 14 }}>
          <table>
            <thead>
              <tr>
                <th>Member</th>
                <th>Email</th>
                <th>Role</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.userId}>
                  <td>{member.name}</td>
                  <td>{member.email}</td>
                  <td>
                    {isOwner && member.role !== "owner" ? (
                      <div className="select-wrap" style={{ maxWidth: 150 }}>
                        <select
                          aria-label={`Change role for ${member.email}`}
                          value={member.role}
                          onChange={(event) => onUpdateMemberRole(member.userId, event.target.value as "admin" | "member")}
                        >
                          <option value="member">Member</option>
                          <option value="admin">Admin</option>
                        </select>
                        <ChevronDownIcon className="select-chevron" />
                      </div>
                    ) : (
                      <span className="mono-target">{member.role}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {invites.length > 0 && (
          <div className="share-links-list" style={{ marginTop: 14 }}>
            {invites.map((inv) => (
              <div className="share-link-row" key={inv.id}>
                <div>
                  <b>{inv.email}</b>
                  <small className="mono-target">Pending {inv.role} invite · expires {new Date(inv.expiresAt).toLocaleDateString()}</small>
                </div>
                <button type="button" className="annotation-delete-btn" disabled={!canManage} aria-label={`Revoke invite for ${inv.email}`} onClick={() => onRevokeInvite(inv.id)}>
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

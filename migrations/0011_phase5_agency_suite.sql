-- Phase 5: Agency White-Label Branding, Alert Webhooks, Team Invites, and Billing Event Log
CREATE TABLE IF NOT EXISTS workspace_branding (
  workspace_id TEXT PRIMARY KEY,
  agency_name TEXT NOT NULL DEFAULT '',
  logo_url TEXT NOT NULL DEFAULT '',
  accent_color TEXT NOT NULL DEFAULT '#1c3026',
  hide_orgarank_brand INTEGER NOT NULL DEFAULT 0 CHECK (hide_orgarank_brand IN (0, 1)),
  footer_note TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS workspace_notification_channels (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  label TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('slack', 'discord', 'webhook')),
  webhook_url TEXT NOT NULL,
  events TEXT NOT NULL DEFAULT 'all_drops' CHECK (events IN ('critical_only', 'all_drops', 'weekly_digest')),
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  last_tested_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_notification_channels_workspace
  ON workspace_notification_channels(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS workspace_invites (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked')),
  invited_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_workspace_invites_workspace
  ON workspace_invites(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS billing_events (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  event_type TEXT NOT NULL,
  user_id TEXT,
  plan TEXT,
  created_at TEXT NOT NULL
);

-- Phase 3: Workspace alert thresholds and saved report snapshot history
CREATE TABLE IF NOT EXISTS workspace_alert_rules (
  workspace_id TEXT PRIMARY KEY,
  clicks_drop_pct INTEGER NOT NULL DEFAULT 25,
  impressions_drop_pct INTEGER NOT NULL DEFAULT 25,
  sessions_drop_pct INTEGER NOT NULL DEFAULT 30,
  min_baseline_clicks INTEGER NOT NULL DEFAULT 10,
  min_baseline_impressions INTEGER NOT NULL DEFAULT 100,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS report_snapshots (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  site_label TEXT NOT NULL,
  range_start TEXT NOT NULL,
  range_end TEXT NOT NULL,
  clicks INTEGER NOT NULL DEFAULT 0,
  impressions INTEGER NOT NULL DEFAULT 0,
  ctr REAL NOT NULL DEFAULT 0,
  avg_position REAL NOT NULL DEFAULT 0,
  sessions INTEGER NOT NULL DEFAULT 0,
  conversions REAL NOT NULL DEFAULT 0,
  opportunity_count INTEGER NOT NULL DEFAULT 0,
  anomaly_count INTEGER NOT NULL DEFAULT 0,
  health_score INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_report_snapshots_workspace_created
  ON report_snapshots(workspace_id, created_at DESC);

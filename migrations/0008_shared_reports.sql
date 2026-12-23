CREATE TABLE IF NOT EXISTS shared_reports (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  site_label TEXT NOT NULL,
  date_range_label TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_shared_reports_workspace
  ON shared_reports(workspace_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_shared_reports_expiry
  ON shared_reports(expires_at);

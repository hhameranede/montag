-- Phase 4: Persistent SEO Watchlist for tracked queries and landing pages
CREATE TABLE IF NOT EXISTS tracked_targets (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('query', 'page')),
  target TEXT NOT NULL,
  target_position REAL,
  note TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tracked_targets_unique
  ON tracked_targets(workspace_id, kind, lower(target));

CREATE INDEX IF NOT EXISTS idx_tracked_targets_workspace
  ON tracked_targets(workspace_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS workspace_brand_terms (
  workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  terms_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seo_annotations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  target TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('title_meta', 'content_update', 'internal_links', 'technical_fix', 'other')),
  status TEXT NOT NULL CHECK (status IN ('planned', 'in_progress', 'done')),
  change_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_seo_annotations_workspace_date
  ON seo_annotations(workspace_id, change_date DESC, created_at DESC);

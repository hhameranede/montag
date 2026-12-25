ALTER TABLE seo_annotations ADD COLUMN opportunity_id TEXT;
ALTER TABLE seo_annotations ADD COLUMN opportunity_type TEXT
  CHECK (opportunity_type IS NULL OR opportunity_type IN ('striking_distance', 'ctr_review', 'page_visibility'));
ALTER TABLE seo_annotations ADD COLUMN target_kind TEXT
  CHECK (target_kind IS NULL OR target_kind IN ('query', 'page'));
ALTER TABLE seo_annotations ADD COLUMN source_property TEXT;
ALTER TABLE seo_annotations ADD COLUMN baseline_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS seo_annotation_measurements (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  annotation_id TEXT NOT NULL REFERENCES seo_annotations(id) ON DELETE CASCADE,
  range_start TEXT NOT NULL,
  range_end TEXT NOT NULL,
  clicks REAL NOT NULL CHECK (clicks >= 0),
  impressions REAL NOT NULL CHECK (impressions > 0),
  ctr REAL NOT NULL CHECK (ctr >= 0 AND ctr <= 1),
  avg_position REAL NOT NULL CHECK (avg_position >= 0),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  UNIQUE(annotation_id, range_start, range_end)
);

CREATE INDEX IF NOT EXISTS idx_seo_annotation_measurements_workspace
  ON seo_annotation_measurements(workspace_id, annotation_id, range_end DESC);

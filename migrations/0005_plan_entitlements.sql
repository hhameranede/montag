ALTER TABLE users
  ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'
  CHECK (plan IN ('free', 'developer', 'pro'));

CREATE TABLE IF NOT EXISTS plan_usage (
  subject_hash TEXT NOT NULL,
  feature TEXT NOT NULL CHECK (feature IN ('reports', 'url_inspections', 'sitemap_audits')),
  period_start TEXT NOT NULL,
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  updated_at TEXT NOT NULL,
  retention_expires_at TEXT,
  PRIMARY KEY (subject_hash, feature, period_start)
);

CREATE INDEX IF NOT EXISTS idx_plan_usage_retention
  ON plan_usage(retention_expires_at, period_start);

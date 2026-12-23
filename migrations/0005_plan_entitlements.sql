ALTER TABLE users
  ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'
  CHECK (plan IN ('free', 'developer', 'pro'));

CREATE TABLE IF NOT EXISTS plan_usage (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  feature TEXT NOT NULL CHECK (feature IN ('reports', 'url_inspections')),
  period_start TEXT NOT NULL,
  usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, feature, period_start)
);

CREATE INDEX IF NOT EXISTS idx_plan_usage_period
  ON plan_usage(user_id, period_start);

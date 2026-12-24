-- Phase 8: Enterprise SEO Suite
-- Client Portals (PBKDF2 password-protected), OKR Goals, Indexation Watchdog, Sitemap Crawls, Google Sheets Sync, Onboarding

CREATE TABLE IF NOT EXISTS client_portals (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  site_label TEXT NOT NULL DEFAULT '',
  password_hash TEXT,
  password_salt TEXT,
  custom_domain TEXT NOT NULL DEFAULT '',
  brand_name TEXT NOT NULL DEFAULT '',
  accent_color TEXT NOT NULL DEFAULT '#1c3026',
  snapshot_json TEXT NOT NULL DEFAULT '{}',
  show_tasks INTEGER NOT NULL DEFAULT 0 CHECK (show_tasks IN (0, 1)),
  expires_at TEXT,
  revoked_at TEXT,
  view_count INTEGER NOT NULL DEFAULT 0,
  last_viewed_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_client_portals_workspace
  ON client_portals(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS workspace_goals (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  label TEXT NOT NULL,
  metric TEXT NOT NULL CHECK (metric IN ('clicks', 'impressions', 'ctr', 'position', 'conversions')),
  target_value REAL NOT NULL,
  current_value REAL NOT NULL DEFAULT 0,
  baseline_value REAL NOT NULL DEFAULT 0,
  period_label TEXT NOT NULL DEFAULT 'Q1 2027',
  yoy_delta_pct REAL,
  due_date TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_workspace_goals_workspace
  ON workspace_goals(workspace_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS indexation_checks (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  url TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  last_status INTEGER,
  is_indexed INTEGER CHECK (is_indexed IN (0, 1)),
  has_noindex INTEGER NOT NULL DEFAULT 0 CHECK (has_noindex IN (0, 1)),
  canonical_url TEXT NOT NULL DEFAULT '',
  robots_meta TEXT NOT NULL DEFAULT '',
  title_tag TEXT NOT NULL DEFAULT '',
  alert_on_noindex INTEGER NOT NULL DEFAULT 1 CHECK (alert_on_noindex IN (0, 1)),
  last_checked_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_indexation_checks_workspace
  ON indexation_checks(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS crawl_runs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  sitemap_url TEXT NOT NULL,
  pages_scanned INTEGER NOT NULL DEFAULT 0,
  issues_count INTEGER NOT NULL DEFAULT 0,
  summary_json TEXT NOT NULL DEFAULT '{}',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_crawl_runs_workspace
  ON crawl_runs(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sheets_sync_configs (
  workspace_id TEXT PRIMARY KEY,
  spreadsheet_url TEXT NOT NULL DEFAULT '',
  sheet_tab TEXT NOT NULL DEFAULT 'OrgaRank_Data',
  sync_frequency TEXT NOT NULL DEFAULT 'daily' CHECK (sync_frequency IN ('manual', 'daily', 'weekly')),
  include_sections_json TEXT NOT NULL DEFAULT '["overview","queries","opportunities"]',
  last_exported_at TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS workspace_onboarding (
  workspace_id TEXT PRIMARY KEY,
  brand_terms_done INTEGER NOT NULL DEFAULT 0 CHECK (brand_terms_done IN (0, 1)),
  alert_rule_done INTEGER NOT NULL DEFAULT 0 CHECK (alert_rule_done IN (0, 1)),
  google_connected_done INTEGER NOT NULL DEFAULT 0 CHECK (google_connected_done IN (0, 1)),
  dismissed INTEGER NOT NULL DEFAULT 0 CHECK (dismissed IN (0, 1)),
  updated_at TEXT NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE
);

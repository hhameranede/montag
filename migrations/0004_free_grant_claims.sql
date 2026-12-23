CREATE TABLE IF NOT EXISTS free_grant_claims (
  google_sub_hash TEXT PRIMARY KEY,
  first_seen_at TEXT NOT NULL,
  free_grant_claimed_at TEXT NOT NULL,
  account_deleted_at TEXT,
  retention_expires_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_free_grant_claims_retention
  ON free_grant_claims(retention_expires_at);

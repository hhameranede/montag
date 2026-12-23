CREATE TABLE IF NOT EXISTS oauth_start_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  request_count INTEGER NOT NULL CHECK (request_count > 0)
);

CREATE INDEX IF NOT EXISTS idx_oauth_start_rate_limits_window
  ON oauth_start_rate_limits(window_start);

ALTER TABLE oauth_login_states
  ADD COLUMN purpose TEXT NOT NULL DEFAULT 'login'
  CHECK (purpose IN ('login', 'connect'));

ALTER TABLE oauth_login_states
  ADD COLUMN user_id TEXT REFERENCES users(id) ON DELETE CASCADE;

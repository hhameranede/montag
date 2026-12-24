CREATE TABLE IF NOT EXISTS paddle_subscriptions (
  subscription_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  customer_id TEXT,
  price_id TEXT NOT NULL,
  plan TEXT NOT NULL CHECK (plan IN ('developer', 'pro')),
  status TEXT NOT NULL,
  current_billing_period_ends_at TEXT,
  last_event_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_paddle_subscriptions_user_status ON paddle_subscriptions(user_id, status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_paddle_subscriptions_customer ON paddle_subscriptions(customer_id);

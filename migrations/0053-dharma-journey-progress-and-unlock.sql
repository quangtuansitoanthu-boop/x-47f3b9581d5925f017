-- 0053: Add D1 flag for tester/unrestricted Dharma Journey access and persist per-user Dharma Journey progress.
ALTER TABLE app_users ADD COLUMN journey_unlock_all INTEGER NOT NULL DEFAULT 0;

UPDATE app_users
SET journey_unlock_all = 1
WHERE lower(trim(email)) = 'vangnguyenthikim4@gmail.com';

CREATE TABLE IF NOT EXISTS dharma_journey_progress (
  user_id TEXT PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  place TEXT,
  started INTEGER NOT NULL DEFAULT 0,
  reached_json TEXT NOT NULL DEFAULT '[]',
  opened_days_json TEXT NOT NULL DEFAULT '[]',
  completed_at_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);

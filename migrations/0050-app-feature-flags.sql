CREATE TABLE IF NOT EXISTS app_feature_flags (
  feature_key TEXT PRIMARY KEY,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_by TEXT REFERENCES app_users(id) ON DELETE SET NULL
);

INSERT OR IGNORE INTO app_feature_flags (feature_key, enabled, updated_at)
VALUES ('phap_bao', 1, CURRENT_TIMESTAMP);

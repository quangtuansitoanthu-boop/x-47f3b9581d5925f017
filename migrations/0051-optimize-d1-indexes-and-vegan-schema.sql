-- Migration 0051: Optimize D1 query indexes (eliminate remaining full-table SCANs)
-- and integrate canonical vegan user-state schema with ON DELETE CASCADE.

-- 1. Index cho tra cứu danh tính đăng nhập theo (provider, provider_subject)
CREATE INDEX IF NOT EXISTS idx_auth_identities_provider_subject
  ON auth_identities(provider, provider_subject);

-- 2. Index cho danh sách thành viên & thông báo quản trị theo thời gian tạo mới nhất
CREATE INDEX IF NOT EXISTS idx_app_users_created_at
  ON app_users(created_at DESC, id ASC);

-- 3. Index cho danh sách tham gia tu tập mới nhất
CREATE INDEX IF NOT EXISTS idx_practice_participation_latest_activity
  ON practice_participation_latest(last_activity_at DESC, owner_id ASC);

-- 4. Expression index cho danh sách bài nhập Facebook sắp theo thời gian hiệu lực
CREATE INDEX IF NOT EXISTS idx_facebook_post_imports_effective_created
  ON facebook_post_imports(COALESCE(source_created_at, created_at) DESC, id DESC);

-- 5. Partial index cho ẩn danh analytics_pageviews khi người dùng xóa tài khoản
CREATE INDEX IF NOT EXISTS idx_analytics_pageviews_principal
  ON analytics_pageviews(principal_id)
  WHERE principal_id IS NOT NULL;

-- 6. Bảng trạng thái ăn chay theo người dùng (tích hợp từ 0060_vegan_feature.sql kèm ON DELETE CASCADE)
CREATE TABLE IF NOT EXISTS vegan_menu_preferences (
  owner_id              TEXT    NOT NULL PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  exclude_five_pungents INTEGER NOT NULL DEFAULT 1,
  difficulty_max        TEXT    NOT NULL DEFAULT 'medium',
  dietary_notes         TEXT    NOT NULL DEFAULT '',
  updated_at            TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS vegan_streaks (
  owner_id         TEXT    NOT NULL PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
  current_streak   INTEGER NOT NULL DEFAULT 0,
  longest_streak   INTEGER NOT NULL DEFAULT 0,
  last_vegan_date  TEXT    NULL,
  total_vegan_days INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS vegan_logs (
  id         TEXT    NOT NULL PRIMARY KEY,
  owner_id   TEXT    NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  dish_id    TEXT    NOT NULL,
  log_date   TEXT    NOT NULL,
  meal_type  TEXT    NOT NULL CHECK (meal_type IN ('morning', 'noon', 'evening')),
  cooked     INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL,
  updated_at TEXT    NOT NULL
);

CREATE INDEX IF NOT EXISTS vegan_logs_owner_date
  ON vegan_logs (owner_id, log_date DESC);

CREATE UNIQUE INDEX IF NOT EXISTS vegan_logs_owner_date_meal
  ON vegan_logs (owner_id, log_date, meal_type);

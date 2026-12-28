-- SERIESVERSE Cloudflare D1 (SQLite) Initial Schema
-- Apply with: npx wrangler d1 migrations apply seriesverse-db --remote

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  whatsapp_number TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  membership_tier TEXT NOT NULL DEFAULT 'free' CHECK (membership_tier IN ('free', 'golden', 'diamond')),
  verified_ad_count INTEGER NOT NULL DEFAULT 0,
  lifetime_verified_ad_count INTEGER NOT NULL DEFAULT 0,
  membership_activated_at TEXT,
  membership_expires_at TEXT,
  last_expired_plan TEXT CHECK (last_expired_plan IS NULL OR last_expired_plan IN ('golden', 'diamond')),
  removal_status TEXT NOT NULL DEFAULT 'none' CHECK (removal_status IN ('none', 'remove_pending', 'removed', 'renewed')),
  removed_at TEXT,
  removed_by TEXT,
  renewed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS membership_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL,
  whatsapp_number TEXT NOT NULL DEFAULT '',
  plan TEXT NOT NULL CHECK (plan IN ('golden', 'diamond')),
  activated_at TEXT NOT NULL,
  expired_at TEXT NOT NULL,
  associated_groups_json TEXT NOT NULL,
  removal_status TEXT NOT NULL DEFAULT 'remove_pending' CHECK (removal_status IN ('remove_pending', 'removed', 'renewed')),
  removed_at TEXT,
  removed_by TEXT,
  removal_note TEXT,
  renewed_at TEXT,
  renewed_into_plan TEXT CHECK (renewed_into_plan IS NULL OR renewed_into_plan IN ('golden', 'diamond')),
  renewed_expires_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_membership_history_status_expiry
  ON membership_history (removal_status, expired_at DESC);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  kicker TEXT NOT NULL DEFAULT 'Curated Collection',
  hero_image_url TEXT NOT NULL DEFAULT '',
  featured_drama_id TEXT,
  accent_hex TEXT NOT NULL DEFAULT '#D4AF37',
  bg_hex TEXT NOT NULL DEFAULT '#0B0B0F',
  visible INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_categories_visible_order ON categories (visible, sort_order);

CREATE TABLE IF NOT EXISTS dramas (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL DEFAULT '',
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL,
  placement TEXT NOT NULL,
  row_section TEXT NOT NULL DEFAULT 'mixed' CHECK (row_section IN ('trending', 'latest', 'popular', 'recommended', 'mixed')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  language TEXT NOT NULL DEFAULT '',
  season INTEGER,
  episodes INTEGER,
  year INTEGER,
  rating TEXT NOT NULL DEFAULT '',
  featured INTEGER NOT NULL DEFAULT 0,
  trending INTEGER NOT NULL DEFAULT 0,
  poster_url TEXT NOT NULL DEFAULT '',
  poster_style TEXT NOT NULL DEFAULT 'image',
  official_watch_info TEXT NOT NULL DEFAULT '',
  official_watch_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dramas_placement_order ON dramas (placement, sort_order, created_at);
CREATE INDEX IF NOT EXISTS idx_dramas_category_order ON dramas (category, sort_order, created_at);

CREATE TABLE IF NOT EXISTS reward_events (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_email TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('verified', 'duplicate', 'invalid_signature', 'expired_timestamp', 'rejected')),
  reason TEXT,
  event_timestamp TEXT NOT NULL,
  received_at TEXT NOT NULL,
  ip_hint TEXT,
  result_tier_after TEXT,
  result_ad_count_after INTEGER
);

-- Enforce strict uniqueness for verified transactions to block replay credit at the DB layer
CREATE UNIQUE INDEX IF NOT EXISTS idx_reward_events_verified_txn
  ON reward_events (transaction_id)
  WHERE status = 'verified';

CREATE INDEX IF NOT EXISTS idx_reward_events_user ON reward_events (user_id, received_at DESC);

CREATE TABLE IF NOT EXISTS membership_audit_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  target_user_id TEXT,
  target_user_email TEXT,
  actor TEXT NOT NULL,
  reason TEXT NOT NULL,
  previous_tier TEXT,
  new_tier TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Seed separate config rows:
-- 'site_settings'             -> public branding, hero selector, row toggles, About/Contact
-- 'public_social_links'       -> public footer WhatsApp / Telegram links ONLY
-- 'private_whatsapp_groups'   -> STRICTLY PRIVATE Golden / Diamond / Apps Download URLs (never returned publicly)
-- 'membership_settings'       -> enrollment / rewarded-ad settings
-- 'guidelines'                -> bilingual Urdu (RTL) & English (LTR) sections A-F and FAQs

CREATE TABLE IF NOT EXISTS chat_threads (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL,
  last_message TEXT NOT NULL,
  last_message_at TEXT NOT NULL,
  unread_for_admin INTEGER NOT NULL DEFAULT 0,
  unread_for_user INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'answered', 'resolved'))
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  thread_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('user', 'admin')),
  text TEXT NOT NULL,
  drama_request_title TEXT,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'read', 'replied')),
  created_at TEXT NOT NULL,
  FOREIGN KEY (thread_id) REFERENCES chat_threads (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'admin')),
  email TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

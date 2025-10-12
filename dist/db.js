// src/db.js
import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
const DB_FILE = process.env.SQLITE_FILE || (process.env.NODE_ENV === 'production' ? "/app/data/data.db" : "data.db");
// Ensure the database directory exists
const dbDir = path.dirname(DB_FILE);
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
    console.log(`✅ Created database directory: ${dbDir}`);
}
const db = new Database(DB_FILE);
// --- Pragmas for reliability + performance ---------------------------------
try {
    db.pragma("journal_mode = WAL"); // better concurrency
    db.pragma("synchronous = NORMAL"); // faster than FULL, safer than OFF
    db.pragma("foreign_keys = ON"); // enforce FK constraints
    db.pragma("temp_store = MEMORY"); // temp tables in RAM
    db.pragma("cache_size = -16000"); // ~16MB cache
    db.pragma("busy_timeout = 5000"); // 5s wait if locked
}
catch {
    // ignore pragma errors on older SQLite builds
}
// --- Base schema (created if missing) --------------------------------------
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  password_reset_keyword TEXT, -- Security keyword for password reset
  role TEXT NOT NULL DEFAULT 'standard', -- 'standard' | 'premium' | 'admin'
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_login DATETIME,
  last_username_change DATETIME DEFAULT NULL, -- Track when username was last changed
  username_change_count INTEGER DEFAULT 0     -- Track total username changes
);

CREATE TABLE IF NOT EXISTS keywords (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,                -- owner (nullable for legacy rows or global)
  term TEXT NOT NULL,
  min_price REAL,                 -- GBP minimum
  max_price REAL,                 -- GBP maximum
  listing_format TEXT,            -- 'AUCTION' | 'FIXED_PRICE' | null
  include_terms TEXT,             -- JSON array of strings
  exclude_terms TEXT,             -- JSON array of strings
  match_mode TEXT,                -- 'ALL' | 'ANY' | 'PHRASE' | 'EXACT' | 'REGEX'
  exclude_sellers TEXT,           -- JSON array of seller usernames to exclude
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(user_id, term)           -- Allow same term for different users
);

CREATE TABLE IF NOT EXISTS seen_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  keyword_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  first_seen TEXT DEFAULT (datetime('now')),
  UNIQUE(keyword_id, item_id)
);

-- Optional per-user global de-dupe (kept from earlier)
CREATE TABLE IF NOT EXISTS user_seen (
  user_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id)
);

-- Global seen items table
CREATE TABLE IF NOT EXISTS global_seen (
  item_id TEXT PRIMARY KEY,
  first_seen_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Per-user global de-dupe
CREATE TABLE IF NOT EXISTS user_seen_global (
  user_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  first_seen_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, item_id)
);

CREATE TABLE IF NOT EXISTS alerts_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  keyword_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  title TEXT,
  description TEXT,
  price_value TEXT,
  price_currency TEXT,
  listing_format TEXT,
  url TEXT,
  sent_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  keyword_id INTEGER,
  title TEXT,
  error TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (keyword_id) REFERENCES keywords(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS app_kv (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS user_telegram_config (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  bot_token TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(user_id)
);

-- Sniper searches table for the new active system
CREATE TABLE IF NOT EXISTS sniper_searches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  keyword_ids TEXT NOT NULL, -- JSON array of keyword IDs
  cron_schedule TEXT NOT NULL,
  is_active INTEGER DEFAULT 1,
  started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  stopped_at DATETIME,
  last_run_at DATETIME,
  total_runs INTEGER DEFAULT 0,
  total_alerts INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- API Keys rotation table
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  client_id TEXT NOT NULL,
  client_secret TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'PROD', -- 'PROD' | 'SANDBOX'
  is_active INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 0, -- Higher number = higher priority
  daily_calls_used INTEGER DEFAULT 0,
  daily_calls_limit INTEGER DEFAULT 5000,
  last_used_at DATETIME,
  last_429_error_at DATETIME,
  total_calls INTEGER DEFAULT 0,
  total_errors INTEGER DEFAULT 0,
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- API call logs for tracking usage per key
CREATE TABLE IF NOT EXISTS api_call_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  api_key_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'GET',
  status_code INTEGER,
  response_time_ms INTEGER,
  user_id INTEGER,
  keyword_term TEXT,
  error_message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (api_key_id) REFERENCES api_keys(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- Sniper searches indexes for faster lookups
CREATE INDEX IF NOT EXISTS idx_sniper_searches_user_active ON sniper_searches(user_id, is_active);
CREATE INDEX IF NOT EXISTS idx_sniper_searches_active ON sniper_searches(is_active);

-- Helpful indexes
CREATE INDEX IF NOT EXISTS idx_keywords_user ON keywords(user_id);
CREATE INDEX IF NOT EXISTS idx_seen_items_kw ON seen_items(keyword_id);
CREATE INDEX IF NOT EXISTS idx_alerts_kw ON alerts_log(keyword_id);
CREATE INDEX IF NOT EXISTS idx_telegram_user ON user_telegram_config(user_id);
CREATE INDEX IF NOT EXISTS idx_logs_user ON logs(user_id);
CREATE INDEX IF NOT EXISTS idx_logs_keyword ON logs(keyword_id);
CREATE INDEX IF NOT EXISTS idx_logs_created ON logs(created_at);

-- API keys indexes
CREATE INDEX IF NOT EXISTS idx_api_keys_active_priority ON api_keys(is_active, priority DESC);
CREATE INDEX IF NOT EXISTS idx_api_keys_environment ON api_keys(environment);
CREATE INDEX IF NOT EXISTS idx_api_call_logs_key ON api_call_logs(api_key_id);
CREATE INDEX IF NOT EXISTS idx_api_call_logs_created ON api_call_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_api_call_logs_status ON api_call_logs(status_code);

-- Global seen indexes
CREATE INDEX IF NOT EXISTS idx_user_seen_global_user ON user_seen_global(user_id);

-- API calls tracking table
CREATE TABLE IF NOT EXISTS api_calls (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  endpoint TEXT NOT NULL,
  method TEXT NOT NULL,
  status_code INTEGER,
  response_time_ms INTEGER,
  user_id INTEGER,
  keyword_id INTEGER,
  error_message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- API calls indexes
CREATE INDEX IF NOT EXISTS idx_api_calls_created_at ON api_calls(created_at);
CREATE INDEX IF NOT EXISTS idx_api_calls_user_id ON api_calls(user_id);
CREATE INDEX IF NOT EXISTS idx_api_calls_status_code ON api_calls(status_code);

-- License keys table for redemption system
CREATE TABLE IF NOT EXISTS license_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key_code TEXT UNIQUE NOT NULL,
  duration_days INTEGER NOT NULL,
  is_used INTEGER DEFAULT 0,
  used_by_user_id INTEGER,
  used_at DATETIME,
  expires_at DATETIME,
  created_by_admin_id INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  notes TEXT,
  FOREIGN KEY (used_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by_admin_id) REFERENCES users(id) ON DELETE SET NULL
);

-- User premium subscriptions table
CREATE TABLE IF NOT EXISTS user_premium_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  license_key_id INTEGER,
  started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  is_active INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (license_key_id) REFERENCES license_keys(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info', -- 'info', 'warning', 'success', 'error'
  pages TEXT NOT NULL, -- JSON array of page names or 'all'
  priority TEXT NOT NULL DEFAULT 'normal', -- 'normal', 'high', 'urgent'
  is_active INTEGER DEFAULT 1,
  is_dismissible INTEGER DEFAULT 1,
  start_date DATETIME,
  end_date DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  token TEXT UNIQUE NOT NULL,
  expires_at DATETIME NOT NULL,
  used INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- License keys indexes
CREATE INDEX IF NOT EXISTS idx_license_keys_code ON license_keys(key_code);
CREATE INDEX IF NOT EXISTS idx_license_keys_used ON license_keys(is_used);
CREATE INDEX IF NOT EXISTS idx_license_keys_expires ON license_keys(expires_at);
CREATE INDEX IF NOT EXISTS idx_user_premium_subscriptions_user ON user_premium_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_user_premium_subscriptions_active ON user_premium_subscriptions(is_active);
CREATE INDEX IF NOT EXISTS idx_user_premium_subscriptions_expires ON user_premium_subscriptions(expires_at);

-- Notifications indexes
CREATE INDEX IF NOT EXISTS idx_notifications_active ON notifications(is_active);
CREATE INDEX IF NOT EXISTS idx_notifications_priority ON notifications(priority);
CREATE INDEX IF NOT EXISTS idx_notifications_dates ON notifications(start_date, end_date);

-- Password reset tokens indexes
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_token ON password_reset_tokens(token);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_id ON password_reset_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires ON password_reset_tokens(expires_at);
`);
// --- Migrations / backfills for older databases ----------------------------
const safeExec = (sql) => { try {
    db.exec(sql);
}
catch { /* already applied or not needed */ } };
// Legacy keywords columns
safeExec(`ALTER TABLE keywords ADD COLUMN user_id INTEGER`);
safeExec(`ALTER TABLE keywords ADD COLUMN min_price REAL`);
safeExec(`ALTER TABLE keywords ADD COLUMN max_price REAL`);
safeExec(`ALTER TABLE keywords ADD COLUMN listing_format TEXT`);
safeExec(`ALTER TABLE keywords ADD COLUMN include_terms TEXT`);
safeExec(`ALTER TABLE keywords ADD COLUMN exclude_terms TEXT`);
safeExec(`ALTER TABLE keywords ADD COLUMN match_mode TEXT`);
// Advanced filter columns for premium features
safeExec(`ALTER TABLE keywords ADD COLUMN category_id TEXT`);
safeExec(`ALTER TABLE keywords ADD COLUMN category_name TEXT`);
safeExec(`ALTER TABLE keywords ADD COLUMN seller_username TEXT`);
// Exclude sellers column for multiple seller exclusions
safeExec(`ALTER TABLE keywords ADD COLUMN exclude_sellers TEXT DEFAULT '[]'`);
safeExec(`ALTER TABLE keywords ADD COLUMN seller_include INTEGER DEFAULT 0`);
safeExec(`ALTER TABLE keywords ADD COLUMN condition_filter TEXT`);
safeExec(`ALTER TABLE keywords ADD COLUMN location_filter TEXT`);
safeExec(`ALTER TABLE keywords ADD COLUMN shipping_filter TEXT`);
safeExec(`ALTER TABLE keywords ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP`);
// Legacy tables
safeExec(`
CREATE TABLE IF NOT EXISTS user_seen (
  user_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id)
)`);
safeExec(`
CREATE TABLE IF NOT EXISTS alerts_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  keyword_id INTEGER NOT NULL,
  item_id TEXT NOT NULL,
  title TEXT,
  description TEXT,
  price_value TEXT,
  price_currency TEXT,
  listing_format TEXT,
  url TEXT,
  sent_at DATETIME DEFAULT CURRENT_TIMESTAMP
)`);
safeExec(`
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  keyword_id INTEGER,
  title TEXT,
  error TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (keyword_id) REFERENCES keywords(id) ON DELETE CASCADE
)`);
safeExec(`
CREATE TABLE IF NOT EXISTS app_kv (
  key   TEXT PRIMARY KEY,
  value TEXT
)`);
// Legacy indexes
safeExec(`CREATE INDEX IF NOT EXISTS idx_keywords_user ON keywords(user_id)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_seen_items_kw ON seen_items(keyword_id)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_alerts_kw ON alerts_log(keyword_id)`);
// API Keys tables (new feature)
safeExec(`
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  client_id TEXT NOT NULL,
  client_secret TEXT NOT NULL,
  environment TEXT NOT NULL DEFAULT 'PROD',
  is_active INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 0,
  daily_calls_used INTEGER DEFAULT 0,
  daily_calls_limit INTEGER DEFAULT 5000,
  last_used_at DATETIME,
  last_429_error_at DATETIME,
  total_calls INTEGER DEFAULT 0,
  total_errors INTEGER DEFAULT 0,
  notes TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
)`);
safeExec(`
CREATE TABLE IF NOT EXISTS api_call_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  api_key_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'GET',
  status_code INTEGER,
  response_time_ms INTEGER,
  user_id INTEGER,
  keyword_term TEXT,
  error_message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (api_key_id) REFERENCES api_keys(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
)`);
// API keys indexes
safeExec(`CREATE INDEX IF NOT EXISTS idx_api_keys_active_priority ON api_keys(is_active, priority DESC)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_api_keys_environment ON api_keys(environment)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_api_call_logs_key ON api_call_logs(api_key_id)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_api_call_logs_created ON api_call_logs(created_at)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_api_call_logs_status ON api_call_logs(status_code)`);
// License keys tables (redemption system)
safeExec(`
CREATE TABLE IF NOT EXISTS license_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key_code TEXT UNIQUE NOT NULL,
  duration_days INTEGER NOT NULL,
  is_used INTEGER DEFAULT 0,
  used_by_user_id INTEGER,
  used_at DATETIME,
  expires_at DATETIME,
  created_by_admin_id INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  notes TEXT,
  FOREIGN KEY (used_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by_admin_id) REFERENCES users(id) ON DELETE SET NULL
)`);
safeExec(`
CREATE TABLE IF NOT EXISTS user_premium_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  license_key_id INTEGER,
  started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  is_active INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (license_key_id) REFERENCES license_keys(id) ON DELETE SET NULL
)`);
// License keys indexes
safeExec(`CREATE INDEX IF NOT EXISTS idx_license_keys_code ON license_keys(key_code)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_license_keys_used ON license_keys(is_used)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_license_keys_expires ON license_keys(expires_at)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_user_premium_subscriptions_user ON user_premium_subscriptions(user_id)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_user_premium_subscriptions_active ON user_premium_subscriptions(is_active)`);
safeExec(`CREATE INDEX IF NOT EXISTS idx_user_premium_subscriptions_expires ON user_premium_subscriptions(expires_at)`);
// Migration: Fix keywords UNIQUE constraint to be per-user instead of global
// This migration recreates the keywords table with the proper constraint
try {
    // Check if the old constraint exists by trying to insert a duplicate
    const hasOldConstraint = (() => {
        try {
            // Try to get table schema
            const pragma = db.prepare("PRAGMA table_info(keywords)").all();
            const indexList = db.prepare("PRAGMA index_list(keywords)").all();
            // Check if there's a unique constraint on just 'term' (old constraint)
            for (const index of indexList) {
                const indexData = index;
                if (indexData.unique) {
                    const indexInfo = db.prepare("PRAGMA index_info(?)").all(indexData.name);
                    if (indexInfo.length === 1 && indexInfo[0].name === 'term') {
                        return true;
                    }
                }
            }
            return false;
        }
        catch {
            return false;
        }
    })();
    if (hasOldConstraint) {
        console.log("Migrating keywords table to fix UNIQUE constraint...");
        // Create new table with correct constraint
        db.exec(`
      CREATE TABLE keywords_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER,
        term TEXT NOT NULL,
        min_price REAL,
        max_price REAL,
        listing_format TEXT,
        include_terms TEXT,
        exclude_terms TEXT,
        match_mode TEXT,
        exclude_sellers TEXT DEFAULT '[]',
        category_id TEXT,
        category_name TEXT,
        seller_username TEXT,
        seller_include INTEGER DEFAULT 0,
        condition_filter TEXT,
        location_filter TEXT,
        shipping_filter TEXT,
        created_at TEXT DEFAULT (datetime('now')),
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(user_id, term)
      )
    `);
        // Copy data from old table, handling duplicates
        db.exec(`
      INSERT INTO keywords_new 
      SELECT DISTINCT * FROM keywords
      WHERE (user_id, term) IN (
        SELECT user_id, term FROM keywords 
        GROUP BY user_id, term
      )
    `);
        // Drop old table and rename new one
        db.exec(`DROP TABLE keywords`);
        db.exec(`ALTER TABLE keywords_new RENAME TO keywords`);
        // Recreate indexes
        db.exec(`CREATE INDEX IF NOT EXISTS idx_keywords_user ON keywords(user_id)`);
        console.log("Keywords table migration completed successfully.");
    }
}
catch (error) {
    console.warn("Keywords table migration failed, continuing with existing schema:", error);
}
// --- Role normalization ------------------------------------------------------
// Convert legacy or invalid roles to our canonical set: 'standard' | 'premium' | 'admin'
try {
    // 'user' (old default) -> 'standard', empty/null -> 'standard'
    db.exec(`
    UPDATE users SET role='standard'
    WHERE role IS NULL OR role='' OR lower(role)='user';
  `);
    // Anything not in the allowed set -> 'standard'
    db.exec(`
    UPDATE users SET role='standard'
    WHERE lower(role) NOT IN ('standard','premium','admin');
  `);
}
catch { /* ignore if users table didn't exist yet, etc. */ }
// --- User profile migration -----------------------------------------------------
// Add new columns for username change tracking if they don't exist
try {
    // Check if last_username_change column exists
    const columns = db.prepare("PRAGMA table_info(users)").all();
    const hasLastUsernameChange = columns.some((col) => col.name === 'last_username_change');
    const hasUsernameChangeCount = columns.some((col) => col.name === 'username_change_count');
    const hasPasswordResetKeyword = columns.some((col) => col.name === 'password_reset_keyword');
    if (!hasLastUsernameChange) {
        db.exec(`ALTER TABLE users ADD COLUMN last_username_change DATETIME DEFAULT NULL`);
    }
    if (!hasUsernameChangeCount) {
        db.exec(`ALTER TABLE users ADD COLUMN username_change_count INTEGER DEFAULT 0`);
    }
    if (!hasPasswordResetKeyword) {
        db.exec(`ALTER TABLE users ADD COLUMN password_reset_keyword TEXT`);
        console.log('✅ Added password_reset_keyword column to users table');
    }
}
catch { /* ignore if migration fails */ }
export default db;

// src/server.ts
import "dotenv/config";
import express from "express";
import cookieSession from "cookie-session";
import bcrypt from "bcryptjs";
import db from "./db.js";
import { getAppToken, searchNewlyListed, getItemDetails, buyingOptionsToFormat, } from "./ebayClientWithRotation.js";
import { getAllApiKeys, getApiKeyById, createApiKey, updateApiKey, deleteApiKey, testApiKey, getApiKeyStats, getRecentApiCallLogs } from "./apiKeyManager.js";
import { sendTelegram } from "./notifier.js";
import { aiKeywordHelper } from "./aiKeywordHelper.js";
import { encryptKeyword, decryptKeyword, verifyKeyword } from "./keywordEncryption.js";
import cron from "node-cron";
import { fileURLToPath } from "url";
import multer from "multer";
import path from "path";
import fs from "fs";
import * as premiumFeatures from "./premiumFeatures.js";
import { createLicenseKey, getAllLicenseKeys, getLicenseKeyCount, getLicenseKeyStats, redeemLicenseKey, getUserPremiumSubscription, getUserPremiumSubscriptions, getPremiumSubscriptionStats, cleanupExpiredSubscriptions, cleanupExpiredLicenseKeys } from './licenseKeys.js';
/* ============================================================================
   Helpers
   ========================================================================== */
function getClientIp(req) {
    const xf = (req.headers?.["x-forwarded-for"] || "");
    if (xf)
        return xf.split(",")[0].trim();
    return req.socket?.remoteAddress || null;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function truncate(s = "", n = 500) {
    const t = String(s).trim().replace(/\s+/g, " ");
    return t.length > n ? t.slice(0, n - 1) + "…" : t;
}
function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function parseNullableNumber(v) {
    if (v === undefined || v === null)
        return null;
    const s = String(v).trim();
    if (!s)
        return null;
    const n = Number(s);
    return Number.isFinite(n) ? n : null;
}
function normalizeFormat(v) {
    const s = String(v || "").toUpperCase();
    if (s === "AUCTION" || s === "FIXED_PRICE")
        return s;
    return null;
}
/** Case-insensitive title-only matching (requires ALL non-trivial tokens). */
function titleMatches(keyword, title) {
    if (!keyword || !title)
        return false;
    const norm = (x) => x.toLowerCase()
        .normalize("NFKD")
        .replace(/[^\p{Letter}\p{Number}\s]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
    const t = norm(title);
    const k = norm(keyword);
    const tokens = k.split(" ").filter((w) => w.length >= 2);
    if (!tokens.length)
        return false;
    return tokens.every((tok) => t.includes(tok));
}
function windowRangeISO(seconds) {
    const to = new Date();
    const from = new Date(to.getTime() - seconds * 1000);
    return { fromISO: from.toISOString(), toISO: to.toISOString() };
}
function parseIdsParam(raw) {
    if (!raw)
        return null;
    const s = String(raw);
    const ids = s
        .split(",")
        .map((x) => Number(x.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
    return ids.length ? ids : null;
}
function onlyUserIds(userId, ids) {
    if (!ids || !ids.length)
        return null;
    const allowed = new Set(qUserKeywordIds.all(userId).map((r) => r.id));
    const filtered = ids.filter((id) => allowed.has(id));
    return filtered.length ? filtered : [];
}
// ---- Time helpers (UK display) -------------------------------
function formatLondon(iso) {
    if (!iso)
        return null;
    const d = new Date(iso);
    if (isNaN(d.getTime()))
        return null;
    return new Intl.DateTimeFormat("en-GB", {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
        timeZone: "Europe/London",
        timeZoneName: "short",
    }).format(d);
}
function formatTimeAgo(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    if (seconds < 60)
        return `${seconds}s ago`;
    if (seconds < 3600)
        return `${Math.floor(seconds / 60)}m ago`;
    if (seconds < 86400)
        return `${Math.floor(seconds / 3600)}h ago`;
    return `${Math.floor(seconds / 86400)}d ago`;
}
function humanTime(ts) {
    if (!ts)
        return "—";
    const d = new Date(ts);
    return d.toLocaleString();
}
// ---- Cron helpers -------------------------------
function validateCronSchedule(schedule) {
    try {
        // Allow admin custom intervals
        if (schedule.startsWith("CUSTOM:")) {
            const interval = parseInt(schedule.split(":")[1]);
            return !isNaN(interval) && interval > 0 && interval <= 60000; // Max 1 minute for safety
        }
        // Basic cron validation - check if it's a valid cron expression
        const parts = schedule.trim().split(/\s+/);
        if (parts.length !== 5)
            return false;
        // Check for empty or invalid parts
        if (parts.some(part => !part || part.trim() === ''))
            return false;
        // Validate using node-cron
        cron.validate(schedule);
        return true;
    }
    catch {
        return false;
    }
}
function getCronDescription(schedule) {
    try {
        if (!schedule || typeof schedule !== 'string') {
            return "Invalid";
        }
        // Handle custom intervals
        if (schedule.startsWith("CUSTOM:")) {
            const parts = schedule.split(":");
            if (parts.length !== 2)
                return "Invalid custom interval";
            const interval = parseInt(parts[1]);
            if (isNaN(interval) || interval <= 0)
                return "Invalid custom interval";
            if (interval < 1000) {
                return `Every ${interval}ms`;
            }
            else if (interval < 60000) {
                return `Every ${interval / 1000} seconds`;
            }
            else {
                return `Every ${interval / 60000} minutes`;
            }
        }
        const parts = schedule.trim().split(/\s+/);
        if (parts.length !== 5)
            return "Invalid";
        const [minute, hour, day, month, weekday] = parts;
        // Common patterns
        if (schedule === "* * * * *")
            return "Every minute";
        if (schedule === "*/2 * * * *")
            return "Every 2 minutes";
        if (schedule === "*/5 * * * *")
            return "Every 5 minutes";
        if (schedule === "*/10 * * * *")
            return "Every 10 minutes";
        if (schedule === "*/15 * * * *")
            return "Every 15 minutes";
        if (schedule === "*/30 * * * *")
            return "Every 30 minutes";
        if (schedule === "0 * * * *")
            return "Every hour";
        if (schedule === "0 */2 * * *")
            return "Every 2 hours";
        if (schedule === "0 */4 * * *")
            return "Every 4 hours";
        if (schedule === "0 */6 * * *")
            return "Every 6 hours";
        if (schedule === "0 */12 * * *")
            return "Every 12 hours";
        if (schedule === "0 0 * * *")
            return "Daily at midnight";
        return "Custom schedule";
    }
    catch (error) {
        console.error("Error in getCronDescription:", error, "for schedule:", schedule);
        return "Invalid";
    }
}
function isCustomInterval(cronSchedule) {
    return cronSchedule.startsWith("CUSTOM:");
}
function getCustomIntervalMs(cronSchedule) {
    if (!isCustomInterval(cronSchedule))
        return 0;
    return parseInt(cronSchedule.split(":")[1]);
}
function getDefaultCronForRole(role) {
    switch (role) {
        case "admin":
            return "*/1 * * * *"; // Every minute
        case "premium":
            return "*/2 * * * *"; // Every 2 minutes
        case "standard":
        default:
            return "*/5 * * * *"; // Every 5 minutes
    }
}
function getCronOptionsForRole(role, userId) {
    // Use premium features system
    return premiumFeatures.getCronOptionsForRole(role, userId);
}
// Import enhanced eBay categories
import { getAllCategories, getTopLevelCategories, suggestCategoriesForKeyword, searchCategoriesByName } from './ebayCategories.js';
// Legacy function for backward compatibility
function getEbayCategories() {
    return getTopLevelCategories();
}
// Enhanced category functions
function findCategoryByName(name) {
    const results = searchCategoriesByName(name);
    return results[0] || null;
}
/* ============================================================================
   Express setup
   ========================================================================== */
const app = express();
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.set("view engine", "ejs");
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.set("views", path.join(__dirname, "views"));
// Serve static files (logo, etc.)
app.use(express.static(path.join(__dirname, "..", "public")));
/* ============================================================================
   Sessions
   ========================================================================== */
app.use(cookieSession({
    name: "sess",
    keys: [process.env.SESSION_KEY_1 || "devkey1", process.env.SESSION_KEY_2 || "devkey2"],
    maxAge: 1000 * 60 * 60 * 24 * 14, // 14 days
    httpOnly: true,
    sameSite: "lax",
    secure: false, // set true behind HTTPS/proxy
}));
/* ============================================================================
   ENV
   ========================================================================== */
const EBAY_ENV = process.env.EBAY_ENV || "PROD";
const EBAY_CLIENT_ID = process.env.EBAY_CLIENT_ID || "";
const EBAY_CLIENT_SECRET = process.env.EBAY_CLIENT_SECRET || "";
const EBAY_OAUTH_SCOPE = process.env.EBAY_OAUTH_SCOPE || "https://api.ebay.com/oauth/api_scope";
const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || "";
// NOTE: still a single global chat; later store per-user chat IDs
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID || "";
const PORT = Number(process.env.PORT || 3000);
const CRON_SCHEDULE = process.env.CRON_SCHEDULE || "*/2 * * * *"; // every 2 minutes
const WINDOW_SECONDS = process.env.WINDOW_SECONDS ? Number(process.env.WINDOW_SECONDS) : 180; // newly-listed lookback
const SEARCH_LIMIT = process.env.SEARCH_LIMIT ? Number(process.env.SEARCH_LIMIT) : 50; // page size
// Global fallbacks (GBP) if a keyword has no specific values
const DEFAULT_MIN_PRICE = process.env.MIN_PRICE ? Number(process.env.MIN_PRICE) : undefined;
const DEFAULT_MAX_PRICE = process.env.MAX_PRICE ? Number(process.env.MAX_PRICE) : undefined;
// "AUCTION" or "FIXED_PRICE"
const DEFAULT_FORMAT = process.env.LISTING_FORMAT || undefined;
/* ============================================================================
   DB bootstrap & migrations (light)
   ========================================================================== */
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN min_price REAL`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN max_price REAL`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN listing_format TEXT`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN user_id INTEGER`);
}
catch { }
try {
    db.exec?.(`CREATE INDEX IF NOT EXISTS idx_keywords_user ON keywords(user_id)`);
}
catch { }
// Advanced filter columns
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN category_id TEXT`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN category_name TEXT`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN seller_username TEXT`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN seller_include INTEGER DEFAULT 1`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN condition_filter TEXT`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN location_filter TEXT`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE keywords ADD COLUMN shipping_filter TEXT`);
}
catch { }
// Add columns for went-live + created timestamps (safe if already added)
try {
    db.exec?.(`ALTER TABLE alerts_log ADD COLUMN item_start_utc TEXT`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE alerts_log ADD COLUMN item_created_utc TEXT`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE alerts_log ADD COLUMN user_id INTEGER`);
}
catch { }
try {
    db.exec?.(`CREATE INDEX IF NOT EXISTS idx_alerts_user ON alerts_log(user_id)`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE alerts_log ADD COLUMN feed_cleared INTEGER DEFAULT 0`);
}
catch { }
try {
    db.exec?.(`ALTER TABLE alerts_log ADD COLUMN image_url TEXT`);
}
catch { }
try {
    db.exec?.(`CREATE INDEX IF NOT EXISTS idx_alerts_feed_cleared ON alerts_log(user_id, feed_cleared)`);
}
catch { }
// users table (minimal) + columns
try {
    db.exec?.(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      role TEXT DEFAULT 'standard',
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_login DATETIME
    );
  `);
}
catch { }
try {
    db.exec?.(`ALTER TABLE users ADD COLUMN last_ip TEXT`);
}
catch { } // may already exist
try {
    db.exec?.(`ALTER TABLE users ADD COLUMN password_reset_keyword TEXT`);
}
catch { } // may already exist
try {
    db.exec?.(`ALTER TABLE users ADD COLUMN cron_schedule TEXT`);
}
catch { } // user-specific cron schedule
try {
    db.exec?.(`UPDATE users SET role='standard' WHERE role IS NULL OR role='' OR lower(role) NOT IN ('standard','premium','admin')`);
}
catch { }
try {
    db.exec?.(`UPDATE users SET is_active=1 WHERE is_active IS NULL`);
}
catch { }
// Notifications table migration
try {
    db.exec?.(`
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      pages TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'normal',
      is_active INTEGER DEFAULT 1,
      is_dismissible INTEGER DEFAULT 1,
      start_date DATETIME,
      end_date DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
}
catch { }
try {
    db.exec?.(`CREATE INDEX IF NOT EXISTS idx_notifications_active ON notifications(is_active)`);
}
catch { }
try {
    db.exec?.(`CREATE INDEX IF NOT EXISTS idx_notifications_priority ON notifications(priority)`);
}
catch { }
try {
    db.exec?.(`CREATE INDEX IF NOT EXISTS idx_notifications_dates ON notifications(start_date, end_date)`);
}
catch { }
/* ============================================================================
   Prepared statements (per-user)
   ========================================================================== */
const qUserKeywords = db.prepare(`
  SELECT id, term, min_price, max_price, listing_format, 
         category_id, category_name, seller_username, seller_include,
         condition_filter, location_filter, shipping_filter, exclude_sellers, created_at
  FROM keywords
  WHERE user_id = ?
  ORDER BY created_at DESC
`);
const insertKeyword = db.prepare(`INSERT INTO keywords (term, user_id) VALUES (?, ?)`);
const updateKeywordByUser = db.prepare(`
  UPDATE keywords
  SET min_price = ?, max_price = ?, listing_format = ?,
      category_id = ?, category_name = ?, seller_username = ?, seller_include = ?,
      condition_filter = ?, location_filter = ?, shipping_filter = ?, exclude_sellers = ?
  WHERE id = ? AND user_id = ?
`);
const deleteKeywordByUser = db.prepare(`DELETE FROM keywords WHERE id = ? AND user_id = ?`);
const qUserKeywordIds = db.prepare(`SELECT id FROM keywords WHERE user_id = ?`);
const qUserOwnsKeyword = db.prepare(`SELECT 1 FROM keywords WHERE id = ? AND user_id = ?`);
const qSeen = db.prepare(`SELECT 1 FROM seen_items WHERE keyword_id = ? AND item_id = ?`);
const markSeen = db.prepare(`INSERT OR IGNORE INTO seen_items (keyword_id, item_id) VALUES (?, ?)`);
const qSeenGlobal = db.prepare(`SELECT 1 FROM global_seen WHERE item_id = ?`);
const markSeenGlobal = db.prepare(`INSERT OR IGNORE INTO global_seen (item_id) VALUES (?)`);
const qUserSeenGlobal = db.prepare(`SELECT 1 FROM user_seen_global WHERE user_id = ? AND item_id = ?`);
const markUserSeenGlobal = db.prepare(`INSERT OR IGNORE INTO user_seen_global (user_id, item_id) VALUES (?, ?)`);
// INSERT updated with new columns
const insertLogUser = db.prepare(`
  INSERT INTO alerts_log
  (keyword_id, item_id, title, description, price_value, price_currency, listing_format, url,
   item_start_utc, item_created_utc, user_id)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
// Logs page queries
const qUserLogsPage = db.prepare(`
  SELECT l.id, l.sent_at, k.term AS keyword, l.title, l.price_value, l.price_currency,
         l.listing_format, l.url, l.item_start_utc, l.item_created_utc
  FROM alerts_log l
  LEFT JOIN keywords k ON k.user_id = l.user_id AND k.id = l.keyword_id
  WHERE l.user_id = ?
  ORDER BY l.sent_at DESC
  LIMIT ? OFFSET ?
`);
// Alert feed queries (excludes feed_cleared alerts)
const qUserAlertsFeed = db.prepare(`
  SELECT l.id, l.sent_at, k.term AS keyword, l.title, l.description, l.price_value, l.price_currency,
         l.listing_format, l.url, l.item_start_utc, l.item_created_utc, l.image_url
  FROM alerts_log l
  LEFT JOIN keywords k ON k.user_id = l.user_id AND k.id = l.keyword_id
  WHERE l.user_id = ? AND (l.feed_cleared IS NULL OR l.feed_cleared = 0)
  ORDER BY l.sent_at DESC
  LIMIT ? OFFSET ?
`);
const qUserLogsCount = db.prepare(`SELECT COUNT(*) AS c FROM alerts_log WHERE user_id = ?`);
const qUserAlertsFeedCount = db.prepare(`SELECT COUNT(*) AS c FROM alerts_log WHERE user_id = ? AND (feed_cleared IS NULL OR feed_cleared = 0)`);
// API call logging prepared statements
const insertApiCall = db.prepare(`
  INSERT INTO api_calls (endpoint, method, status_code, response_time_ms, user_id, keyword_id, error_message)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);
const getApiCallStats = db.prepare(`
  SELECT 
    COUNT(*) as total_calls,
    COUNT(CASE WHEN status_code >= 200 AND status_code < 300 THEN 1 END) as successful_calls,
    COUNT(CASE WHEN status_code >= 400 THEN 1 END) as error_calls,
    COUNT(CASE WHEN status_code = 429 THEN 1 END) as rate_limit_calls,
    AVG(response_time_ms) as avg_response_time,
    MAX(created_at) as last_call
  FROM api_calls
  WHERE created_at >= datetime('now', '-24 hours')
`);
const getApiCallsByHour = db.prepare(`
  SELECT 
    strftime('%H', created_at) as hour,
    COUNT(*) as call_count
  FROM api_calls
  WHERE created_at >= datetime('now', '-24 hours')
  GROUP BY strftime('%H', created_at)
  ORDER BY hour
`);
function normRole(r) {
    const s = String(r || "").toLowerCase();
    if (s === "admin")
        return "admin";
    if (s === "premium")
        return "premium";
    return "standard";
}
function getUserById(id) {
    const row = db.prepare("SELECT id, username, email, role, is_active, cron_schedule, last_username_change, username_change_count, password_hash FROM users WHERE id = ?").get(id);
    if (!row)
        return null;
    row.role = normRole(row.role);
    return row;
}
function getUserByIdentifier(identifier) {
    const row = db
        .prepare("SELECT * FROM users WHERE lower(username)=lower(?) OR lower(email)=lower(?)")
        .get(identifier, identifier);
    if (!row)
        return null;
    row.role = normRole(row.role);
    return row;
}
function attachUser(req, _res, next) {
    req.user = req.session?.uid ? getUserById(req.session.uid) : null;
    next();
}
function requireAuth(req, res, next) {
    if (!req.session?.uid) {
        const nextUrl = encodeURIComponent(req.originalUrl || "/");
        return res.redirect(`/login?next=${nextUrl}`);
    }
    // Ensure req.user is populated
    if (!req.user) {
        req.user = getUserById(req.session.uid);
        if (!req.user) {
            // User doesn't exist in database, clear session
            req.session = null;
            const nextUrl = encodeURIComponent(req.originalUrl || "/");
            return res.redirect(`/login?next=${nextUrl}`);
        }
    }
    next();
}
function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.session?.uid) {
            const nextUrl = encodeURIComponent(req.originalUrl || "/");
            return res.redirect(`/login?next=${nextUrl}`);
        }
        if (!roles.includes(normRole(req.user?.role))) {
            return res.status(403).send("Forbidden: insufficient role.");
        }
        next();
    };
}
const requireAdmin = requireRole("admin");
// Helper function to create permission errors
function createPermissionError(message, statusCode = 403) {
    const error = new Error(message);
    error.status = statusCode;
    return error;
}
// Helper function to require premium access
function requirePremium(req, res, next) {
    if (!req.session?.uid) {
        const nextUrl = encodeURIComponent(req.originalUrl || "/");
        return res.redirect(`/login?next=${nextUrl}`);
    }
    // Ensure req.user is populated
    if (!req.user) {
        req.user = getUserById(req.session.uid);
        if (!req.user) {
            req.session.uid = null;
            const nextUrl = encodeURIComponent(req.originalUrl || "/");
            return res.redirect(`/login?next=${nextUrl}`);
        }
    }
    // Check if user has premium access (either role or active subscription)
    if (!premiumFeatures.hasPremiumAccess(req.user.id, req.user.role)) {
        const error = createPermissionError("Premium access required. Please upgrade your account to access this feature.");
        return next(error);
    }
    next();
}
// API call logging function
function logApiCall(endpoint, method, statusCode, responseTimeMs, userId, keywordId, errorMessage) {
    try {
        insertApiCall.run(endpoint, method, statusCode, responseTimeMs, userId || null, keywordId || null, errorMessage || null);
    }
    catch (error) {
        console.error('Error logging API call:', error);
    }
}
app.use(attachUser);
/* ============================================================================
   Auth Routes (public)
   ========================================================================== */
// Unified auth page
app.get("/auth", (req, res) => {
    if (req.user)
        return res.redirect("/");
    const tab = req.query.tab || 'login';
    res.render("auth", {
        activeTab: tab,
        loginError: null,
        loginValues: { identifier: "" },
        registerError: null,
        registerValues: { username: "", email: "" },
        resetError: null,
        resetSuccess: false,
        resetValues: { username: "", email: "" },
        showPasswordFields: false
    });
});
app.get("/register", (req, res) => {
    if (req.user)
        return res.redirect("/");
    res.redirect("/auth?tab=register");
});
app.post("/register", async (req, res) => {
    const { username, email, password, resetKeyword } = req.body;
    if (!username || !email || !password || !resetKeyword) {
        return res.status(400).render("auth", {
            activeTab: 'register',
            loginError: null,
            loginValues: { identifier: "" },
            registerError: "Please fill all fields including the security keyword.",
            registerValues: { username: username || "", email: email || "" },
            resetError: null,
            resetSuccess: false,
            resetValues: { username: "", email: "" },
            showPasswordFields: false
        });
    }
    if (password.length < 6) {
        return res.status(400).render("auth", {
            activeTab: 'register',
            loginError: null,
            loginValues: { identifier: "" },
            registerError: "Password must be at least 6 characters.",
            registerValues: { username, email },
            resetError: null,
            resetSuccess: false,
            resetValues: { username: "", email: "" },
            showPasswordFields: false
        });
    }
    if (resetKeyword.length < 3) {
        return res.status(400).render("auth", {
            activeTab: 'register',
            loginError: null,
            loginValues: { identifier: "" },
            registerError: "Security keyword must be at least 3 characters.",
            registerValues: { username, email },
            resetError: null,
            resetSuccess: false,
            resetValues: { username: "", email: "" },
            showPasswordFields: false
        });
    }
    try {
        const hash = await bcrypt.hash(String(password), 10);
        const encryptedKeyword = encryptKeyword(String(resetKeyword));
        const info = db.prepare("INSERT INTO users (username, email, password_hash, password_reset_keyword) VALUES (?,?,?,?)").run(String(username).trim(), String(email).trim(), hash, encryptedKeyword);
        // Optional: First user becomes admin automatically
        const adminExists = db.prepare("SELECT 1 FROM users WHERE lower(role)='admin' LIMIT 1").get();
        if (!adminExists)
            db.prepare("UPDATE users SET role='admin' WHERE id=?").run(Number(info.lastInsertRowid));
        req.session.uid = Number(info.lastInsertRowid);
        res.redirect("/");
    }
    catch (e) {
        const msg = (typeof e?.message === "string" && e.message.includes("UNIQUE"))
            ? "Username or email already in use."
            : "Could not create account.";
        return res.status(400).render("auth", {
            activeTab: 'register',
            loginError: null,
            loginValues: { identifier: "" },
            registerError: msg,
            registerValues: { username, email },
            resetError: null,
            resetSuccess: false,
            resetValues: { username: "", email: "" },
            showPasswordFields: false
        });
    }
});
app.get("/login", (req, res) => {
    if (req.user)
        return res.redirect("/");
    res.redirect("/auth?tab=login");
});
app.post("/login", async (req, res) => {
    const { identifier, password, next } = req.body;
    console.log('🔐 Login attempt:', {
        identifier: identifier?.substring(0, 10) + '...',
        passwordLength: password?.length,
        timestamp: new Date().toISOString()
    });
    if (!identifier || !password) {
        console.log('❌ Missing credentials');
        return res.status(400).render("auth", {
            activeTab: 'login',
            loginError: "Enter your username/email and password.",
            loginValues: { identifier: identifier || "" },
            registerError: null,
            registerValues: { username: "", email: "" },
            resetError: null,
            resetSuccess: false,
            resetValues: { username: "", email: "" },
            showPasswordFields: false
        });
    }
    const user = getUserByIdentifier(String(identifier).trim());
    console.log('👤 User lookup result:', {
        found: !!user,
        hasPasswordHash: !!user?.password_hash,
        userId: user?.id,
        username: user?.username
    });
    if (!user || !user.password_hash) {
        console.log('❌ User not found or no password hash');
        return res.status(401).render("auth", {
            activeTab: 'login',
            loginError: "Invalid credentials.",
            loginValues: { identifier },
            registerError: null,
            registerValues: { username: "", email: "" },
            resetError: null,
            resetSuccess: false,
            resetValues: { username: "", email: "" },
            showPasswordFields: false
        });
    }
    const ok = await bcrypt.compare(String(password), user.password_hash);
    console.log('🔍 Password comparison result:', {
        isValid: ok,
        passwordLength: password.length,
        hashLength: user.password_hash.length,
        storedHash: user.password_hash.substring(0, 20) + '...',
        password: password.substring(0, 3) + '...'
    });
    if (!ok) {
        console.log('❌ Password comparison failed');
        return res.status(401).render("auth", {
            activeTab: 'login',
            loginError: "Invalid credentials.",
            loginValues: { identifier },
            registerError: null,
            registerValues: { username: "", email: "" },
            resetError: null,
            resetSuccess: false,
            resetValues: { username: "", email: "" },
            showPasswordFields: false
        });
    }
    if (user.is_active === 0) {
        console.log('❌ Account disabled');
        return res.status(403).render("auth", {
            activeTab: 'login',
            loginError: "Your account is disabled.",
            loginValues: { identifier },
            registerError: null,
            registerValues: { username: "", email: "" },
            resetError: null,
            resetSuccess: false,
            resetValues: { username: "", email: "" },
            showPasswordFields: false
        });
    }
    console.log('✅ Login successful for user:', user.username);
    // record IP and last_login
    try {
        const ip = getClientIp(req);
        db.prepare("UPDATE users SET last_login = CURRENT_TIMESTAMP, last_ip = ? WHERE id = ?")
            .run(ip, user.id);
    }
    catch { }
    req.session.uid = user.id;
    res.redirect(next || "/");
});
app.post("/logout", (req, res) => {
    req.session = null;
    res.redirect("/login");
});
/* ============================================================================
   Password Reset Routes (public) - Keyword-Based
   ========================================================================== */
// Forgot password page
app.get("/forgot-password", (req, res) => {
    if (req.user)
        return res.redirect("/");
    res.redirect("/auth?tab=reset");
});
// Handle password reset form submission
app.post("/reset-password", async (req, res) => {
    const { username, email, resetKeyword, newPassword, confirmPassword } = req.body;
    // Validate required fields
    if (!username || !email || !resetKeyword) {
        return res.render("auth", {
            activeTab: 'reset',
            loginError: null,
            loginValues: { identifier: "" },
            registerError: null,
            registerValues: { username: "", email: "" },
            resetError: "Please fill in all fields",
            resetSuccess: false,
            resetValues: { username: username || '', email: email || '' },
            showPasswordFields: false
        });
    }
    try {
        // Find user by username and email
        const user = db.prepare(`
      SELECT id, username, email, password_reset_keyword 
      FROM users 
      WHERE LOWER(username) = LOWER(?) AND LOWER(email) = LOWER(?)
    `).get(username.trim(), email.trim());
        if (!user) {
            return res.render("auth", {
                activeTab: 'reset',
                loginError: null,
                loginValues: { identifier: "" },
                registerError: null,
                registerValues: { username: "", email: "" },
                resetError: "Invalid username or email. Please check your information and try again.",
                resetSuccess: false,
                resetValues: { username, email },
                showPasswordFields: false
            });
        }
        // Check if user has a security keyword set
        if (!user.password_reset_keyword) {
            return res.render("auth", {
                activeTab: 'reset',
                loginError: null,
                loginValues: { identifier: "" },
                registerError: null,
                registerValues: { username: "", email: "" },
                resetError: "Your account doesn't have a security keyword set. Please contact administrator.",
                resetSuccess: false,
                resetValues: { username, email },
                showPasswordFields: false
            });
        }
        // Verify the security keyword
        const keywordMatch = verifyKeyword(resetKeyword, user.password_reset_keyword);
        if (!keywordMatch) {
            return res.render("auth", {
                activeTab: 'reset',
                loginError: null,
                loginValues: { identifier: "" },
                registerError: null,
                registerValues: { username: "", email: "" },
                resetError: "Incorrect security keyword. Please try again.",
                resetSuccess: false,
                resetValues: { username, email },
                showPasswordFields: false
            });
        }
        // If we don't have new password yet, show password fields
        if (!newPassword) {
            return res.render("auth", {
                activeTab: 'reset',
                loginError: null,
                loginValues: { identifier: "" },
                registerError: null,
                registerValues: { username: "", email: "" },
                resetError: null,
                resetSuccess: false,
                resetValues: { username, email },
                showPasswordFields: true
            });
        }
        // Validate new password
        if (newPassword.length < 6) {
            return res.render("auth", {
                activeTab: 'reset',
                loginError: null,
                loginValues: { identifier: "" },
                registerError: null,
                registerValues: { username: "", email: "" },
                resetError: "Password must be at least 6 characters long",
                resetSuccess: false,
                resetValues: { username, email },
                showPasswordFields: true
            });
        }
        if (newPassword !== confirmPassword) {
            return res.render("auth", {
                activeTab: 'reset',
                loginError: null,
                loginValues: { identifier: "" },
                registerError: null,
                registerValues: { username: "", email: "" },
                resetError: "Passwords do not match",
                resetSuccess: false,
                resetValues: { username, email },
                showPasswordFields: true
            });
        }
        // Hash new password and update
        const hash = await bcrypt.hash(newPassword, 10);
        db.prepare("UPDATE users SET password_hash = ? WHERE id = ?")
            .run(hash, user.id);
        console.log(`✅ Password reset successful for user: ${user.username} (${user.email})`);
        res.render("auth", {
            activeTab: 'reset',
            loginError: null,
            loginValues: { identifier: "" },
            registerError: null,
            registerValues: { username: "", email: "" },
            resetError: null,
            resetSuccess: true,
            resetValues: { username: '', email: '' },
            showPasswordFields: false
        });
    }
    catch (error) {
        console.error('Error in password reset:', error);
        res.render("auth", {
            activeTab: 'reset',
            loginError: null,
            loginValues: { identifier: "" },
            registerError: null,
            registerValues: { username: "", email: "" },
            resetError: "An error occurred. Please try again later.",
            resetSuccess: false,
            resetValues: { username: username || '', email: email || '' },
            showPasswordFields: false
        });
    }
});
/* ============================================================================
   UI Routes (protected)
   ========================================================================== */
app.get("/", requireAuth, (_req, res) => res.redirect("/keywords"));
app.get("/keywords", requireAuth, (req, res) => {
    try {
        const keywords = qUserKeywords.all(req.user.id);
        const categories = getAllCategories();
        res.render("keywords", { keywords, user: req.user, categories });
    }
    catch (error) {
        console.error('Error in keywords route:', error);
        res.status(500).send('Internal server error');
    }
});
// API endpoint for category suggestions based on keyword
app.get("/api/categories/suggest", requireAuth, (req, res) => {
    try {
        const keyword = req.query.keyword;
        if (!keyword || keyword.trim().length < 2) {
            return res.json({ success: true, suggestions: [] });
        }
        const suggestions = suggestCategoriesForKeyword(keyword.trim());
        res.json({
            success: true,
            suggestions: suggestions.map(cat => ({
                id: cat.id,
                name: cat.name,
                level: cat.level,
                leafCategory: cat.leafCategory
            }))
        });
    }
    catch (error) {
        console.error('Error getting category suggestions:', error);
        res.status(500).json({ success: false, error: 'Failed to get suggestions' });
    }
});
// API endpoint for searching categories
app.get("/api/categories/search", requireAuth, (req, res) => {
    try {
        const query = req.query.q;
        if (!query || query.trim().length < 2) {
            return res.json({ success: true, categories: [] });
        }
        const results = searchCategoriesByName(query.trim());
        res.json({
            success: true,
            categories: results.map(cat => ({
                id: cat.id,
                name: cat.name,
                level: cat.level,
                leafCategory: cat.leafCategory
            }))
        });
    }
    catch (error) {
        console.error('Error searching categories:', error);
        res.status(500).json({ success: false, error: 'Failed to search categories' });
    }
});
// API endpoint to get all categories (for dropdown population)
app.get("/api/categories", requireAuth, (req, res) => {
    try {
        const level = req.query.level ? parseInt(req.query.level) : undefined;
        const parentId = req.query.parent;
        let categories;
        if (level) {
            categories = getAllCategories().filter(cat => cat.level === level);
        }
        else if (parentId) {
            categories = getAllCategories().filter(cat => cat.parentId === parentId);
        }
        else {
            categories = getAllCategories();
        }
        res.json({
            success: true,
            categories: categories.map(cat => ({
                id: cat.id,
                name: cat.name,
                level: cat.level,
                parentId: cat.parentId,
                leafCategory: cat.leafCategory
            }))
        });
    }
    catch (error) {
        console.error('Error getting categories:', error);
        res.status(500).json({ success: false, error: 'Failed to get categories' });
    }
});
// API endpoint for user's alert feed
app.get("/api/alerts/feed", requireAuth, (req, res) => {
    try {
        const userId = req.user.id;
        const limit = parseInt(req.query.limit) || 20;
        const offset = parseInt(req.query.offset) || 0;
        // Get user's alerts with keyword information (only non-cleared alerts)
        const alerts = qUserAlertsFeed.all(userId, limit, offset);
        // Get total count for pagination (only non-cleared alerts)
        const totalCount = qUserAlertsFeedCount.get(userId);
        res.json({
            success: true,
            alerts: alerts.map(alert => ({
                id: alert.id,
                itemId: alert.item_id,
                title: alert.title,
                description: alert.description,
                price: {
                    value: alert.price_value,
                    currency: alert.price_currency
                },
                listingFormat: alert.listing_format,
                url: alert.url,
                sentAt: alert.sent_at,
                keyword: alert.keyword_term,
                imageUrl: alert.image_url
            })),
            pagination: {
                total: totalCount.c,
                limit,
                offset,
                hasMore: offset + limit < totalCount.c
            }
        });
    }
    catch (error) {
        console.error('Error getting alert feed:', error);
        res.status(500).json({ success: false, error: 'Failed to get alert feed' });
    }
});
// API endpoint for updating keywords (for advanced search)
app.put("/api/keywords/:id", requireAuth, async (req, res) => {
    const id = Number(req.params.id);
    // Check if user owns the keyword or is an admin
    const user = getUserById(req.user.id);
    const ownsKeyword = qUserOwnsKeyword.get(id, req.user.id);
    if (!ownsKeyword && (!user || user.role !== 'admin')) {
        return res.status(404).json({ success: false, error: "Keyword not found" });
    }
    console.log("API: Updating keyword", id, "with body:", req.body);
    const min = parseNullableNumber(req.body.min_price);
    const max = parseNullableNumber(req.body.max_price);
    const fmt = normalizeFormat(req.body.listing_format);
    // Validate price range
    if (min !== null && max !== null && min > max) {
        return res.status(400).json({
            success: false,
            error: "Minimum price cannot be greater than maximum price"
        });
    }
    // Validate individual prices
    if (min !== null && min < 0) {
        return res.status(400).json({
            success: false,
            error: "Minimum price must be a positive number"
        });
    }
    if (max !== null && max < 0) {
        return res.status(400).json({
            success: false,
            error: "Maximum price must be a positive number"
        });
    }
    // Advanced filters
    const categoryId = String(req.body.category_id || "").trim() || null;
    const categoryName = String(req.body.category_name || "").trim() || null;
    const sellerUsername = String(req.body.seller_username || "").trim() || null;
    const sellerInclude = req.body.seller_include === "1" ? 1 : 0;
    const condition = String(req.body.condition_filter || "").trim() || null;
    const location = String(req.body.location_filter || "").trim() || null;
    const shipping = String(req.body.shipping_filter || "").trim() || null;
    // Handle exclude sellers - parse JSON array or create from comma-separated string
    let excludeSellers = '[]';
    if (req.body.exclude_sellers && req.body.exclude_sellers.trim()) {
        try {
            // Try to parse as JSON first
            const parsed = JSON.parse(req.body.exclude_sellers);
            if (Array.isArray(parsed)) {
                excludeSellers = JSON.stringify(parsed.filter(s => s && typeof s === 'string').map(s => s.trim()).filter(s => s));
            }
        }
        catch {
            // If not JSON, treat as comma-separated string
            const sellers = String(req.body.exclude_sellers).split(',').map(s => s.trim()).filter(s => s);
            excludeSellers = JSON.stringify(sellers);
        }
    }
    // Handle include/exclude terms
    const includeTerms = String(req.body.include_terms || "").trim() || null;
    const excludeTerms = String(req.body.exclude_terms || "").trim() || null;
    const matchMode = String(req.body.match_mode || "ALL").trim();
    // Check if user is trying to set advanced filters
    const hasAdvancedFilters = categoryId || sellerUsername || condition || location || shipping || excludeSellers !== '[]' || includeTerms || excludeTerms;
    if (hasAdvancedFilters) {
        // Check if user has premium or admin access
        const user = getUserById(req.user.id);
        if (!user || (user.role !== 'premium' && user.role !== 'admin')) {
            console.log("Non-premium user attempted to set advanced filters:", req.user.id);
            return res.status(403).json({
                success: false,
                error: "Advanced filters are only available for Premium and Admin users",
                upgradeRequired: true
            });
        }
    }
    console.log("API: Advanced filters:", {
        categoryId, categoryName, sellerUsername, sellerInclude, condition, location, shipping, excludeSellers, includeTerms, excludeTerms, matchMode
    });
    try {
        const updates = [];
        const values = [];
        // Basic fields
        updates.push('term = ?');
        values.push(String(req.body.term || "").trim());
        updates.push('min_price = ?');
        values.push(min);
        updates.push('max_price = ?');
        values.push(max);
        updates.push('listing_format = ?');
        values.push(fmt);
        // Check which columns exist in the keywords table for dynamic updates
        const tableInfo = db.prepare("PRAGMA table_info(keywords)").all();
        const existingColumns = tableInfo.map(col => col.name);
        // Advanced filter fields
        if (existingColumns.includes('category_id')) {
            updates.push('category_id = ?');
            values.push(categoryId);
        }
        if (existingColumns.includes('category_name')) {
            updates.push('category_name = ?');
            values.push(categoryName);
        }
        if (existingColumns.includes('seller_username')) {
            updates.push('seller_username = ?');
            values.push(sellerUsername);
        }
        if (existingColumns.includes('seller_include')) {
            updates.push('seller_include = ?');
            values.push(sellerInclude);
        }
        if (existingColumns.includes('condition_filter')) {
            updates.push('condition_filter = ?');
            values.push(condition);
        }
        if (existingColumns.includes('location_filter')) {
            updates.push('location_filter = ?');
            values.push(location);
        }
        if (existingColumns.includes('shipping_filter')) {
            updates.push('shipping_filter = ?');
            values.push(shipping);
        }
        if (existingColumns.includes('exclude_sellers')) {
            updates.push('exclude_sellers = ?');
            values.push(excludeSellers);
        }
        if (existingColumns.includes('include_terms')) {
            updates.push('include_terms = ?');
            values.push(includeTerms);
        }
        if (existingColumns.includes('exclude_terms')) {
            updates.push('exclude_terms = ?');
            values.push(excludeTerms);
        }
        if (existingColumns.includes('match_mode')) {
            updates.push('match_mode = ?');
            values.push(matchMode);
        }
        if (existingColumns.includes('updated_at')) {
            updates.push('updated_at = datetime(\'now\')');
        }
        if (updates.length === 0) {
            throw new Error('No columns available to update');
        }
        // Use different WHERE clause for admin users vs regular users
        if (user && user.role === 'admin') {
            // Admin can update any keyword
            values.push(id);
            db.prepare(`UPDATE keywords SET ${updates.join(', ')} WHERE id = ?`).run(...values);
        }
        else {
            // Regular users can only update their own keywords
            values.push(id, req.user.id);
            db.prepare(`UPDATE keywords SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`).run(...values);
        }
        console.log("API: Keyword updated successfully");
        // Auto-restart the keyword to apply changes
        try {
            const sniperService = (await import('./sniperService.js')).default;
            // First stop any existing search for this keyword
            const stopResult = await sniperService.stopSniperSearchByKeyword(req.user.id, id);
            if (stopResult.success) {
                console.log(`🛑 API: Stopped existing search for keyword ID ${id}`);
            }
            // Then start a new search with updated settings
            const cronSchedule = '*/2 * * * *'; // Default schedule
            const startResult = await sniperService.startSniperSearch(req.user.id, [id], cronSchedule);
            if (startResult.success) {
                console.log(`🚀 API: Auto-restarted keyword ID ${id} for user ${req.user.id}`);
            }
            else {
                console.log(`⚠️ API: Failed to auto-restart keyword ID ${id}: ${startResult.error}`);
            }
        }
        catch (error) {
            console.log(`⚠️ API: Error auto-restarting keyword ID ${id}:`, error);
        }
        res.json({ success: true, message: "Keyword updated successfully" });
    }
    catch (e) {
        console.error("API: Update keyword failed:", e.message);
        return res.status(500).json({ success: false, error: "Failed to update keyword" });
    }
});
// Server-Sent Events for live alert updates
const alertSubscribers = new Map();
// Add new alert subscriber
function addAlertSubscriber(userId, res) {
    if (!alertSubscribers.has(userId)) {
        alertSubscribers.set(userId, new Set());
    }
    alertSubscribers.get(userId).add(res);
    // Remove subscriber when connection closes
    res.on('close', () => {
        const subscribers = alertSubscribers.get(userId);
        if (subscribers) {
            subscribers.delete(res);
            if (subscribers.size === 0) {
                alertSubscribers.delete(userId);
            }
        }
    });
}
// Broadcast new alert to subscribers
export function broadcastNewAlert(userId, alert) {
    const subscribers = alertSubscribers.get(userId);
    if (subscribers) {
        const message = `data: ${JSON.stringify(alert)}\n\n`;
        subscribers.forEach(res => {
            try {
                res.write(message);
            }
            catch (error) {
                // Remove broken connections
                subscribers.delete(res);
            }
        });
    }
}
// SSE endpoint for live alert updates
app.get('/api/alerts/live', requireAuth, (req, res) => {
    const userId = req.user.id;
    // Set SSE headers
    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Cache-Control'
    });
    // Send initial connection message
    res.write('data: {"type": "connected"}\n\n');
    // Add to subscribers
    addAlertSubscriber(userId, res);
    // Keep connection alive with periodic ping
    const pingInterval = setInterval(() => {
        try {
            res.write('data: {"type": "ping"}\n\n');
        }
        catch (error) {
            clearInterval(pingInterval);
        }
    }, 30000); // Ping every 30 seconds
    // Clean up on close
    res.on('close', () => {
        clearInterval(pingInterval);
    });
});
// API endpoint to clear user's alerts
app.delete("/api/alerts/clear", requireAuth, (req, res) => {
    try {
        const userId = req.user.id;
        // Mark user's alerts as cleared from feed (but keep them in logs)
        const result = db.prepare("UPDATE alerts_log SET feed_cleared = 1 WHERE user_id = ? AND (feed_cleared IS NULL OR feed_cleared = 0)").run(userId);
        res.json({
            success: true,
            message: `Cleared ${result.changes} alerts from feed`,
            clearedCount: result.changes
        });
    }
    catch (error) {
        console.error('Error clearing alerts:', error);
        res.status(500).json({ success: false, error: 'Failed to clear alerts' });
    }
});
// User's active sniper searches - NEW REDESIGNED SYSTEM
app.get("/user/active-searches.json", requireAuth, (req, res) => {
    try {
        const userId = req.user.id;
        const user = getUserById(userId);
        if (!user || user.is_active === 0) {
            console.log(`DEBUG: User ${userId} not found or inactive`);
            return res.json({ searches: [] });
        }
        // Sniper monitor functionality removed - return empty searches
        return res.json({ searches: [] });
    }
    catch (error) {
        console.error('Error getting user active searches:', error);
        res.status(500).json({ searches: [] });
    }
});
// User's notification status
app.get("/user/notification-status.json", requireAuth, (req, res) => {
    try {
        const userId = req.user.id;
        // Check if user has an active Telegram configuration
        const telegramConfig = db.prepare("SELECT * FROM user_telegram_config WHERE user_id = ? AND is_active = 1").get(userId);
        const configured = !!(telegramConfig && telegramConfig.bot_token && telegramConfig.chat_id);
        res.json({ configured });
    }
    catch (error) {
        console.error('Error getting user notification status:', error);
        res.status(500).json({ configured: false });
    }
});
// Get user keywords for sniper search modal
app.get("/user/keywords-for-sniper", requireAuth, (req, res) => {
    try {
        const userId = req.user.id;
        const keywords = qUserKeywords.all(userId);
        res.json({
            success: true,
            keywords: keywords.map(k => ({
                id: k.id,
                term: k.term,
                minPrice: k.min_price,
                maxPrice: k.max_price,
                listingFormat: k.listing_format
            }))
        });
    }
    catch (error) {
        console.error('Error fetching user keywords:', error);
        res.status(500).json({ success: false, error: "Failed to fetch keywords" });
    }
});
// Start user's sniper search - NEW REDESIGNED SYSTEM
app.post("/user/start-sniper", requireAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const user = getUserById(userId);
        if (!user || user.is_active === 0) {
            return res.status(400).json({ success: false, error: "User not found or inactive" });
        }
        // Check if user has keywords
        const keywordCount = db.prepare("SELECT COUNT(*) as count FROM keywords WHERE user_id = ?").get(userId);
        if (keywordCount.count === 0) {
            return res.status(400).json({ success: false, error: "You need to add keywords before starting a sniper search" });
        }
        // Check if user has Telegram configured
        const telegramConfig = db.prepare("SELECT * FROM user_telegram_config WHERE user_id = ? AND is_active = 1").get(userId);
        if (!telegramConfig || !telegramConfig.bot_token || !telegramConfig.chat_id) {
            return res.status(400).json({ success: false, error: "You need to configure Telegram alerts before starting a sniper search" });
        }
        // Check premium limits for sniper searches
        const sniperCheck = premiumFeatures.canStartSniperSearch(userId, user.role || 'standard');
        if (!sniperCheck.allowed) {
            return res.status(403).json({
                success: false,
                error: sniperCheck.reason,
                isPremiumFeature: user.role === 'standard',
                currentCount: sniperCheck.currentCount,
                maxAllowed: sniperCheck.maxAllowed
            });
        }
        // Get selected keyword IDs from request body
        const { keywordIds } = req.body;
        // Validate selected keywords
        if (!keywordIds || !Array.isArray(keywordIds) || keywordIds.length === 0) {
            return res.status(400).json({ success: false, error: "Please select at least one keyword" });
        }
        // Verify all selected keywords belong to the user
        const userKeywordIds = db.prepare("SELECT id FROM keywords WHERE user_id = ?").all(userId);
        const validIds = keywordIds.filter(id => userKeywordIds.some(k => k.id === id));
        if (validIds.length !== keywordIds.length) {
            return res.status(400).json({ success: false, error: "Invalid keyword selection" });
        }
        // Get user's cron schedule
        const cronSchedule = user.cron_schedule || getDefaultCronForRole(user.role || "standard");
        // Start individual sniper searches for each keyword
        const sniperService = (await import('./sniperService.js')).default;
        const results = [];
        const errors = [];
        for (const keywordId of keywordIds) {
            const result = await sniperService.startSniperSearch(userId, [keywordId], cronSchedule);
            if (result.success) {
                results.push(result.searchId);
                console.log(`✅ User ${userId} started sniper search for keyword ${keywordId} successfully (Search ID: ${result.searchId})`);
            }
            else {
                errors.push(`Keyword ${keywordId}: ${result.error}`);
                console.log(`❌ User ${userId} failed to start sniper search for keyword ${keywordId}: ${result.error}`);
            }
        }
        if (results.length > 0) {
            res.json({
                success: true,
                message: `Started ${results.length} sniper search${results.length > 1 ? 'es' : ''} successfully`,
                searchIds: results,
                errors: errors.length > 0 ? errors : undefined
            });
        }
        else {
            res.json({
                success: false,
                error: "Failed to start any sniper searches: " + errors.join(', ')
            });
        }
    }
    catch (error) {
        console.error('Error starting user sniper search:', error);
        res.status(500).json({ success: false, error: "Failed to start sniper search" });
    }
});
// Stop user's sniper search - NEW REDESIGNED SYSTEM
app.post("/user/stop-sniper", requireAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const user = getUserById(userId);
        if (!user || user.is_active === 0) {
            return res.status(400).json({ success: false, error: "User not found or inactive" });
        }
        // Stop sniper search using the new service
        const sniperService = (await import('./sniperService.js')).default;
        const result = await sniperService.stopSniperSearch(userId);
        if (result.success) {
            console.log(`✅ User ${userId} stopped sniper search successfully`);
            res.json({
                success: true,
                message: "Sniper search stopped successfully"
            });
        }
        else {
            console.log(`❌ User ${userId} failed to stop sniper search: ${result.error}`);
            res.json({
                success: false,
                error: result.error
            });
        }
    }
    catch (error) {
        console.error('Error stopping user sniper search:', error);
        res.status(500).json({ success: false, error: "Failed to stop sniper search" });
    }
});
// Stop specific sniper search by keyword ID
app.post("/user/stop-sniper-keyword/:keywordId", requireAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const user = getUserById(userId);
        if (!user || user.is_active === 0) {
            return res.status(403).json({ success: false, error: "User account is inactive" });
        }
        const keywordId = parseInt(req.params.keywordId);
        if (!keywordId || isNaN(keywordId)) {
            return res.status(400).json({ success: false, error: "Invalid keyword ID" });
        }
        // Verify the keyword belongs to this user
        const keyword = db.prepare(`
      SELECT id, user_id FROM keywords 
      WHERE id = ? AND user_id = ?
    `).get(keywordId, userId);
        if (!keyword) {
            return res.status(404).json({
                success: false,
                error: "Keyword not found or does not belong to user"
            });
        }
        // Stop the specific sniper search for this keyword
        const sniperService = (await import('./sniperService.js')).default;
        const result = await sniperService.stopSniperSearchByKeyword(userId, keywordId);
        if (result.success) {
            console.log(`✅ User ${userId} stopped sniper search for keyword ${keywordId} successfully`);
            res.json({
                success: true,
                message: "Sniper search stopped successfully"
            });
        }
        else {
            console.log(`❌ User ${userId} failed to stop sniper search for keyword ${keywordId}: ${result.error}`);
            res.json({
                success: false,
                error: result.error
            });
        }
    }
    catch (error) {
        console.error('Error stopping sniper search for keyword:', error);
        res.status(500).json({ success: false, error: "Failed to stop sniper search" });
    }
});
// Stop specific sniper search by ID (legacy support)
app.post("/user/stop-sniper/:searchId", requireAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        const searchId = parseInt(req.params.searchId);
        if (!searchId || isNaN(searchId)) {
            return res.status(400).json({ success: false, error: "Invalid search ID" });
        }
        const user = getUserById(userId);
        if (!user || user.is_active === 0) {
            return res.status(400).json({ success: false, error: "User not found or inactive" });
        }
        // Verify the search belongs to this user
        const search = db.prepare(`
      SELECT id, user_id FROM sniper_searches 
      WHERE id = ? AND user_id = ? AND is_active = 1
    `).get(searchId, userId);
        if (!search) {
            return res.status(404).json({
                success: false,
                error: "Sniper search not found or not active"
            });
        }
        // Stop the specific sniper search
        const sniperService = (await import('./sniperService.js')).default;
        const result = await sniperService.stopSniperSearchById(searchId);
        if (result.success) {
            console.log(`✅ User ${userId} stopped sniper search ${searchId} successfully`);
            res.json({
                success: true,
                message: "Sniper search stopped successfully"
            });
        }
        else {
            console.log(`❌ User ${userId} failed to stop sniper search ${searchId}: ${result.error}`);
            res.json({
                success: false,
                error: result.error
            });
        }
    }
    catch (error) {
        console.error('Error stopping specific sniper search:', error);
        res.status(500).json({ success: false, error: "Failed to stop sniper search" });
    }
});
// Get user's sniper status
app.get("/user/sniper-status.json", requireAuth, async (req, res) => {
    try {
        const userId = req.user.id;
        // Get all active searches for the user from database
        const activeSearches = db.prepare(`
      SELECT id, keyword_ids, cron_schedule, started_at, last_run_at, 
             total_runs, total_alerts, is_active
      FROM sniper_searches 
      WHERE user_id = ? AND is_active = 1
      ORDER BY started_at DESC
    `).all(userId);
        // Get all stopped searches for the user (for "Last Used" information)
        const stoppedSearches = db.prepare(`
      SELECT id, keyword_ids, started_at, stopped_at, total_alerts
      FROM sniper_searches 
      WHERE user_id = ? AND is_active = 0 AND stopped_at IS NOT NULL
      ORDER BY stopped_at DESC
    `).all(userId);
        if (activeSearches.length > 0) {
            // Return multiple searches
            const searches = activeSearches.map(search => ({
                searchId: search.id,
                keywordIds: JSON.parse(search.keyword_ids || '[]'),
                cronSchedule: search.cron_schedule,
                totalRuns: search.total_runs || 0,
                totalAlerts: search.total_alerts || 0,
                lastRunAt: search.last_run_at,
                startedAt: search.started_at
            }));
            res.json({
                success: true,
                isActive: true,
                searches: searches,
                stoppedSearches: stoppedSearches.map(search => ({
                    keywordIds: JSON.parse(search.keyword_ids || '[]'),
                    startedAt: search.started_at,
                    stoppedAt: search.stopped_at,
                    totalAlerts: search.total_alerts || 0
                })),
                // Legacy fields for backward compatibility (using first search)
                searchId: searches[0].searchId,
                keywordIds: searches[0].keywordIds,
                cronSchedule: searches[0].cronSchedule,
                totalRuns: searches[0].totalRuns,
                totalAlerts: searches[0].totalAlerts,
                lastRunAt: searches[0].lastRunAt,
            });
        }
        else {
            res.json({
                success: true,
                isActive: false,
                searches: [],
                stoppedSearches: stoppedSearches.map(search => ({
                    keywordIds: JSON.parse(search.keyword_ids || '[]'),
                    startedAt: search.started_at,
                    stoppedAt: search.stopped_at,
                    totalAlerts: search.total_alerts || 0
                }))
            });
        }
    }
    catch (error) {
        console.error('Error fetching user sniper status:', error);
        res.status(500).json({ success: false, error: 'Failed to fetch sniper status' });
    }
});
app.post("/keywords", requireAuth, async (req, res) => {
    const term = (req.body.term || "").trim();
    // Debug logging to see what data we're receiving
    console.log("Creating keyword with data:", {
        term,
        category_id: req.body.category_id,
        category_name: req.body.category_name,
        fullBody: req.body
    });
    if (!term) {
        return res.redirect("/keywords");
    }
    // Check if user has Telegram configured
    if (!hasTelegramConfig(req.user.id)) {
        console.log(`🚫 User ${req.user.id} attempted to create keyword without Telegram configured`);
        return res.redirect("/keywords?error=telegram_required");
    }
    try {
        // Extract category data from the form
        const categoryId = String(req.body.category_id || "").trim() || null;
        const categoryName = String(req.body.category_name || "").trim() || null;
        // Check if keyword already exists (due to UNIQUE constraint on term)
        const existingKeyword = db.prepare(`
      SELECT id, term, user_id, category_id, category_name 
      FROM keywords 
      WHERE term = ?
    `).get(term);
        if (existingKeyword) {
            console.log(`⚠️ Keyword "${term}" already exists (ID: ${existingKeyword.id}, User: ${existingKeyword.user_id})`);
            console.log(`Existing category: ${existingKeyword.category_name || 'None'}`);
            console.log(`Attempted category: ${categoryName || 'None'}`);
            // Don't create duplicate - redirect back with existing keyword
            return res.redirect("/keywords");
        }
        // Check if user is trying to set category (advanced filter)
        if (categoryId && categoryName) {
            // Check if user has premium or admin access for category filters
            const user = getUserById(req.user.id);
            if (!user || (user.role !== 'premium' && user.role !== 'admin')) {
                console.log("Non-premium user attempted to set category filter:", req.user.id);
                // Still create the keyword but without the category
                insertKeyword.run(term, req.user.id);
                return res.redirect("/keywords");
            }
            // User has premium/admin access, create keyword with category
            const result = db.prepare(`
        INSERT INTO keywords (term, user_id, category_id, category_name, created_at) 
        VALUES (?, ?, ?, ?, datetime('now'))
      `).run(term, req.user.id, categoryId, categoryName);
            console.log(`✅ Created keyword "${term}" with category "${categoryName}" for user ${req.user.id}`);
            // Auto-start the keyword
            try {
                const sniperService = (await import('./sniperService.js')).default;
                const cronSchedule = '*/2 * * * *'; // Default schedule
                const keywordId = Number(result.lastInsertRowid);
                const startResult = await sniperService.startSniperSearch(req.user.id, [keywordId], cronSchedule);
                if (startResult.success) {
                    console.log(`🚀 Auto-started keyword "${term}" (ID: ${keywordId}) for user ${req.user.id}`);
                }
                else {
                    console.log(`⚠️ Failed to auto-start keyword "${term}": ${startResult.error}`);
                }
            }
            catch (error) {
                console.log(`⚠️ Error auto-starting keyword "${term}":`, error);
            }
        }
        else {
            // No category selected, use simple insert
            const result = insertKeyword.run(term, req.user.id);
            console.log(`✅ Created keyword "${term}" for user ${req.user.id}`);
            // Auto-start the keyword
            try {
                const sniperService = (await import('./sniperService.js')).default;
                const cronSchedule = '*/2 * * * *'; // Default schedule
                const keywordId = Number(result.lastInsertRowid);
                const startResult = await sniperService.startSniperSearch(req.user.id, [keywordId], cronSchedule);
                if (startResult.success) {
                    console.log(`🚀 Auto-started keyword "${term}" (ID: ${keywordId}) for user ${req.user.id}`);
                }
                else {
                    console.log(`⚠️ Failed to auto-start keyword "${term}": ${startResult.error}`);
                }
            }
            catch (error) {
                console.log(`⚠️ Error auto-starting keyword "${term}":`, error);
            }
        }
    }
    catch (error) {
        console.error('Error creating keyword:', error);
        // Check if it's a UNIQUE constraint violation
        if (error instanceof Error && error.message.includes('UNIQUE constraint failed')) {
            console.log(`🚫 UNIQUE constraint violation: keyword "${term}" already exists`);
        }
    }
    res.redirect("/keywords");
});
app.post("/keywords/:id/update", requireAuth, async (req, res) => {
    const id = Number(req.params.id);
    // Check if user owns the keyword or is an admin
    const user = getUserById(req.user.id);
    const ownsKeyword = qUserOwnsKeyword.get(id, req.user.id);
    if (!ownsKeyword && (!user || user.role !== 'admin')) {
        return res.status(404).send("Keyword not found");
    }
    console.log("Updating keyword", id, "with body:", req.body);
    const min = parseNullableNumber(req.body.min_price);
    const max = parseNullableNumber(req.body.max_price);
    const fmt = normalizeFormat(req.body.listing_format);
    // Validate price range
    if (min !== null && max !== null && min > max) {
        if (req.headers['content-type'] === 'application/json') {
            return res.status(400).json({
                success: false,
                error: "Minimum price cannot be greater than maximum price"
            });
        }
        else {
            return res.status(400).send("Minimum price cannot be greater than maximum price");
        }
    }
    // Validate individual prices
    if (min !== null && min < 0) {
        if (req.headers['content-type'] === 'application/json') {
            return res.status(400).json({
                success: false,
                error: "Minimum price must be a positive number"
            });
        }
        else {
            return res.status(400).send("Minimum price must be a positive number");
        }
    }
    if (max !== null && max < 0) {
        if (req.headers['content-type'] === 'application/json') {
            return res.status(400).json({
                success: false,
                error: "Maximum price must be a positive number"
            });
        }
        else {
            return res.status(400).send("Maximum price must be a positive number");
        }
    }
    // Advanced filters
    const categoryId = String(req.body.category_id || "").trim() || null;
    const categoryName = String(req.body.category_name || "").trim() || null;
    const sellerUsername = String(req.body.seller_username || "").trim() || null;
    const sellerInclude = req.body.seller_include === "1" ? 1 : 0;
    const condition = String(req.body.condition_filter || "").trim() || null;
    const location = String(req.body.location_filter || "").trim() || null;
    const shipping = String(req.body.shipping_filter || "").trim() || null;
    // Handle exclude sellers - parse JSON array or create from comma-separated string
    let excludeSellers = '[]';
    if (req.body.exclude_sellers && req.body.exclude_sellers.trim()) {
        try {
            // Try to parse as JSON first
            const parsed = JSON.parse(req.body.exclude_sellers);
            if (Array.isArray(parsed)) {
                excludeSellers = JSON.stringify(parsed.filter(s => s && typeof s === 'string').map(s => s.trim()).filter(s => s));
            }
        }
        catch {
            // If not JSON, treat as comma-separated string
            const sellers = String(req.body.exclude_sellers).split(',').map(s => s.trim()).filter(s => s);
            excludeSellers = JSON.stringify(sellers);
        }
    }
    // Check if user is trying to set advanced filters
    const hasAdvancedFilters = categoryId || sellerUsername || condition || location || shipping || excludeSellers !== '[]';
    if (hasAdvancedFilters) {
        // Check if user has premium or admin access
        const user = getUserById(req.user.id);
        if (!user || (user.role !== 'premium' && user.role !== 'admin')) {
            console.log("Non-premium user attempted to set advanced filters:", req.user.id);
            return res.status(403).json({
                error: "Advanced filters are only available for Premium and Admin users",
                upgradeRequired: true
            });
        }
    }
    console.log("Advanced filters:", {
        categoryId, categoryName, sellerUsername, sellerInclude, condition, location, shipping, excludeSellers
    });
    try {
        // Check which columns exist in the keywords table for dynamic updates
        const tableInfo = db.prepare("PRAGMA table_info(keywords)").all();
        const existingColumns = tableInfo.map((col) => col.name);
        // Build dynamic UPDATE statement based on existing columns
        const updates = [];
        const values = [];
        // Always update basic fields that should exist
        if (existingColumns.includes('min_price')) {
            updates.push('min_price = ?');
            values.push(min);
        }
        if (existingColumns.includes('max_price')) {
            updates.push('max_price = ?');
            values.push(max);
        }
        if (existingColumns.includes('listing_format')) {
            updates.push('listing_format = ?');
            values.push(fmt);
        }
        // Add advanced filter columns only if they exist
        if (existingColumns.includes('category_id')) {
            updates.push('category_id = ?');
            values.push(categoryId);
        }
        if (existingColumns.includes('category_name')) {
            updates.push('category_name = ?');
            values.push(categoryName);
        }
        if (existingColumns.includes('seller_username')) {
            updates.push('seller_username = ?');
            values.push(sellerUsername);
        }
        if (existingColumns.includes('seller_include')) {
            updates.push('seller_include = ?');
            values.push(sellerInclude);
        }
        if (existingColumns.includes('condition_filter')) {
            updates.push('condition_filter = ?');
            values.push(condition);
        }
        if (existingColumns.includes('location_filter')) {
            updates.push('location_filter = ?');
            values.push(location);
        }
        if (existingColumns.includes('shipping_filter')) {
            updates.push('shipping_filter = ?');
            values.push(shipping);
        }
        if (existingColumns.includes('exclude_sellers')) {
            updates.push('exclude_sellers = ?');
            values.push(excludeSellers);
        }
        if (existingColumns.includes('updated_at')) {
            updates.push('updated_at = datetime(\'now\')');
        }
        if (updates.length === 0) {
            throw new Error('No columns available to update');
        }
        // Use different WHERE clause for admin users vs regular users
        if (user && user.role === 'admin') {
            // Admin can update any keyword
            values.push(id);
            db.prepare(`UPDATE keywords SET ${updates.join(', ')} WHERE id = ?`).run(...values);
        }
        else {
            // Regular users can only update their own keywords
            values.push(id, req.user.id);
            db.prepare(`UPDATE keywords SET ${updates.join(', ')} WHERE id = ? AND user_id = ?`).run(...values);
        }
        console.log("Keyword updated successfully");
        // Auto-restart the keyword to apply changes
        try {
            const sniperService = (await import('./sniperService.js')).default;
            // First stop any existing search for this keyword
            const stopResult = await sniperService.stopSniperSearchByKeyword(req.user.id, id);
            if (stopResult.success) {
                console.log(`🛑 Stopped existing search for keyword ID ${id}`);
            }
            // Then start a new search with updated settings
            const cronSchedule = '*/2 * * * *'; // Default schedule
            const startResult = await sniperService.startSniperSearch(req.user.id, [id], cronSchedule);
            if (startResult.success) {
                console.log(`🚀 Auto-restarted keyword ID ${id} for user ${req.user.id}`);
            }
            else {
                console.log(`⚠️ Failed to auto-restart keyword ID ${id}: ${startResult.error}`);
            }
        }
        catch (error) {
            console.log(`⚠️ Error auto-restarting keyword ID ${id}:`, error);
        }
        // Check if this is a JSON request
        if (req.headers['content-type'] === 'application/json') {
            res.json({ success: true, message: "Keyword updated successfully" });
        }
        else {
            res.redirect("/keywords");
        }
    }
    catch (e) {
        console.error("Update keyword failed:", e.message);
        if (req.headers['content-type'] === 'application/json') {
            return res.status(500).json({ success: false, error: "Failed to update keyword" });
        }
        else {
            return res.status(500).send("Failed to update keyword");
        }
    }
});
app.post("/keywords/:id/delete", requireAuth, (req, res) => {
    const id = Number(req.params.id);
    // Check if user owns the keyword or is an admin
    const user = getUserById(req.user.id);
    const ownsKeyword = qUserOwnsKeyword.get(id, req.user.id);
    if (!ownsKeyword && (!user || user.role !== 'admin')) {
        return res.status(404).json({ success: false, error: "Keyword not found" });
    }
    try {
        // Use different query for admin users vs regular users
        if (user && user.role === 'admin') {
            // Admin can delete any keyword
            db.prepare(`DELETE FROM keywords WHERE id = ?`).run(id);
        }
        else {
            // Regular users can only delete their own keywords
            deleteKeywordByUser.run(id, req.user.id);
        }
        // Return JSON response for AJAX calls
        res.json({ success: true, message: "Keyword deleted successfully" });
    }
    catch (error) {
        console.error("Delete keyword failed:", error);
        return res.status(500).json({ success: false, error: "Failed to delete keyword" });
    }
});
// Enhanced AI keyword analysis endpoint (Premium/Admin only)
app.get("/api/ai-keyword-analysis", requireAuth, async (req, res) => {
    // Check if user has premium or admin access
    const user = getUserById(req.user.id);
    if (!user || (user.role !== 'premium' && user.role !== 'admin')) {
        return res.status(403).json({
            error: "AI keyword analysis is only available for Premium and Admin users",
            upgradeRequired: true
        });
    }
    const keyword = String(req.query.keyword || "").trim();
    if (!keyword) {
        return res.status(400).json({ error: "Keyword is required" });
    }
    try {
        const analysis = await aiKeywordHelper.analyzeKeyword(keyword);
        res.json({ analysis });
    }
    catch (error) {
        console.error("AI keyword analysis error:", error);
        res.status(500).json({ error: "Failed to analyze keyword" });
    }
});
// Smart keyword suggestions endpoint (Premium/Admin only)
app.get("/api/ai-smart-suggestions", requireAuth, async (req, res) => {
    // Check if user has premium or admin access
    const user = getUserById(req.user.id);
    if (!user || (user.role !== 'premium' && user.role !== 'admin')) {
        return res.status(403).json({
            error: "AI smart suggestions are only available for Premium and Admin users",
            upgradeRequired: true
        });
    }
    const keyword = String(req.query.keyword || "").trim();
    if (!keyword) {
        return res.status(400).json({ error: "Keyword is required" });
    }
    const context = {
        category: req.query.category,
        priceRange: req.query.priceRange ? JSON.parse(req.query.priceRange) : undefined,
        userHistory: req.query.userHistory ? JSON.parse(req.query.userHistory) : undefined
    };
    try {
        const suggestions = await aiKeywordHelper.generateSmartSuggestions(keyword, context);
        res.json({ suggestions });
    }
    catch (error) {
        console.error("AI smart suggestions error:", error);
        res.status(500).json({ error: "Failed to generate smart suggestions" });
    }
});
// Keyword optimization endpoint (Premium/Admin only)
app.get("/api/ai-keyword-optimization", requireAuth, async (req, res) => {
    // Check if user has premium or admin access
    const user = getUserById(req.user.id);
    if (!user || (user.role !== 'premium' && user.role !== 'admin')) {
        return res.status(403).json({
            error: "AI keyword optimization is only available for Premium and Admin users",
            upgradeRequired: true
        });
    }
    const keyword = String(req.query.keyword || "").trim();
    if (!keyword) {
        return res.status(400).json({ error: "Keyword is required" });
    }
    const currentSettings = {
        priceRange: req.query.priceRange ? JSON.parse(req.query.priceRange) : undefined,
        conditions: req.query.conditions ? JSON.parse(req.query.conditions) : undefined,
        listingFormat: req.query.listingFormat
    };
    try {
        const optimization = await aiKeywordHelper.optimizeKeyword(keyword, currentSettings);
        res.json({ optimization });
    }
    catch (error) {
        console.error("AI keyword optimization error:", error);
        res.status(500).json({ error: "Failed to optimize keyword" });
    }
});
// Trending keywords endpoint (Premium/Admin only)
app.get("/api/ai-trending-keywords", requireAuth, async (req, res) => {
    // Check if user has premium or admin access
    const user = getUserById(req.user.id);
    if (!user || (user.role !== 'premium' && user.role !== 'admin')) {
        return res.status(403).json({
            error: "AI trending keywords are only available for Premium and Admin users",
            upgradeRequired: true
        });
    }
    const category = String(req.query.category || "general").trim();
    try {
        const trending = await aiKeywordHelper.getTrendingKeywords(category);
        res.json({ trending });
    }
    catch (error) {
        console.error("AI trending keywords error:", error);
        res.status(500).json({ error: "Failed to get trending keywords" });
    }
});
// API endpoint for getting filter options (Premium/Admin only)
app.get("/api/filter-options", requireAuth, (req, res) => {
    // Check if user has premium or admin access
    const user = getUserById(req.user.id);
    if (!user || (user.role !== 'premium' && user.role !== 'admin')) {
        return res.status(403).json({
            error: "Advanced filters are only available for Premium and Admin users",
            upgradeRequired: true
        });
    }
    try {
        const categories = getEbayCategories();
        const conditions = [
            { value: "NEW", label: "New" },
            { value: "NEW_OTHER", label: "New Other" },
            { value: "NEW_WITH_DEFECTS", label: "New With Defects" },
            { value: "USED_EXCELLENT", label: "Used - Excellent" },
            { value: "USED_VERY_GOOD", label: "Used - Very Good" },
            { value: "USED_GOOD", label: "Used - Good" },
            { value: "USED_ACCEPTABLE", label: "Used - Acceptable" },
            { value: "FOR_PARTS_OR_NOT_WORKING", label: "For Parts or Not Working" },
        ];
        const locations = [
            { value: "GB", label: "United Kingdom" },
            { value: "US", label: "United States" },
            { value: "CA", label: "Canada" },
            { value: "AU", label: "Australia" },
            { value: "DE", label: "Germany" },
            { value: "FR", label: "France" },
            { value: "IT", label: "Italy" },
            { value: "ES", label: "Spain" },
        ];
        const shippingOptions = [
            { value: "FREE_SHIPPING", label: "Free Shipping" },
            { value: "EXPEDITED_SHIPPING", label: "Expedited Shipping" },
            { value: "HANDLING_TIME_1_DAY", label: "1 Day Handling" },
            { value: "HANDLING_TIME_3_DAY", label: "3 Day Handling" },
        ];
        res.json({
            categories,
            conditions,
            locations,
            shippingOptions
        });
    }
    catch (error) {
        console.error("Filter options error:", error);
        res.status(500).json({ error: "Failed to get filter options" });
    }
});
// API endpoint for updating keyword term
app.post("/keywords/:id/edit", requireAuth, (req, res) => {
    const id = Number(req.params.id);
    const newTerm = String(req.body.term || "").trim();
    if (!newTerm) {
        return res.status(400).json({ error: "Keyword term cannot be empty" });
    }
    // Check if user owns the keyword or is an admin
    const user = getUserById(req.user.id);
    const ownsKeyword = qUserOwnsKeyword.get(id, req.user.id);
    if (!ownsKeyword && (!user || user.role !== 'admin')) {
        return res.status(404).json({ error: "Keyword not found" });
    }
    try {
        // Use different query for admin users vs regular users
        if (user && user.role === 'admin') {
            // Admin can update any keyword term
            db.prepare("UPDATE keywords SET term = ? WHERE id = ?").run(newTerm, id);
        }
        else {
            // Regular users can only update their own keyword terms
            db.prepare("UPDATE keywords SET term = ? WHERE id = ? AND user_id = ?").run(newTerm, id, req.user.id);
        }
        res.json({ success: true, term: newTerm });
    }
    catch (error) {
        console.error("Update keyword term error:", error);
        res.status(500).json({ error: "Failed to update keyword" });
    }
});
/* ---- Logs (Export CSV + Clear) ----------------------------------------------------- */
app.get("/logs", requireAuth, (req, res) => {
    // pagination params
    const toInt = (v, def) => {
        const n = Number(v);
        return Number.isFinite(n) && n > 0 ? Math.floor(n) : def;
    };
    const pageSize = Math.min(200, toInt(req.query.pageSize, 50)); // cap hard at 200
    const page = Math.max(1, toInt(req.query.page, 1));
    const totalRow = qUserLogsCount.get(req.user.id);
    const total = totalRow?.c || 0;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(page, totalPages);
    const currentOffset = (currentPage - 1) * pageSize;
    const pageRows = qUserLogsPage.all(req.user.id, pageSize, currentOffset);
    const firstIndex = total ? currentOffset + 1 : 0;
    const lastIndex = Math.min(currentOffset + pageSize, total);
    const htmlRows = pageRows.map((r) => `
    <tr>
      <td data-col="id">${r.id}</td>
      <td data-col="sent_at">${r.sent_at}</td>
      <td data-col="keyword">${escapeHtml(r.keyword || "")}</td>
      <td data-col="title">${escapeHtml(r.title || "")}</td>
      <td data-col="listing_format">${escapeHtml(r.listing_format || "")}</td>
      <td data-col="item_start">${r.item_start_utc
        ? `<time datetime="${r.item_start_utc}">${r.item_start_utc}</time>`
        : "—"}</td>
      <td data-col="price">${escapeHtml(r.price_value || "")} ${escapeHtml(r.price_currency || "")}</td>
      <td data-col="url"><a href="${r.url}" target="_blank">Open</a></td>
    </tr>
  `).join("");
    const qs = (p) => `?page=${encodeURIComponent(p)}&pageSize=${encodeURIComponent(pageSize)}`;
    const pageLinks = (() => {
        if (totalPages <= 1)
            return "";
        const maxLinks = 7;
        let start = Math.max(1, currentPage - Math.floor(maxLinks / 2));
        let end = start + maxLinks - 1;
        if (end > totalPages) {
            end = totalPages;
            start = Math.max(1, end - maxLinks + 1);
        }
        const items = [];
        items.push(`<a class="pg ${currentPage === 1 ? "disabled" : ""}" href="${currentPage === 1 ? "#" : "/logs" + qs(currentPage - 1)}" aria-label="Previous">‹</a>`);
        for (let p = start; p <= end; p++)
            items.push(`<a class="pg ${p === currentPage ? "active" : ""}" href="${p === currentPage ? "#" : "/logs" + qs(p)}">${p}</a>`);
        items.push(`<a class="pg ${currentPage === totalPages ? "disabled" : ""}" href="${currentPage === totalPages ? "#" : "/logs" + qs(currentPage + 1)}" aria-label="Next">›</a>`);
        return items.join("");
    })();
    res.render("logs", { user: req.user, pageRows, total, totalPages, currentPage, pageSize, firstIndex, lastIndex, escapeHtml });
});
app.get("/logs/export.csv", requireAuth, (req, res) => {
    const rows = db.prepare(`
    SELECT l.sent_at, k.term AS keyword, l.item_id, l.title, l.description, l.price_value, l.price_currency,
           l.listing_format, l.url, l.item_start_utc, l.item_created_utc
    FROM alerts_log l
    LEFT JOIN keywords k ON k.id = l.keyword_id
    WHERE l.user_id = ?
    ORDER BY l.sent_at DESC
  `).all(req.user.id);
    const csvEscape = (v) => {
        const s = v == null ? "" : String(v);
        return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = [
        "sent_at", "keyword", "item_id", "title", "description",
        "price_value", "price_currency", "listing_format", "url",
        "item_start_utc", "item_created_utc",
        "item_start_uk", "item_created_uk"
    ];
    const lines = [header.map(csvEscape).join(",")];
    for (const r of rows) {
        const startUK = formatLondon(r.item_start_utc) || "";
        const createdUK = formatLondon(r.item_created_utc) || "";
        lines.push([
            r.sent_at, r.keyword, r.item_id, r.title, r.description,
            r.price_value, r.price_currency, r.listing_format, r.url,
            r.item_start_utc || "", r.item_created_utc || "",
            startUK, createdUK
        ].map(csvEscape).join(","));
    }
    const csv = "\uFEFF" + lines.join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="alerts_log.csv"`);
    res.send(csv);
});
app.post("/logs/clear", requireAuth, (req, res) => {
    try {
        db.prepare(`DELETE FROM alerts_log WHERE user_id = ?`).run(req.user.id);
    }
    catch (e) {
        console.error("Clear logs error:", e.message);
    }
    res.redirect("/logs");
});
// Quick test (protected)
app.get("/test", requireAuth, async (_req, res) => {
    try {
        const result = await sendTelegram(TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, "✅ Test: WATCHER is connected.");
        if (!result?.ok) {
            console.error("Test error:", result?.description || "Unknown error");
        }
    }
    catch (e) {
        console.error("Test error:", e.message);
    }
    res.redirect("/keywords");
});
/* ============================================================================
   Helper Functions
   ========================================================================== */
// Check if user has Telegram configured
function hasTelegramConfig(userId) {
    try {
        const config = db.prepare("SELECT id FROM user_telegram_config WHERE user_id = ? AND is_active = 1 AND bot_token IS NOT NULL AND chat_id IS NOT NULL").get(userId);
        return !!config;
    }
    catch (error) {
        console.error('Error checking Telegram config:', error);
        return false;
    }
}
/* ============================================================================
   Admin (list + manage modal APIs)
   ========================================================================== */
const qUsers = db.prepare(`
  SELECT u.id, u.username, u.email, u.role, u.is_active, u.created_at, u.last_login, u.last_ip, u.cron_schedule,
         COUNT(k.id) AS keyword_count
  FROM users u
  LEFT JOIN keywords k ON k.user_id = u.id
  GROUP BY u.id
  ORDER BY u.created_at DESC
`);
// Single-user fetch for modal
const qUserDetails = db.prepare(`
  SELECT id, username, email, role, is_active, created_at, last_login, last_ip, cron_schedule
  FROM users
  WHERE id = ?
`);
app.get("/admin", requireAdmin, (req, res) => {
    const users = qUsers.all().map(u => ({ ...u, role: normRole(u.role) }));
    res.render("admin", { users, user: req.user });
});
// JSON endpoint for admin dashboard
app.get("/admin/users.json", requireAdmin, (req, res) => {
    const users = qUsers.all().map(u => ({ ...u, role: normRole(u.role) }));
    res.json({ ok: true, users });
});
// JSON profile for Manage modal
app.get("/admin/users/:id.json", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id))
        return res.status(400).json({ ok: false, error: "Invalid id" });
    const u = qUserDetails.get(id);
    if (!u)
        return res.status(404).json({ ok: false, error: "Not found" });
    u.role = normRole(u.role);
    // Count keywords
    const kc = db.prepare("SELECT COUNT(*) AS c FROM keywords WHERE user_id = ?").get(id);
    // Get Telegram configuration
    const telegramConfig = db.prepare("SELECT * FROM user_telegram_config WHERE user_id = ? AND is_active = 1").get(id);
    // Debug: Also get all Telegram configs for this user to see what's in the database
    const allTelegramConfigs = db.prepare("SELECT * FROM user_telegram_config WHERE user_id = ?").all(id);
    console.log(`Admin user ${id} Telegram configs:`, {
        activeConfig: telegramConfig,
        allConfigs: allTelegramConfigs,
        count: allTelegramConfigs.length
    });
    // If no active config found, check for any config
    let finalTelegramConfig = telegramConfig;
    if (!telegramConfig && allTelegramConfigs.length > 0) {
        finalTelegramConfig = allTelegramConfigs[0]; // Use the first one found
        console.log(`Using first config for user ${id}:`, finalTelegramConfig);
    }
    res.json({
        ok: true,
        user: {
            ...u,
            keyword_count: kc?.c ?? 0,
            telegram_config: finalTelegramConfig ? {
                has_config: true,
                bot_token: finalTelegramConfig.bot_token || null,
                chat_id: finalTelegramConfig.chat_id,
                updated_at: finalTelegramConfig.updated_at,
                is_active: finalTelegramConfig.is_active
            } : {
                has_config: false
            }
        }
    });
});
// Set role (JSON)
app.post("/admin/users/:id/set-role", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const role = normRole(String(req.body.role || ""));
    try {
        db.prepare("UPDATE users SET role=? WHERE id=?").run(role, id);
        res.json({ ok: true, role });
    }
    catch (e) {
        console.error(e);
        res.status(500).json({ ok: false, error: e?.message || "Failed to set role" });
    }
});
// Set active (enable/disable) — JSON
app.post("/admin/users/:id/set-active", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const active = String(req.body.active || "") === "1" ? 1 : 0;
    try {
        db.prepare("UPDATE users SET is_active=? WHERE id=?").run(active, id);
        res.json({ ok: true, is_active: active });
    }
    catch (e) {
        console.error(e);
        res.status(500).json({ ok: false, error: e?.message || "Failed to set active" });
    }
});
// Set cron schedule — JSON
app.post("/admin/users/:id/set-cron", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const cronSchedule = String(req.body.cron_schedule || "").trim();
    if (!cronSchedule) {
        return res.status(400).json({ ok: false, error: "Cron schedule cannot be empty" });
    }
    if (!validateCronSchedule(cronSchedule)) {
        return res.status(400).json({ ok: false, error: "Invalid cron schedule format" });
    }
    try {
        db.prepare("UPDATE users SET cron_schedule=? WHERE id=?").run(cronSchedule, id);
        // Update the user's cron job immediately
        updateUserCronJob(id, cronSchedule);
        res.json({ ok: true, cron_schedule: cronSchedule });
    }
    catch (e) {
        console.error(e);
        res.status(500).json({ ok: false, error: e?.message || "Failed to set cron schedule" });
    }
});
// Legacy endpoints (still fine to keep)
app.post("/admin/users/:id/role", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    const role = normRole(String(req.body.role || ""));
    try {
        db.prepare("UPDATE users SET role=? WHERE id=?").run(role, id);
    }
    catch (e) {
        console.error(e);
    }
    res.redirect("/admin");
});
app.post("/admin/users/:id/toggle", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    try {
        const row = db.prepare("SELECT is_active FROM users WHERE id=?").get(id);
        const next = row?.is_active ? 0 : 1;
        db.prepare("UPDATE users SET is_active=? WHERE id=?").run(next, id);
    }
    catch (e) {
        console.error(e);
    }
    res.redirect("/admin");
});
// View a user's keywords
app.get("/admin/users/:id/keywords", requireAdmin, (req, res) => {
    const uid = Number(req.params.id);
    if (!uid)
        return res.status(400).send("Invalid user ID");
    const target = db.prepare("SELECT id, username, email FROM users WHERE id = ?").get(uid);
    if (!target)
        return res.status(404).send("User not found");
    const keywords = db.prepare(`
    SELECT id, term, min_price, max_price, listing_format, category_name, seller_username, seller_include, condition_filter, location_filter, shipping_filter, created_at
    FROM keywords
    WHERE user_id = ?
    ORDER BY created_at DESC
  `).all(uid);
    const categories = getAllCategories();
    res.render("admin_keywords", { user: req.user, target, keywords, categories });
});
// Admin: Create new keyword for user
app.post("/admin/keywords/:userId", requireAdmin, async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);
        const { term, min_price, max_price, listing_format, category_name, seller_username, seller_include, condition_filter, location_filter, shipping_filter } = req.body;
        if (!term || term.trim() === '') {
            return res.status(400).json({ success: false, message: "Keyword term is required" });
        }
        // Check if user exists
        const userExists = db.prepare("SELECT id FROM users WHERE id = ?").get(userId);
        if (!userExists) {
            return res.status(404).json({ success: false, message: "User not found" });
        }
        // Check if user has Telegram configured
        if (!hasTelegramConfig(userId)) {
            return res.status(400).json({
                success: false,
                message: "Keywords cannot be created until the user configures their Telegram settings. Please ensure the user has set up their bot token and chat ID in the Telegram configuration.",
                error_type: "telegram_required"
            });
        }
        // Parse numeric values properly
        const parsedMinPrice = min_price === null || min_price === '' ? null : parseFloat(min_price);
        const parsedMaxPrice = max_price === null || max_price === '' ? null : parseFloat(max_price);
        const parsedSellerInclude = seller_include === '1' || seller_include === 1 ? 1 : 0;
        // Check which columns exist in the keywords table
        const tableInfo = db.prepare("PRAGMA table_info(keywords)").all();
        const existingColumns = tableInfo.map((col) => col.name);
        // Build dynamic INSERT statement based on existing columns
        const columnData = {
            user_id: userId,
            term: term.trim(),
            created_at: null // Will use DEFAULT
        };
        // Add optional columns only if they exist in the table
        if (existingColumns.includes('min_price'))
            columnData.min_price = parsedMinPrice;
        if (existingColumns.includes('max_price'))
            columnData.max_price = parsedMaxPrice;
        if (existingColumns.includes('listing_format'))
            columnData.listing_format = listing_format || null;
        if (existingColumns.includes('category_name'))
            columnData.category_name = category_name || null;
        if (existingColumns.includes('seller_username'))
            columnData.seller_username = seller_username || null;
        if (existingColumns.includes('seller_include'))
            columnData.seller_include = parsedSellerInclude;
        if (existingColumns.includes('condition_filter'))
            columnData.condition_filter = condition_filter || null;
        if (existingColumns.includes('location_filter'))
            columnData.location_filter = location_filter || null;
        if (existingColumns.includes('shipping_filter'))
            columnData.shipping_filter = shipping_filter || null;
        // Remove created_at from columnData as we'll use DEFAULT
        delete columnData.created_at;
        const columns = Object.keys(columnData);
        const placeholders = columns.map(() => '?').join(', ');
        const values = columns.map(col => columnData[col]);
        const result = db.prepare(`
      INSERT INTO keywords (${columns.join(', ')})
      VALUES (${placeholders})
    `).run(...values);
        res.json({ success: true, message: "Keyword created successfully", id: Number(result.lastInsertRowid) });
    }
    catch (error) {
        console.error("Error creating keyword:", error);
        console.error("Request body:", req.body);
        // Handle UNIQUE constraint violations specifically
        if (error.message && error.message.includes('UNIQUE constraint failed')) {
            if (error.message.includes('keywords.term')) {
                return res.status(400).json({ success: false, message: "A keyword with this term already exists for this user" });
            }
            else {
                return res.status(400).json({ success: false, message: "This keyword already exists" });
            }
        }
        res.status(500).json({ success: false, message: "Failed to create keyword", error: error.message });
    }
});
// Admin: Update keyword
app.put("/admin/keywords/:userId/:keywordId", requireAdmin, async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);
        const keywordId = parseInt(req.params.keywordId);
        const { term, min_price, max_price, listing_format, category_name, seller_username, seller_include, condition_filter, location_filter, shipping_filter } = req.body;
        if (!term || term.trim() === '') {
            return res.status(400).json({ success: false, message: "Keyword term is required" });
        }
        // Verify the keyword belongs to the user
        const existingKeyword = db.prepare("SELECT id FROM keywords WHERE id = ? AND user_id = ?").get(keywordId, userId);
        if (!existingKeyword) {
            return res.status(404).json({ success: false, message: "Keyword not found" });
        }
        // Parse numeric values properly
        const parsedMinPrice = min_price === null || min_price === '' ? null : parseFloat(min_price);
        const parsedMaxPrice = max_price === null || max_price === '' ? null : parseFloat(max_price);
        const parsedSellerInclude = seller_include === '1' || seller_include === 1 ? 1 : 0;
        // Check which columns exist in the keywords table
        const tableInfo = db.prepare("PRAGMA table_info(keywords)").all();
        const existingColumns = tableInfo.map((col) => col.name);
        // Build dynamic UPDATE statement based on existing columns
        const updates = ['term = ?'];
        const values = [term.trim()];
        // Add optional columns only if they exist in the table
        if (existingColumns.includes('min_price')) {
            updates.push('min_price = ?');
            values.push(parsedMinPrice);
        }
        if (existingColumns.includes('max_price')) {
            updates.push('max_price = ?');
            values.push(parsedMaxPrice);
        }
        if (existingColumns.includes('listing_format')) {
            updates.push('listing_format = ?');
            values.push(listing_format || null);
        }
        if (existingColumns.includes('category_name')) {
            updates.push('category_name = ?');
            values.push(category_name || null);
        }
        if (existingColumns.includes('seller_username')) {
            updates.push('seller_username = ?');
            values.push(seller_username || null);
        }
        if (existingColumns.includes('seller_include')) {
            updates.push('seller_include = ?');
            values.push(parsedSellerInclude);
        }
        if (existingColumns.includes('condition_filter')) {
            updates.push('condition_filter = ?');
            values.push(condition_filter || null);
        }
        if (existingColumns.includes('location_filter')) {
            updates.push('location_filter = ?');
            values.push(location_filter || null);
        }
        if (existingColumns.includes('shipping_filter')) {
            updates.push('shipping_filter = ?');
            values.push(shipping_filter || null);
        }
        if (existingColumns.includes('updated_at')) {
            updates.push('updated_at = datetime(\'now\')');
        }
        // Add WHERE clause parameters
        values.push(keywordId, userId);
        const result = db.prepare(`
      UPDATE keywords 
      SET ${updates.join(', ')}
      WHERE id = ? AND user_id = ?
    `).run(...values);
        if (result.changes === 0) {
            return res.status(404).json({ success: false, message: "Keyword not found or no changes made" });
        }
        res.json({ success: true, message: "Keyword updated successfully" });
    }
    catch (error) {
        console.error("Error updating keyword:", error);
        console.error("Request body:", req.body);
        res.status(500).json({ success: false, message: "Failed to update keyword", error: error.message });
    }
});
// Admin: Delete keyword
app.delete("/admin/keywords/:userId/:keywordId", requireAdmin, async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);
        const keywordId = parseInt(req.params.keywordId);
        // Verify the keyword belongs to the user
        const existingKeyword = db.prepare("SELECT id FROM keywords WHERE id = ? AND user_id = ?").get(keywordId, userId);
        if (!existingKeyword) {
            return res.status(404).json({ success: false, message: "Keyword not found" });
        }
        const result = db.prepare("DELETE FROM keywords WHERE id = ? AND user_id = ?").run(keywordId, userId);
        if (result.changes === 0) {
            return res.status(404).json({ success: false, message: "Keyword not found" });
        }
        res.json({ success: true, message: "Keyword deleted successfully" });
    }
    catch (error) {
        console.error("Error deleting keyword:", error);
        res.status(500).json({ success: false, message: "Failed to delete keyword" });
    }
});
// Admin: Get user keywords (API endpoint for refreshing)
app.get("/admin/keywords/:userId", requireAdmin, async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);
        const keywords = db.prepare(`
      SELECT id, term, min_price, max_price, listing_format, category_name, seller_username, seller_include, condition_filter, location_filter, shipping_filter, created_at
      FROM keywords
      WHERE user_id = ?
      ORDER BY created_at DESC
    `).all(userId);
        res.json({ keywords });
    }
    catch (error) {
        console.error("Error fetching user keywords:", error);
        res.status(500).json({ error: "Failed to fetch keywords" });
    }
});
const newWatch = {
    active: false,
    running: false,
    selectedIds: null,
    startedAt: null,
    lastRunAt: null,
    lastAlerts: 0,
    lastError: null,
    userId: null,
};
const sessions = new Map();
function newScanId() { return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2); }
function parseRecentHours(raw) {
    const n = Number(raw);
    if (!Number.isFinite(n))
        return 24;
    return Math.max(1, Math.min(24, Math.floor(n)));
}
function parseMode(raw) {
    const m = String(raw || "recent").toLowerCase();
    if (["recent", "24h", "day", "all", "live"].includes(m))
        return "recent";
    return "new";
}
app.get("/scan-now", requireAuth, (req, res) => {
    const rawIds = typeof req.query.ids === "string" ? req.query.ids : "";
    const idsParam = rawIds;
    const modeParam = parseMode(req.query.mode || "recent");
    const hrsParam = parseRecentHours(req.query.hrs ?? 24);
    const scanId = newScanId();
    sessions.set(scanId, { cancel: false });
    res.send(`
    <!doctype html>
    <meta charset="utf-8" />
    <title>Scan — Progress</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:#0e0f12; color:#e8e8e8; margin:0; }
      .wrap { max-width: 900px; margin: 28px auto; padding: 0 16px; }
      h1 { margin:0 0 8px; font-size: 22px; }
      .muted { color:#9aa4b2; font-size:13px; margin-bottom:16px; }
      .panel { background:#151a22; border:1px solid #273042; border-radius:12px; padding:16px; }
      .bar { height: 8px; background:#273042; border-radius: 8px; overflow:hidden; margin:12px 0 10px; }
      .bar > div { height:100%; width:0%; background:#2a6bf3; transition: width .2s; }
      .log { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; background:#0f131a; border:1px solid #273042; border-radius:8px; padding:12px; height: 360px; overflow:auto; white-space:pre-wrap; }
      a.btn, button.btn { display:inline-block; margin-top:12px; padding:10px 14px; background:#2a6bf3; color:#fff; border-radius:10px; text-decoration:none; font-weight:600; border:0; cursor:pointer; }
      .btn-stop { background:#c92a2a; }
      .row { display:flex; gap:12px; align-items:center; flex-wrap:wrap; }
      .pill { background:#273042; padding:4px 10px; border-radius:999px; font-size:12px; }
      .ok { color:#4ad295; } .err { color:#ff6b6b;}
    </style>
    <div class="wrap">
      <h1>Scan — Progress</h1>
      <div class="muted">
        Mode: <b>${modeParam === "recent" ? ("Recent (last " + hrsParam + "h)") : "Sniper"}</b>
      </div>
      <div class="panel">
        <div class="row">
          <div id="status" class="pill">Starting…</div>
          <div id="counts" class="pill">0/0 keywords</div>
          <div id="alerts" class="pill">0 alerts</div>
        </div>
        <div class="bar"><div id="bar"></div></div>
        <div id="log" class="log"></div>
        <div class="row">
          <a href="/keywords" id="panelBtn" class="btn" style="display:none">↩ Return to Panel</a>
          <button id="stopBtn" class="btn btn-stop">⛔ Stop Scan</button>
        </div>
      </div>
    </div>
    <script>
      const ids  = ${JSON.stringify(idsParam)};
      const mode = ${JSON.stringify(modeParam)};
      const hrs  = ${JSON.stringify(hrsParam)};
      const scanId = ${JSON.stringify(scanId)};

      const logEl = document.getElementById('log');
      const barEl = document.getElementById('bar');
      const statusEl = document.getElementById('status');
      const countsEl = document.getElementById('counts');
      const alertsEl = document.getElementById('alerts');
      const panelBtn = document.getElementById('panelBtn');
      const stopBtn = document.getElementById('stopBtn');

      function append(line){ logEl.textContent += line + "\\n"; logEl.scrollTop = logEl.scrollHeight; }
      function setBar(p){ barEl.style.width = Math.max(0, Math.min(100, p)) + '%'; }
      function setCounts(done,total){ countsEl.textContent = done + '/' + total + ' keywords'; }
      function setStatus(txt, ok){ statusEl.textContent = txt; statusEl.className = 'pill ' + (ok ? 'ok' : ''); }
      function setAlerts(n){ alertsEl.textContent = n + ' alerts'; }

      let total = 0, done = 0, alerts = 0;

      const es = new EventSource('/scan-now/stream?ts=' + Date.now()
        + (ids ? '&ids=' + encodeURIComponent(ids) : '')
        + '&mode=' + encodeURIComponent(mode)
        + '&hrs=' + encodeURIComponent(hrs)
        + '&scanId=' + encodeURIComponent(scanId));

      stopBtn.addEventListener('click', async () => {
        stopBtn.disabled = true; stopBtn.textContent = 'Stopping…';
        try { await fetch('/scan-now/stop/' + encodeURIComponent(scanId), { method:'POST' }); } catch {}
        try { es.close(); } catch {}
        setStatus('Cancelled');
        panelBtn.style.display = 'inline-block';
        stopBtn.style.display = 'none';
      });

      es.addEventListener('start', ev => {
        const d = JSON.parse(ev.data);
        total = d.totalKeywords || 0;
        setCounts(0,total);
        setStatus('Scanning…');
        const h = Math.round((d.windowSeconds||0)/3600);
        const modeTxt = d.mode === 'recent' ? ('Recent (last ' + h + 'h)') : 'Sniper';
        append('Started scan: ' + total + ' keyword(s). Mode: ' + modeTxt);
      });
      es.addEventListener('keyword', ev => {
        const d = JSON.parse(ev.data);
        append('— Keyword ' + (d.index+1) + '/' + total + ': "' + d.term + '"' + (d.filters ? '  [filters: ' + d.filters + ']' : ''));
      });
      es.addEventListener('match', ev => { const d = JSON.parse(ev.data); append('   ✓ Match: ' + d.title); });
      es.addEventListener('alert', ev => { const d = JSON.parse(ev.data); alerts++; setAlerts(alerts); append('   🔔 Alert sent: ' + d.title); });
      es.addEventListener('progress', ev => { const d = JSON.parse(ev.data); done = d.done; setCounts(done,total); setBar(d.percent); });
    es.addEventListener('done', ev => {
      const d = JSON.parse(ev.data);
      setBar(100);
      setStatus(d.cancelled ? 'Cancelled' : 'Completed', !d.cancelled);
      append('Done. Alerts sent: ' + d.alerts + (d.cancelled ? ' (cancelled)' : ''));
      panelBtn.style.display = 'inline-block';
      stopBtn.style.display = 'none';
      es.close();
    });
    es.addEventListener('error', ev => {
      const d = JSON.parse(ev.data || '{}');
      setStatus('Error', false);
      append('ERROR: ' + (d.message || 'Unknown'));
      panelBtn.style.display = 'inline-block';
      stopBtn.style.display = 'none';
      es.close();
    });
  </script>
  `);
});
app.post("/scan-now/stop/:scanId", requireAuth, (req, res) => {
    const sid = String(req.params.scanId || "");
    const s = sessions.get(sid);
    if (s)
        s.cancel = true;
    res.json({ ok: true });
});
app.get("/scan-now/stream", requireAuth, async (req, res) => {
    res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
    });
    const selectedIds = parseIdsParam(req.query.ids);
    const mode = parseMode(req.query.mode || "recent");
    const recentHours = parseRecentHours(req.query.hrs ?? 24);
    const scanId = String(req.query.scanId || "");
    const sess = scanId ? (sessions.get(scanId) || null) : null;
    const write = (event, data) => {
        res.write(`event: ${event}\n`);
        res.write(`data: ${JSON.stringify(data)}\n\n`);
    };
    req.on("close", () => {
        if (sess) {
            sess.cancel = true;
            sessions.delete(scanId);
        }
    });
    try {
        const progress = { totalKeywords: 0, done: 0, alerts: 0 };
        await pollOnceWithProgress((event, data) => {
            if (event === "start")
                progress.totalKeywords = data.totalKeywords ?? progress.totalKeywords;
            if (event === "progress")
                progress.done = data.done ?? progress.done;
            if (event === "alert")
                progress.alerts++;
            write(event, data);
        }, selectedIds, mode, () => !!sess?.cancel, recentHours * 3600, req.user.id);
        write("done", { alerts: progress.alerts, cancelled: !!sess?.cancel });
        res.end();
    }
    catch (e) {
        write("error", { message: e?.message || "Unknown error" });
        res.end();
    }
    finally {
        if (scanId)
            sessions.delete(scanId);
    }
});
/* ============================================================================
   Newly-Listed Watch endpoints (protected)
   ========================================================================== */
app.post("/new-watch/start", requireAuth, (req, res) => {
    const raw = parseIdsParam(req.body.ids);
    const ids = onlyUserIds(req.user.id, raw); // keep null for ALL, or filtered selection
    const user = getUserById(req.user.id);
    const cronSchedule = user?.cron_schedule || getDefaultCronForRole(user?.role || "standard");
    // Initialize or update user watch
    userWatches.set(req.user.id, {
        active: true,
        running: false,
        selectedIds: ids ?? null,
        startedAt: Date.now(),
        lastRunAt: null,
        lastAlerts: 0,
        lastError: null,
        cronSchedule
    });
    res.json({
        ok: true,
        message: `Sniper watch started. It will run ${getCronDescription(cronSchedule).toLowerCase()}.`,
        selectedIds: ids,
        cronSchedule,
        cronDescription: getCronDescription(cronSchedule)
    });
});
app.post("/new-watch/stop", requireAuth, (req, res) => {
    userWatches.delete(req.user.id);
    res.json({ ok: true, message: "Sniper watch stopped." });
});
app.get("/new-watch/status", requireAuth, (req, res) => {
    const watch = userWatches.get(req.user.id);
    const user = getUserById(req.user.id);
    const cronSchedule = user?.cron_schedule || getDefaultCronForRole(user?.role || "standard");
    res.json({
        active: watch?.active || false,
        running: watch?.running || false,
        selectedIds: watch?.selectedIds || null,
        cron: cronSchedule,
        cronDescription: getCronDescription(cronSchedule),
        windowSeconds: WINDOW_SECONDS,
        startedAt: watch?.startedAt || null,
        lastRunAt: watch?.lastRunAt || null,
        lastRunAtHuman: humanTime(watch?.lastRunAt || null),
        lastAlerts: watch?.lastAlerts || 0,
        lastError: watch?.lastError || null,
    });
});
/* ============================================================================
   Cron Editor endpoints (protected)
   ========================================================================== */
app.get("/cron-editor", requireAuth, (req, res) => {
    const user = getUserById(req.user.id);
    if (!user)
        return res.status(404).send("User not found");
    const currentCron = user.cron_schedule || getDefaultCronForRole(user.role || "standard");
    const cronOptions = getCronOptionsForRole(user.role || "standard", user.id);
    // Sniper monitor functionality removed
    const hasActiveSniper = false;
    res.render("cron_editor", {
        user: req.user,
        currentCron,
        cronDescription: getCronDescription(currentCron),
        cronOptions,
        error: null,
        success: req.query.success === "1",
        hasActiveSniper,
        activeSearch: null
    });
});
app.post("/cron-editor/update", requireAuth, (req, res) => {
    const user = getUserById(req.user.id);
    if (!user)
        return res.status(404).send("User not found");
    // Sniper monitor functionality removed - no active searches
    const newCron = String(req.body.cron_schedule || "").trim();
    console.log("Cron update attempt:", { userId: user.id, newCron, userRole: user.role });
    if (!newCron) {
        return res.render("cron_editor", {
            user: req.user,
            currentCron: user.cron_schedule || getDefaultCronForRole(user.role || "standard"),
            cronDescription: getCronDescription(user.cron_schedule || getDefaultCronForRole(user.role || "standard")),
            cronOptions: getCronOptionsForRole(user.role || "standard", user.id),
            error: "Cron schedule cannot be empty",
            hasActiveSniper: false
        });
    }
    if (!validateCronSchedule(newCron)) {
        console.log("Cron validation failed for:", newCron);
        return res.render("cron_editor", {
            user: req.user,
            currentCron: user.cron_schedule || getDefaultCronForRole(user.role || "standard"),
            cronDescription: getCronDescription(user.cron_schedule || getDefaultCronForRole(user.role || "standard")),
            cronOptions: getCronOptionsForRole(user.role || "standard", user.id),
            error: "Invalid cron schedule format",
            hasActiveSniper: false
        });
    }
    // Check if user has permission for this cron schedule
    const allowedOptions = getCronOptionsForRole(user.role || "standard", user.id);
    const isAllowed = allowedOptions.some(opt => opt.value === newCron);
    if (!isAllowed) {
        return res.render("cron_editor", {
            user: req.user,
            currentCron: user.cron_schedule || getDefaultCronForRole(user.role || "standard"),
            cronDescription: getCronDescription(user.cron_schedule || getDefaultCronForRole(user.role || "standard")),
            cronOptions: getCronOptionsForRole(user.role || "standard", user.id),
            error: "Your plan doesn't allow this scan frequency. Please upgrade to access faster scanning.",
            hasActiveSniper: false
        });
    }
    // Additional premium feature validation for intervals
    const intervalValidation = premiumFeatures.validateSniperInterval(newCron, user.role || 'standard', user.id);
    if (!intervalValidation.valid) {
        return res.render("cron_editor", {
            user: req.user,
            currentCron: user.cron_schedule || getDefaultCronForRole(user.role || "standard"),
            cronDescription: getCronDescription(user.cron_schedule || getDefaultCronForRole(user.role || "standard")),
            cronOptions: getCronOptionsForRole(user.role || "standard", user.id),
            error: intervalValidation.reason,
            hasActiveSniper: false
        });
    }
    try {
        db.prepare("UPDATE users SET cron_schedule = ? WHERE id = ?").run(newCron, req.user.id);
        // Update the user's cron job immediately
        updateUserCronJob(req.user.id, newCron);
        res.redirect("/cron-editor?success=1");
    }
    catch (e) {
        // Sniper monitor functionality removed
        const hasActiveSniper = false;
        res.render("cron_editor", {
            user: req.user,
            currentCron: user.cron_schedule || getDefaultCronForRole(user.role || "standard"),
            cronDescription: getCronDescription(user.cron_schedule || getDefaultCronForRole(user.role || "standard")),
            cronOptions: getCronOptionsForRole(user.role || "standard", user.id),
            error: "Failed to update cron schedule: " + (e?.message || "Unknown error"),
            hasActiveSniper: hasActiveSniper,
            activeSearch: null
        });
    }
});
app.get("/cron-editor/options.json", requireAuth, (req, res) => {
    const user = getUserById(req.user.id);
    if (!user)
        return res.status(404).json({ error: "User not found" });
    const cronOptions = getCronOptionsForRole(user.role || "standard", user.id);
    res.json({
        ok: true,
        options: cronOptions,
        currentCron: user.cron_schedule || getDefaultCronForRole(user.role || "standard"),
        role: user.role || "standard"
    });
});
/* ============================================================================
   Telegram Configuration endpoints (protected)
   ========================================================================== */
app.get("/telegram-config", requireAuth, (req, res) => {
    const user = getUserById(req.user.id);
    if (!user)
        return res.status(404).send("User not found");
    // Get user's Telegram configuration
    const telegramConfig = db.prepare("SELECT * FROM user_telegram_config WHERE user_id = ?").get(req.user.id);
    res.render("telegram_config", {
        user: req.user,
        telegramConfig,
        error: null,
        success: req.query.success === "1"
    });
});
app.post("/telegram-config/update", requireAuth, (req, res) => {
    const user = getUserById(req.user.id);
    if (!user)
        return res.status(404).send("User not found");
    const botToken = String(req.body.bot_token || "").trim();
    const chatId = String(req.body.chat_id || "").trim();
    if (!botToken || !chatId) {
        const telegramConfig = db.prepare("SELECT * FROM user_telegram_config WHERE user_id = ?").get(req.user.id);
        return res.render("telegram_config", {
            user: req.user,
            telegramConfig,
            error: "Both bot token and chat ID are required"
        });
    }
    // Basic validation for bot token format
    if (!/^\d+:[A-Za-z0-9_-]+$/.test(botToken)) {
        const telegramConfig = db.prepare("SELECT * FROM user_telegram_config WHERE user_id = ?").get(req.user.id);
        return res.render("telegram_config", {
            user: req.user,
            telegramConfig,
            error: "Invalid bot token format. It should look like: 1234567890:ABCdefGHIjklMNOpqrsTUVwxyz"
        });
    }
    try {
        // Check if user already has a configuration
        const existingConfig = db.prepare("SELECT id FROM user_telegram_config WHERE user_id = ?").get(req.user.id);
        if (existingConfig) {
            // Update existing configuration
            db.prepare("UPDATE user_telegram_config SET bot_token = ?, chat_id = ?, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?").run(botToken, chatId, req.user.id);
        }
        else {
            // Insert new configuration
            db.prepare("INSERT INTO user_telegram_config (user_id, bot_token, chat_id) VALUES (?, ?, ?)").run(req.user.id, botToken, chatId);
        }
        res.redirect("/telegram-config?success=1");
    }
    catch (e) {
        const telegramConfig = db.prepare("SELECT * FROM user_telegram_config WHERE user_id = ?").get(req.user.id);
        res.render("telegram_config", {
            user: req.user,
            telegramConfig,
            error: "Failed to update Telegram configuration: " + (e?.message || "Unknown error")
        });
    }
});
app.post("/telegram-config/test", requireAuth, async (req, res) => {
    const user = getUserById(req.user.id);
    if (!user)
        return res.status(404).json({ error: "User not found" });
    // Get user's Telegram configuration
    const telegramConfig = db.prepare("SELECT * FROM user_telegram_config WHERE user_id = ?").get(req.user.id);
    if (!telegramConfig || !telegramConfig.bot_token || !telegramConfig.chat_id) {
        return res.status(400).json({ success: false, error: "No Telegram configuration found" });
    }
    try {
        // Send a test message
        const testMessage = `🧪 Test message from WATCHER!\n\n✅ Your Telegram bot is working correctly.\n🕒 Test sent at: ${new Date().toLocaleString('en-GB', { timeZone: 'Europe/London' })}`;
        console.log('Sending test message to Telegram...');
        const result = await sendTelegram(telegramConfig.bot_token, telegramConfig.chat_id, testMessage);
        console.log('Telegram test result:', result);
        if (result?.ok) {
            console.log('✅ Test message sent successfully');
            res.json({ success: true, message: "Test message sent successfully!" });
        }
        else {
            console.log('❌ Test message failed:', result?.description);
            res.status(500).json({ success: false, error: result?.description || "Failed to send test message" });
        }
    }
    catch (e) {
        console.error('❌ Test message error:', e.message);
        res.status(500).json({ success: false, error: e?.message || "Failed to send test message" });
    }
});
app.post("/telegram-config/delete", requireAuth, (req, res) => {
    const user = getUserById(req.user.id);
    if (!user)
        return res.status(404).json({ error: "User not found" });
    try {
        // Delete user's Telegram configuration
        db.prepare("DELETE FROM user_telegram_config WHERE user_id = ?").run(req.user.id);
        res.json({ success: true });
    }
    catch (e) {
        res.status(500).json({ success: false, error: e?.message || "Failed to delete configuration" });
    }
});
// Admin endpoint to fix Telegram config is_active status
app.post("/admin/fix-telegram-configs", requireAdmin, (req, res) => {
    try {
        // Update all existing Telegram configs to set is_active = 1
        const result = db.prepare("UPDATE user_telegram_config SET is_active = 1 WHERE is_active IS NULL OR is_active = 0").run();
        res.json({
            success: true,
            message: `Fixed ${result.changes} Telegram configurations`,
            changes: result.changes
        });
    }
    catch (e) {
        console.error('Fix Telegram configs error:', e);
        res.status(500).json({ success: false, error: e?.message || "Failed to fix configurations" });
    }
});
// Admin endpoint to update user's Telegram configuration
app.post("/admin/users/:id/telegram-config", requireAdmin, (req, res) => {
    const userId = Number(req.params.id);
    const { bot_token, chat_id } = req.body;
    console.log('Admin Telegram config update request:', {
        userId,
        bot_token: bot_token ? `${bot_token.substring(0, 10)}...` : null,
        chat_id: chat_id ? `${chat_id.substring(0, 5)}...` : null,
        body: req.body
    });
    if (!Number.isFinite(userId)) {
        console.log('Invalid user ID:', userId);
        return res.status(400).json({ success: false, error: "Invalid user ID" });
    }
    if (!bot_token || !chat_id) {
        console.log('Missing required fields:', { bot_token: !!bot_token, chat_id: !!chat_id });
        return res.status(400).json({ success: false, error: "Bot token and chat ID are required" });
    }
    try {
        // Check if user exists
        const user = db.prepare("SELECT id FROM users WHERE id = ?").get(userId);
        if (!user) {
            console.log('User not found:', userId);
            return res.status(404).json({ success: false, error: "User not found" });
        }
        console.log('User found:', user);
        // Update or insert Telegram configuration
        const existing = db.prepare("SELECT id FROM user_telegram_config WHERE user_id = ?").get(userId);
        if (existing) {
            console.log('Updating existing config for user:', userId);
            // Update existing config
            const result = db.prepare(`
        UPDATE user_telegram_config 
        SET bot_token = ?, chat_id = ?, is_active = 1, updated_at = datetime('now')
        WHERE user_id = ?
      `).run(bot_token, chat_id, userId);
            console.log('Update result:', result);
        }
        else {
            console.log('Creating new config for user:', userId);
            // Insert new config
            const result = db.prepare(`
        INSERT INTO user_telegram_config (user_id, bot_token, chat_id, is_active, created_at, updated_at)
        VALUES (?, ?, ?, 1, datetime('now'), datetime('now'))
      `).run(userId, bot_token, chat_id);
            console.log('Insert result:', result);
        }
        console.log('Telegram config updated successfully for user:', userId);
        res.json({ success: true, message: "Telegram configuration updated successfully" });
    }
    catch (e) {
        console.error('Update Telegram config error:', e);
        res.status(500).json({ success: false, error: e?.message || "Failed to update configuration" });
    }
});
// Admin endpoint to test user's Telegram configuration
app.post("/admin/users/:id/test-telegram", requireAdmin, async (req, res) => {
    const userId = Number(req.params.id);
    const { bot_token, chat_id } = req.body;
    console.log('Admin Telegram test request:', {
        userId,
        bot_token: bot_token ? `${bot_token.substring(0, 10)}...` : null,
        chat_id: chat_id ? `${chat_id.substring(0, 5)}...` : null
    });
    if (!Number.isFinite(userId)) {
        console.log('Invalid user ID for test:', userId);
        return res.status(400).json({ success: false, error: "Invalid user ID" });
    }
    if (!bot_token || !chat_id) {
        console.log('Missing required fields for test:', { bot_token: !!bot_token, chat_id: !!chat_id });
        return res.status(400).json({ success: false, error: "Bot token and chat ID are required" });
    }
    try {
        // Check if user exists
        const user = db.prepare("SELECT email FROM users WHERE id = ?").get(userId);
        if (!user) {
            console.log('User not found for test:', userId);
            return res.status(404).json({ success: false, error: "User not found" });
        }
        console.log('Testing Telegram for user:', user.email);
        // Send test message
        const testMessage = `🧪 Test message from WATCHER admin panel\n\nUser: ${user.email}\nTime: ${new Date().toLocaleString()}\n\nThis is a test message to verify your Telegram bot configuration is working correctly.`;
        const telegramResponse = await sendTelegram(bot_token, chat_id, testMessage);
        console.log('Telegram test response:', telegramResponse);
        if (telegramResponse && telegramResponse.ok) {
            console.log('Test message sent successfully');
            res.json({ success: true, message: "Test message sent successfully" });
        }
        else {
            console.log('Test failed:', telegramResponse?.description);
            res.json({ success: false, error: `Telegram API error: ${telegramResponse?.description || 'Unknown error'}` });
        }
    }
    catch (e) {
        console.error('Test Telegram config error:', e);
        res.status(500).json({ success: false, error: e?.message || "Failed to send test message" });
    }
});
app.get("/telegram-config/status.json", requireAuth, (req, res) => {
    const user = getUserById(req.user.id);
    if (!user)
        return res.status(404).json({ error: "User not found" });
    try {
        // Get user's Telegram configuration
        const telegramConfig = db.prepare("SELECT * FROM user_telegram_config WHERE user_id = ? AND is_active = 1").get(req.user.id);
        if (telegramConfig && telegramConfig.bot_token && telegramConfig.chat_id) {
            res.json({
                hasConfig: true,
                config: {
                    bot_token: telegramConfig.bot_token.substring(0, 10) + '...',
                    chat_id: telegramConfig.chat_id,
                    updated_at: telegramConfig.updated_at
                }
            });
        }
        else {
            res.json({ hasConfig: false });
        }
    }
    catch (e) {
        res.status(500).json({ hasConfig: false, error: e?.message || "Failed to check configuration" });
    }
});
/* ============================================================================
   "Run Sniper now" button (optional immediate start)
   ========================================================================== */
app.post("/run-newly-listed", requireAuth, (req, res) => {
    const raw = parseIdsParam(req.body.ids);
    const ids = onlyUserIds(req.user.id, raw);
    newWatch.active = true;
    newWatch.selectedIds = ids ?? null;
    newWatch.startedAt = Date.now();
    newWatch.lastError = null;
    newWatch.userId = req.user.id;
    res.redirect("/keywords");
});
/* ============================================================================
   Core scanning (per-user)
   ========================================================================== */
async function pollOnceWithProgress(send, selectedIds, mode, shouldStop, recentSeconds, userId) {
    if (!userId)
        throw new Error("Missing userId for scan");
    const token = await ensureToken();
    // Load only this user's keywords
    const all = qUserKeywords.all(userId);
    const idsFiltered = onlyUserIds(userId, selectedIds);
    const keywords = idsFiltered ? all.filter(k => idsFiltered.includes(k.id)) : all;
    const window = mode === "new" ? windowRangeISO(WINDOW_SECONDS)
        : mode === "recent" ? windowRangeISO(recentSeconds && recentSeconds > 0 ? recentSeconds : 24 * 3600)
            : null;
    send("start", {
        totalKeywords: keywords.length,
        windowSeconds: mode === "new"
            ? WINDOW_SECONDS
            : mode === "recent"
                ? (window ? Math.round((new Date(window.toISO).getTime() - new Date(window.fromISO).getTime()) / 1000) : 24 * 3600)
                : 0,
        mode,
    });
    let done = 0;
    let alerts = 0;
    for (const [idx, k] of keywords.entries()) {
        if (shouldStop())
            break;
        if (idx > 0)
            await sleep(1000 + Math.floor(Math.random() * 1000)); // Increased delay to respect rate limits
        const minPrice = (k.min_price ?? undefined) ?? DEFAULT_MIN_PRICE;
        const maxPrice = (k.max_price ?? undefined) ?? DEFAULT_MAX_PRICE;
        const format = (k.listing_format ?? undefined) ??
            DEFAULT_FORMAT;
        // Advanced filters
        const categoryId = k.category_id || undefined;
        const sellerUsername = k.seller_username || undefined;
        const sellerInclude = k.seller_include !== undefined ? Boolean(k.seller_include) : true;
        const condition = k.condition_filter || undefined;
        const location = k.location_filter || undefined;
        const shipping = k.shipping_filter || undefined;
        const filters = [];
        if (minPrice != null)
            filters.push(`min £${minPrice}`);
        if (maxPrice != null)
            filters.push(`max £${maxPrice}`);
        if (format)
            filters.push(format === "FIXED_PRICE" ? "BIN" : "Auction");
        if (categoryId)
            filters.push(`category: ${k.category_name || categoryId}`);
        if (sellerUsername)
            filters.push(`${sellerInclude ? 'include' : 'exclude'} seller: ${sellerUsername}`);
        if (condition)
            filters.push(`condition: ${condition}`);
        if (location)
            filters.push(`location: ${location}`);
        if (shipping)
            filters.push(`shipping: ${shipping}`);
        if (mode === "new")
            filters.push(`new in last ${WINDOW_SECONDS}s`);
        if (mode === "recent") {
            const from = new Date(window.fromISO).getTime();
            const to = new Date(window.toISO).getTime();
            const h = Math.round((to - from) / 3600000);
            filters.push(`listed in last ${h}h`);
        }
        send("keyword", { index: idx, id: k.id, term: k.term, filters: filters.join(", ") });
        let items;
        try {
            items = await searchNewlyListed(k.term, {
                limit: SEARCH_LIMIT,
                minPrice,
                maxPrice,
                format,
                categoryId,
                sellerUsername,
                sellerInclude,
                condition,
                location,
                shipping,
                environment: EBAY_ENV,
                user_id: userId,
                keyword_term: k.term,
                ...(window ? { startFromISO: window.fromISO, startToISO: window.toISO } : {}),
            });
        }
        catch (error) {
            if (error?.response?.status === 429) {
                send("error", {
                    message: "Rate limit exceeded. Please wait a moment and try again, or reduce the number of keywords.",
                    keyword: k.term,
                    retryAfter: error?.response?.headers?.['retry-after'] || 60
                });
                // Wait longer before continuing
                await sleep(5000 + Math.floor(Math.random() * 5000));
                continue;
            }
            throw error; // Re-throw other errors
        }
        const titleHits = items.filter((it) => titleMatches(k.term, it.title || ""));
        for (const it of titleHits) {
            if (shouldStop())
                break;
            console.log("De-dupe for THIS USER", userId, it.itemId);
            // De-dupe for THIS USER
            if (qUserSeenGlobal.get(userId, it.itemId)) {
                send("skip", { reason: "user-duplicate" });
                continue;
            }
            if (qSeen.get(k.id, it.itemId)) {
                markUserSeenGlobal.run(userId, it.itemId);
                send("skip", { reason: "already seen for keyword" });
                continue;
            }
            // mark before enrich
            markSeen.run(k.id, it.itemId);
            markUserSeenGlobal.run(userId, it.itemId);
            markSeenGlobal.run(it.itemId); // optional global mark
            const det = await getItemDetails(it.itemId, {
                environment: EBAY_ENV,
                user_id: userId,
                keyword_term: k.term
            });
            const descr = truncate(det.shortDescription || det.description || "", 500);
            const fmt = buyingOptionsToFormat(it.buyingOptions);
            const price = it.price ? `${it.price.value} ${it.price.currency}` : "—";
            const url = it.itemWebUrl || "";
            // Prefer "went live" (Browse): itemOriginDate, then fallback itemCreationDate.
            const startUTC = it.itemOriginDate ||
                it.itemCreationDate ||
                det.itemOriginDate ||
                det.itemCreationDate ||
                null;
            const createdUTC = it.itemCreationDate ||
                det.itemCreationDate ||
                null;
            // Persist to log (UTC fields)
            try {
                insertLogUser.run(k.id, it.itemId, it.title || "", descr || "", it.price?.value || "", it.price?.currency || "", fmt, url, startUTC, // item_start_utc
                createdUTC, // item_created_utc
                userId);
            }
            catch (e) {
                console.error("Insert log failed:", e.message);
            }
            // Telegram message with UK time
            const liveUK = formatLondon(startUTC);
            const msg = `<b>New eBay listing</b>\n` +
                `<b>Keyword:</b> ${escapeHtml(k.term)}\n` +
                `<b>Title:</b> ${escapeHtml(it.title || "")}\n` +
                (descr ? `<b>Description:</b> ${escapeHtml(descr)}\n` : "") +
                (startUTC ? `<b>Live (UK):</b> ${escapeHtml(liveUK || startUTC)}\n` : "") +
                `<b>Listing type:</b> ${escapeHtml(fmt || "")}\n` +
                `<b>Price:</b> ${escapeHtml(price)}\n` +
                `${url}`;
            // Send to user's personal Telegram bot if configured
            try {
                const userTelegramConfig = db.prepare("SELECT bot_token, chat_id FROM user_telegram_config WHERE user_id = ? AND is_active = 1").get(userId);
                if (userTelegramConfig && userTelegramConfig.bot_token && userTelegramConfig.chat_id) {
                    const result = await sendTelegram(userTelegramConfig.bot_token, userTelegramConfig.chat_id, msg);
                    if (!result?.ok) {
                        console.error(`Failed to send Telegram alert to user ${userId}:`, result?.description || "Unknown error");
                    }
                }
            }
            catch (e) {
                console.error(`Failed to send Telegram alert to user ${userId}:`, e);
            }
            alerts++;
            send("alert", { itemId: it.itemId, title: it.title || "" });
        }
        done++;
        const percent = Math.round((done / Math.max(1, keywords.length)) * 100);
        send("progress", { done, percent });
    }
    return { alerts, totalKeywords: keywords.length };
}
/* ============================================================================
   Token cache
   ========================================================================== */
let cachedToken = "";
let tokenExpiresAt = 0;
async function ensureToken() {
    const now = Date.now();
    if (!cachedToken || now > tokenExpiresAt) {
        const { token } = await getAppToken(EBAY_ENV);
        cachedToken = token;
        tokenExpiresAt = now + 55 * 60 * 1000;
    }
    return cachedToken;
}
/* ============================================================================
   Multi-user Cron System
   ========================================================================== */
// Store active watches per user
const userWatches = new Map();
// Get all users with active watches and their cron schedules
function getActiveUserWatches() {
    const users = db.prepare(`
    SELECT id, cron_schedule 
    FROM users 
    WHERE is_active = 1 
    AND cron_schedule IS NOT NULL 
    AND cron_schedule != ''
  `).all();
    return users.map(user => ({
        userId: user.id,
        cronSchedule: user.cron_schedule || getDefaultCronForRole("standard")
    }));
}
// Store cron job references for each user
const userCronJobs = new Map();
// Initialize cron jobs for each user
function initializeUserCronJobs() {
    const activeUsers = getActiveUserWatches();
    activeUsers.forEach(({ userId, cronSchedule }) => {
        createUserCronJob(userId, cronSchedule);
        // Initialize user watch in the Map if it doesn't exist
        if (!userWatches.has(userId)) {
            userWatches.set(userId, {
                active: true,
                running: false,
                selectedIds: null, // All keywords
                startedAt: Date.now(),
                lastRunAt: null,
                lastAlerts: 0,
                lastError: null,
                cronSchedule
            });
        }
    });
}
// Create or update a user's cron job
function createUserCronJob(userId, cronSchedule) {
    // Stop existing cron job if it exists
    if (userCronJobs.has(userId)) {
        userCronJobs.get(userId).stop();
        userCronJobs.delete(userId);
    }
    // Handle custom intervals differently from standard cron expressions
    if (isCustomInterval(cronSchedule)) {
        const intervalMs = getCustomIntervalMs(cronSchedule);
        if (intervalMs > 0) {
            // Use setInterval for custom intervals
            const intervalId = setInterval(async () => {
                await runUserWatch(userId);
            }, intervalMs);
            // Store the interval ID instead of a cron job
            userCronJobs.set(userId, { stop: () => clearInterval(intervalId) });
            console.log(`Initialized custom interval job for user ${userId}: ${cronSchedule} (${getCronDescription(cronSchedule)})`);
            return;
        }
    }
    // Create standard cron job for regular cron expressions
    const job = cron.schedule(cronSchedule, async () => {
        await runUserWatch(userId);
    }, {
        scheduled: true,
        timezone: "Europe/London"
    });
    userCronJobs.set(userId, job);
    console.log(`Initialized cron job for user ${userId}: ${cronSchedule} (${getCronDescription(cronSchedule)})`);
}
// Stop a user's cron job
function stopUserCronJob(userId) {
    if (userCronJobs.has(userId)) {
        userCronJobs.get(userId).stop();
        userCronJobs.delete(userId);
        console.log(`Stopped cron job for user ${userId}`);
    }
}
// Update a user's cron job
function updateUserCronJob(userId, newCronSchedule) {
    const user = getUserById(userId);
    if (!user || user.is_active === 0)
        return;
    // Update the user's watch in the map
    const existingWatch = userWatches.get(userId);
    if (existingWatch) {
        existingWatch.cronSchedule = newCronSchedule;
    }
    // Create new cron job with updated schedule
    createUserCronJob(userId, newCronSchedule);
    console.log(`Updated cron job for user ${userId}: ${newCronSchedule} (${getCronDescription(newCronSchedule)})`);
}
// Run watch for a specific user
async function runUserWatch(userId) {
    const user = getUserById(userId);
    if (!user || user.is_active === 0)
        return;
    const watch = userWatches.get(userId);
    if (!watch || !watch.active || watch.running)
        return;
    watch.running = true;
    try {
        const noop = (_, __) => { };
        const meta = await pollOnceWithProgress(noop, watch.selectedIds, "new", () => false, undefined, userId);
        watch.lastRunAt = Date.now();
        watch.lastAlerts = meta.alerts;
        watch.lastError = null;
    }
    catch (e) {
        watch.lastRunAt = Date.now();
        watch.lastError = e?.message || "Unknown error";
        console.error(`Cron watch error for user ${userId}:`, e?.message || e);
    }
    finally {
        watch.running = false;
    }
}
// Legacy cron for backward compatibility (runs every 2 minutes)
cron.schedule(CRON_SCHEDULE, async () => {
    if (!newWatch.active)
        return;
    if (newWatch.running)
        return;
    if (!newWatch.userId)
        return;
    newWatch.running = true;
    try {
        const noop = (_, __) => { };
        const meta = await pollOnceWithProgress(noop, newWatch.selectedIds, "new", () => false, undefined, newWatch.userId);
        newWatch.lastRunAt = Date.now();
        newWatch.lastAlerts = meta.alerts;
        newWatch.lastError = null;
    }
    catch (e) {
        newWatch.lastRunAt = Date.now();
        newWatch.lastError = e?.message || "Unknown error";
        console.error("Cron new-watch error:", e?.message || e);
    }
    finally {
        newWatch.running = false;
    }
});
/* ============================================================================
   Health check endpoint
   ========================================================================== */
app.get("/health", (req, res) => {
    res.status(200).json({
        status: "healthy",
        timestamp: new Date().toISOString(),
        uptime: process.uptime()
    });
});
/* ============================================================================
   Start Server - Listen BEFORE any slow startup tasks
   ========================================================================== */
app.listen(PORT, () => {
    console.log(`WATCHER running on http://localhost:${PORT} (env=${EBAY_ENV}, cron="${CRON_SCHEDULE}", new-window=${WINDOW_SECONDS}s)`);
    // Run startup probe AFTER server is listening (non-blocking)
    (async () => {
        try {
            const token = await ensureToken();
            const { fromISO, toISO } = windowRangeISO(WINDOW_SECONDS);
            const test = await searchNewlyListed("number plate", {
                limit: 1,
                startFromISO: fromISO,
                startToISO: toISO,
                environment: EBAY_ENV
            });
            console.log("Startup probe OK:", test?.[0]?.title || "no items (windowed)");
        }
        catch (e) {
            const status = e?.response?.status;
            console.error("Startup probe failed:", status || "", e?.response?.data || e.message);
        }
    })();
});
/* ============================================================================
   Database backup/restore endpoints (admin only)
   ========================================================================== */
app.get('/admin/backup-db', requireAdmin, (req, res) => {
    try {
        console.log('🔄 Creating database backup...');
        const backup = {
            timestamp: new Date().toISOString(),
            version: '1.0.0',
            data: {}
        };
        // Tables to backup
        const tables = [
            'users', 'keywords', 'api_keys', 'user_telegram_config',
            'sniper_searches', 'seen_items', 'user_seen', 'global_seen',
            'user_seen_global', 'alerts_log', 'logs', 'app_kv',
            'api_call_logs', 'api_calls'
        ];
        for (const table of tables) {
            try {
                const tableExists = db.prepare(`
          SELECT name FROM sqlite_master 
          WHERE type='table' AND name=?
        `).get(table);
                if (tableExists) {
                    const rows = db.prepare(`SELECT * FROM ${table}`).all();
                    backup.data[table] = rows;
                    console.log(`✅ Backed up ${table}: ${rows.length} records`);
                }
            }
            catch (error) {
                console.log(`⚠️ Error backing up ${table}:`, error instanceof Error ? error.message : String(error));
            }
        }
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="db-backup-${new Date().toISOString().slice(0, 10)}.json"`);
        res.json(backup);
        console.log('✅ Database backup completed');
    }
    catch (error) {
        console.error('❌ Backup failed:', error);
        res.status(500).json({ error: 'Backup failed', message: error instanceof Error ? error.message : String(error) });
    }
});
// Set up multer for file uploads
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 }, // 50MB limit
    fileFilter: (req, file, cb) => {
        // Only accept .json files
        if (file.mimetype === 'application/json' || file.originalname.endsWith('.json')) {
            cb(null, true);
        }
        else {
            cb(new Error('Only JSON files are allowed'), false);
        }
    }
});
// Restore endpoint with proper error handling
app.post('/admin/restore-db', requireAdmin, (req, res) => {
    const contentType = req.get('Content-Type') || '';
    if (contentType.includes('multipart/form-data')) {
        // Handle file upload with multer
        upload.single('backupFile')(req, res, (err) => {
            if (err) {
                console.error('Multer error:', err.message);
                return res.status(400).json({ error: 'File upload failed', message: err.message });
            }
            try {
                if (!req.file) {
                    return res.status(400).json({ error: 'No backup file provided' });
                }
                console.log('🔄 Starting file-based database restore...');
                console.log(`📁 File: ${req.file.originalname} (${req.file.size} bytes)`);
                // Parse JSON from uploaded file
                let backupData;
                try {
                    backupData = JSON.parse(req.file.buffer.toString('utf8'));
                }
                catch (parseError) {
                    console.error('JSON parse error:', parseError);
                    return res.status(400).json({
                        error: 'Invalid JSON file',
                        message: 'The uploaded file is not valid JSON'
                    });
                }
                if (!backupData || !backupData.data) {
                    return res.status(400).json({ error: 'Invalid backup file format - missing data property' });
                }
                console.log(`📅 Restoring backup from: ${backupData.timestamp}`);
                restoreDatabaseFromData(backupData, res);
            }
            catch (error) {
                console.error('❌ File restore failed:', error);
                return res.status(500).json({
                    error: 'Restore failed',
                    message: error instanceof Error ? error.message : String(error)
                });
            }
        });
    }
    else {
        // Handle JSON data restore (existing functionality)
        try {
            console.log('🔄 Starting JSON database restore...');
            const backup = req.body;
            if (!backup || !backup.data) {
                return res.status(400).json({ error: 'Invalid backup data' });
            }
            console.log(`📅 Restoring backup from: ${backup.timestamp}`);
            restoreDatabaseFromData(backup, res);
        }
        catch (error) {
            console.error('❌ JSON restore failed:', error);
            return res.status(500).json({ error: 'Restore failed', message: error instanceof Error ? error.message : String(error) });
        }
    }
});
// Helper function to restore database from backup data
function restoreDatabaseFromData(backup, res) {
    try {
        db.exec('BEGIN TRANSACTION');
        let totalRestored = 0;
        for (const [tableName, rows] of Object.entries(backup.data)) {
            if (!Array.isArray(rows) || rows.length === 0)
                continue;
            try {
                // Clear existing data
                db.prepare(`DELETE FROM ${tableName}`).run();
                // Get column names and prepare insert
                const columns = Object.keys(rows[0]);
                const placeholders = columns.map(() => '?').join(', ');
                const insertStmt = db.prepare(`
          INSERT INTO ${tableName} (${columns.join(', ')}) 
          VALUES (${placeholders})
        `);
                // Insert all rows
                for (const row of rows) {
                    const values = columns.map(col => row[col]);
                    insertStmt.run(values);
                    totalRestored++;
                }
                console.log(`✅ Restored ${tableName}: ${rows.length} records`);
            }
            catch (error) {
                console.log(`⚠️ Error restoring ${tableName}:`, error instanceof Error ? error.message : String(error));
            }
        }
        db.exec('COMMIT');
        console.log(`🎉 Database restore completed! Total records: ${totalRestored}`);
        res.json({
            success: true,
            message: `Database restored successfully. ${totalRestored} records restored.`,
            timestamp: backup.timestamp
        });
    }
    catch (error) {
        console.error('❌ Restore failed:', error);
        db.exec('ROLLBACK');
        res.status(500).json({ error: 'Restore failed', message: error instanceof Error ? error.message : String(error) });
    }
}
// Backup management page
app.get('/admin/backup', requireAdmin, (req, res) => {
    res.render('admin_backup', { user: req.user });
});
// Create backup endpoint
app.post('/admin/backup/create', requireAdmin, async (req, res) => {
    try {
        console.log('🔄 Creating database backup via API...');
        // Use the backup script
        const { spawn } = await import('child_process');
        const backupProcess = spawn('node', ['scripts/backup-db.mjs', 'create'], {
            cwd: process.cwd(),
            stdio: 'pipe'
        });
        let output = '';
        let error = '';
        backupProcess.stdout.on('data', (data) => {
            output += data.toString();
        });
        backupProcess.stderr.on('data', (data) => {
            error += data.toString();
        });
        backupProcess.on('close', (code) => {
            if (code === 0) {
                console.log('✅ Backup created successfully');
                res.json({ ok: true, message: 'Backup created successfully', output });
            }
            else {
                console.error('❌ Backup failed:', error);
                res.status(500).json({ ok: false, error: 'Backup failed', details: error });
            }
        });
    }
    catch (error) {
        console.error('Error creating backup:', error);
        res.status(500).json({ ok: false, error: 'Failed to create backup' });
    }
});
// Download backup endpoint
app.get('/admin/backup/download', requireAdmin, (req, res) => {
    try {
        console.log('🔄 Creating comprehensive database backup...');
        // Get all table names from the database
        const tableQuery = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name NOT LIKE 'sqlite_%'
      ORDER BY name
    `);
        const tables = tableQuery.all();
        const tableNames = tables.map(t => t.name);
        console.log(`📋 Found ${tableNames.length} tables:`, tableNames);
        const exportData = {
            metadata: {
                created: new Date().toISOString(),
                version: '2.0.0',
                source: 'eBay Alerts WATCHER',
                database_version: 'SQLite',
                total_tables: tableNames.length
            },
            data: {}
        };
        let totalRecords = 0;
        // Export each table with schema information
        tableNames.forEach(tableName => {
            try {
                // Get table schema
                const schemaQuery = db.prepare(`PRAGMA table_info(${tableName})`);
                const schema = schemaQuery.all();
                // Get all data from table
                const rows = db.prepare(`SELECT * FROM ${tableName}`).all();
                exportData.data[tableName] = {
                    schema: schema,
                    rows: rows,
                    count: rows.length
                };
                totalRecords += rows.length;
                console.log(`📦 Exported ${tableName}: ${rows.length} records`);
            }
            catch (error) {
                console.log(`⚠️ Could not export ${tableName}:`, error instanceof Error ? error.message : String(error));
                exportData.data[tableName] = {
                    schema: [],
                    rows: [],
                    count: 0,
                    error: error instanceof Error ? error.message : String(error)
                };
            }
        });
        exportData.metadata.total_records = totalRecords;
        const timestamp = new Date().toISOString()
            .replace(/[:.]/g, '-')
            .replace('T', '_')
            .split('.')[0];
        const filename = `ebay-alerts-backup-${timestamp}.json`;
        console.log(`✅ Backup created: ${filename} (${totalRecords} total records)`);
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        res.json(exportData);
    }
    catch (error) {
        console.error('Error creating JSON export:', error);
        res.status(500).json({ error: 'Failed to create backup export' });
    }
});
// Upload backup endpoint
app.post('/admin/backup/upload', requireAdmin, upload.single('backupFile'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ ok: false, error: 'No backup file provided' });
        }
        console.log('🔄 Processing uploaded backup file...');
        console.log(`📄 File: ${req.file.originalname}, Size: ${req.file.size} bytes`);
        // Parse the uploaded JSON file
        let backupData;
        try {
            backupData = JSON.parse(req.file.buffer.toString('utf8'));
        }
        catch (parseError) {
            console.error('❌ Invalid JSON file:', parseError);
            return res.status(400).json({ ok: false, error: 'Invalid JSON file format' });
        }
        // Validate backup structure
        if (!backupData.metadata || !backupData.data) {
            return res.status(400).json({ ok: false, error: 'Invalid backup file structure' });
        }
        console.log(`📋 Backup metadata:`, {
            version: backupData.metadata.version,
            created: backupData.metadata.created,
            total_tables: backupData.metadata.total_tables,
            total_records: backupData.metadata.total_records
        });
        res.json({
            ok: true,
            message: 'Backup file uploaded and validated successfully',
            metadata: backupData.metadata,
            tables: Object.keys(backupData.data),
            ready_for_restore: true
        });
    }
    catch (error) {
        console.error('Error processing backup upload:', error);
        res.status(500).json({ ok: false, error: 'Failed to process backup file' });
    }
});
// Restore from backup endpoint
app.post('/admin/backup/restore', requireAdmin, upload.single('backupFile'), async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ ok: false, error: 'No backup file provided' });
        }
        console.log('🔄 Starting database restore from backup...');
        console.log(`📄 File: ${req.file.originalname}, Size: ${req.file.size} bytes`);
        // Parse the uploaded JSON file
        let backupData;
        try {
            backupData = JSON.parse(req.file.buffer.toString('utf8'));
        }
        catch (parseError) {
            console.error('❌ Invalid JSON file:', parseError);
            return res.status(400).json({ ok: false, error: 'Invalid JSON file format' });
        }
        // Validate backup structure
        if (!backupData.metadata || !backupData.data) {
            return res.status(400).json({ ok: false, error: 'Invalid backup file structure' });
        }
        // Create a backup of current database before restore
        console.log('💾 Creating safety backup before restore...');
        const { spawn } = await import('child_process');
        const backupProcess = spawn('node', ['scripts/backup-db.mjs', 'create'], {
            cwd: process.cwd(),
            stdio: 'pipe'
        });
        await new Promise((resolve, reject) => {
            let output = '';
            let error = '';
            backupProcess.stdout.on('data', (data) => {
                output += data.toString();
            });
            backupProcess.stderr.on('data', (data) => {
                error += data.toString();
            });
            backupProcess.on('close', (code) => {
                if (code === 0) {
                    console.log('✅ Safety backup created');
                    resolve(output);
                }
                else {
                    console.error('❌ Safety backup failed:', error);
                    reject(new Error('Safety backup failed'));
                }
            });
        });
        // Begin restore process
        console.log('🔄 Starting database restore...');
        // Start transaction
        db.exec('BEGIN TRANSACTION');
        let totalRestored = 0;
        const restoreResults = {};
        try {
            // Restore each table
            for (const [tableName, tableData] of Object.entries(backupData.data)) {
                if (!tableData || typeof tableData !== 'object' || !('rows' in tableData) || !Array.isArray(tableData.rows)) {
                    console.log(`⚠️ Skipping invalid table data: ${tableName}`);
                    continue;
                }
                const rows = tableData.rows;
                if (rows.length === 0) {
                    console.log(`📋 Table ${tableName}: No data to restore`);
                    restoreResults[tableName] = { restored: 0, skipped: 0 };
                    continue;
                }
                try {
                    // Clear existing data
                    db.exec(`DELETE FROM ${tableName}`);
                    // Insert backup data
                    if (rows.length > 0) {
                        const columns = Object.keys(rows[0]);
                        const placeholders = columns.map(() => '?').join(', ');
                        const insertSql = `INSERT INTO ${tableName} (${columns.join(', ')}) VALUES (${placeholders})`;
                        const insert = db.prepare(insertSql);
                        for (const row of rows) {
                            insert.run(...columns.map(col => row[col]));
                        }
                        totalRestored += rows.length;
                        restoreResults[tableName] = { restored: rows.length, skipped: 0 };
                        console.log(`✅ Restored ${tableName}: ${rows.length} records`);
                    }
                }
                catch (tableError) {
                    console.error(`❌ Error restoring ${tableName}:`, tableError);
                    restoreResults[tableName] = {
                        restored: 0,
                        skipped: rows.length,
                        error: tableError instanceof Error ? tableError.message : String(tableError)
                    };
                }
            }
            // Commit transaction
            db.exec('COMMIT');
            console.log(`✅ Database restore completed! ${totalRestored} records restored.`);
            res.json({
                ok: true,
                message: 'Database restored successfully',
                metadata: backupData.metadata,
                restore_results: restoreResults,
                total_restored: totalRestored
            });
        }
        catch (restoreError) {
            // Rollback on error
            db.exec('ROLLBACK');
            console.error('❌ Restore failed, rolling back:', restoreError);
            throw restoreError;
        }
    }
    catch (error) {
        console.error('Error restoring from backup:', error);
        res.status(500).json({
            ok: false,
            error: 'Failed to restore from backup',
            details: error instanceof Error ? error.message : String(error)
        });
    }
});
// Database statistics endpoint for backup page
app.get('/admin/database-stats', requireAdmin, async (req, res) => {
    try {
        const userCount = db.prepare("SELECT COUNT(*) as count FROM users").get();
        const keywordCount = db.prepare("SELECT COUNT(*) as count FROM keywords").get();
        const apiKeyCount = db.prepare("SELECT COUNT(*) as count FROM api_keys").get();
        // Get last backup time from backup files
        let lastBackup = 'Never';
        try {
            const fs = await import('fs');
            const path = await import('path');
            const backupDir = path.join(__dirname, '..', 'backups');
            if (fs.existsSync(backupDir)) {
                const files = fs.readdirSync(backupDir)
                    .filter((file) => file.endsWith('.db'))
                    .map((file) => {
                    const filePath = path.join(backupDir, file);
                    const stats = fs.statSync(filePath);
                    return {
                        name: file,
                        mtime: stats.mtime
                    };
                })
                    .sort((a, b) => b.mtime - a.mtime);
                if (files.length > 0) {
                    lastBackup = files[0].mtime.toLocaleString();
                }
            }
        }
        catch (backupError) {
            console.log('Could not determine last backup time:', backupError);
        }
        // Calculate database size
        let dbSize = 'Unknown';
        try {
            const fs = await import('fs');
            const dbPath = path.join(__dirname, '..', 'data.db');
            if (fs.existsSync(dbPath)) {
                const stats = fs.statSync(dbPath);
                const sizeInMB = (stats.size / (1024 * 1024)).toFixed(2);
                dbSize = `${sizeInMB} MB`;
            }
        }
        catch (sizeError) {
            console.log('Could not determine database size:', sizeError);
        }
        const stats = {
            users: userCount?.count || 0,
            keywords: keywordCount?.count || 0,
            apiKeys: apiKeyCount?.count || 0,
            dbSize: dbSize,
            lastBackup: lastBackup
        };
        res.json({ ok: true, stats });
    }
    catch (error) {
        console.error('Error getting database stats:', error);
        res.status(500).json({ ok: false, error: 'Failed to get database statistics' });
    }
});
// Source code download endpoint
app.get('/admin/download-source', requireAdmin, async (req, res) => {
    try {
        console.log('🔄 Creating source code archive...');
        const archiver = await import('archiver');
        const { readdir, stat } = await import('fs/promises');
        const path = await import('path');
        // Create a timestamp for the archive name
        const timestamp = new Date().toISOString()
            .replace(/[:.]/g, '-')
            .replace('T', '_')
            .split('.')[0];
        const archiveName = `ebay-alerts-source-${timestamp}.zip`;
        // Set headers for file download
        res.setHeader('Content-Type', 'application/zip');
        res.setHeader('Content-Disposition', `attachment; filename="${archiveName}"`);
        // Create archive
        const archive = archiver.default('zip', {
            zlib: { level: 9 } // Maximum compression
        });
        // Pipe archive to response
        archive.pipe(res);
        // Handle archive errors
        archive.on('error', (err) => {
            console.error('Archive error:', err);
            res.status(500).json({ error: 'Failed to create source code archive' });
        });
        // Function to add files to archive recursively
        async function addDirectoryToArchive(dirPath, archivePath = '') {
            try {
                const items = await readdir(dirPath);
                for (const item of items) {
                    const fullPath = path.join(dirPath, item);
                    const itemStat = await stat(fullPath);
                    const relativePath = path.join(archivePath, item);
                    // Skip excluded directories and files
                    if (shouldExclude(item, fullPath)) {
                        continue;
                    }
                    if (itemStat.isDirectory()) {
                        await addDirectoryToArchive(fullPath, relativePath);
                    }
                    else {
                        archive.file(fullPath, { name: relativePath });
                    }
                }
            }
            catch (error) {
                console.error(`Error reading directory ${dirPath}:`, error);
            }
        }
        // Function to determine if file/directory should be excluded
        function shouldExclude(item, fullPath) {
            const excludePatterns = [
                'node_modules',
                '.git',
                'dist',
                'backups',
                'versions',
                'downloaded-code',
                'source-archives',
                '.DS_Store',
                '*.log',
                '*.tar.gz',
                '*.zip',
                'data.db',
                'data.db-shm',
                'data.db-wal'
            ];
            return excludePatterns.some(pattern => {
                if (pattern.includes('*')) {
                    return item.includes(pattern.replace('*', ''));
                }
                return item === pattern || fullPath.includes(pattern);
            });
        }
        // Add current directory to archive
        await addDirectoryToArchive(process.cwd());
        // Finalize the archive
        await archive.finalize();
        console.log(`✅ Source code archive created: ${archiveName}`);
    }
    catch (error) {
        console.error('Error creating source code download:', error);
        res.status(500).json({ error: 'Failed to create source code download' });
    }
});
/* ============================================================================
   Code Download Endpoints (admin only)
   ========================================================================== */
// Serve source code files for download
app.get('/admin/code/*', requireAdmin, (req, res) => {
    try {
        const filePath = req.params[0]; // Everything after /admin/code/
        // Security: prevent directory traversal
        if (filePath.includes('..') || filePath.includes('~')) {
            return res.status(400).json({ error: 'Invalid file path' });
        }
        // Map file paths to actual locations
        let actualPath;
        if (filePath.startsWith('src/')) {
            actualPath = path.join(process.cwd(), 'dist', filePath);
        }
        else if (filePath.startsWith('views/')) {
            actualPath = path.join(process.cwd(), 'dist', filePath);
        }
        else if (filePath.startsWith('public/')) {
            actualPath = path.join(process.cwd(), filePath);
        }
        else if (filePath.startsWith('scripts/')) {
            actualPath = path.join(process.cwd(), filePath);
        }
        else {
            // Root level files
            actualPath = path.join(process.cwd(), filePath);
        }
        // Check if file exists
        if (!fs.existsSync(actualPath)) {
            return res.status(404).json({ error: 'File not found' });
        }
        // Check if it's a file (not directory)
        if (!fs.statSync(actualPath).isFile()) {
            return res.status(400).json({ error: 'Path is not a file' });
        }
        // Set appropriate content type
        const ext = path.extname(actualPath).toLowerCase();
        const contentTypes = {
            '.js': 'application/javascript',
            '.ts': 'application/typescript',
            '.json': 'application/json',
            '.ejs': 'text/html',
            '.css': 'text/css',
            '.svg': 'image/svg+xml',
            '.md': 'text/markdown',
            '.yml': 'text/yaml',
            '.yaml': 'text/yaml',
            '.sh': 'text/plain',
            '.mjs': 'application/javascript'
        };
        const contentType = contentTypes[ext] || 'text/plain';
        res.setHeader('Content-Type', contentType);
        // Send file
        res.sendFile(actualPath);
    }
    catch (error) {
        console.error('Error serving code file:', error);
        res.status(500).json({ error: 'Failed to serve file' });
    }
});
// Code download management page
app.get('/admin/code-download', requireAdmin, (req, res) => {
    res.render('admin_code_download', { user: req.user });
});
// Get list of available files for download
app.get('/admin/code-list', requireAdmin, (req, res) => {
    try {
        const files = [
            // Source code files
            'src/server.js',
            'src/db.js',
            'src/auth.js',
            'src/ebay.js',
            'src/ebayAuth.js',
            'src/ebayClient.js',
            'src/ebayClientWithRotation.js',
            'src/ebayCategories.js',
            'src/keywordSuggestions.js',
            'src/notifier.js',
            'src/premiumFeatures.js',
            'src/sniperService.js',
            'src/apiKeyManager.js',
            'src/aiKeywordHelper.js',
            // View files
            'views/layout.ejs',
            'views/login.ejs',
            'views/register.ejs',
            'views/keywords.ejs',
            'views/logs.ejs',
            'views/admin.ejs',
            'views/admin_api_keys.ejs',
            'views/admin_backup.ejs',
            'views/admin_keywords.ejs',
            'views/admin_sniper_monitor.ejs',
            'views/admin_user_keywords.ejs',
            'views/admin_user_logs.ejs',
            'views/cron_editor.ejs',
            'views/telegram_config.ejs',
            'views/user_profile.ejs',
            'views/partials/_header.ejs',
            // Configuration files
            'package.json',
            'package-lock.json',
            'tsconfig.json',
            'docker-compose.yml',
            'Dockerfile',
            // Public assets
            'public/favicon.svg',
            'public/logo.svg',
            'public/mobile.css',
            // Scripts
            'scripts/backup-db.mjs',
            'scripts/backup-manager.sh',
            'scripts/dev.sh',
            'scripts/list_users.mjs',
            'scripts/release.sh',
            'scripts/restore-db.mjs',
            'scripts/setup-auto-backup.sh',
            'scripts/version.mjs',
            // Documentation
            'README.md',
            'API_KEY_ROTATION.md',
            'CHANGELOG.md',
            'DEPLOYMENT.md',
            'PREMIUM_FEATURES.md',
            'RELEASE_WORKFLOW.md',
            'SNIPER_CONFIG.md',
            'VERSION_MANAGEMENT.md'
        ];
        // Check which files actually exist
        const existingFiles = files.filter(file => {
            let actualPath;
            if (file.startsWith('src/') || file.startsWith('views/')) {
                actualPath = path.join(process.cwd(), 'dist', file);
            }
            else {
                actualPath = path.join(process.cwd(), file);
            }
            return fs.existsSync(actualPath);
        });
        res.json({
            ok: true,
            files: existingFiles,
            total: existingFiles.length
        });
    }
    catch (error) {
        console.error('Error getting code list:', error);
        res.status(500).json({ error: 'Failed to get code list' });
    }
});
/* ============================================================================
   Error Handling Middleware
   ========================================================================== */
// Global Error Handler
app.use((err, req, res, next) => {
    console.error('Global error handler:', err);
    const statusCode = err.status || err.statusCode || 500;
    res.status(statusCode).json({
        error: err.message || 'Internal Server Error',
        status: statusCode
    });
});
/* ============================================================================
   Start server
   ========================================================================== */
/* ============================================================================
   License Keys Management Routes
   ========================================================================== */
// License keys management page
app.get("/admin/license-keys", requireAdmin, (req, res) => {
    try {
        const stats = getLicenseKeyStats();
        const subscriptionStats = getPremiumSubscriptionStats();
        res.render("admin_license_keys", {
            user: req.user,
            stats,
            subscriptionStats
        });
    }
    catch (error) {
        console.error('Error loading license keys page:', error);
        res.status(500).send('Error loading license keys page');
    }
});
// Get all license keys (JSON API)
app.get("/admin/license-keys.json", requireAdmin, (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 50;
        const offset = parseInt(req.query.offset) || 0;
        const licenseKeys = getAllLicenseKeys(limit, offset);
        const totalCount = getLicenseKeyCount();
        res.json({
            success: true,
            licenseKeys,
            totalCount,
            limit,
            offset,
            hasMore: offset + limit < totalCount
        });
    }
    catch (error) {
        console.error('Error getting license keys:', error);
        res.status(500).json({ success: false, error: 'Failed to get license keys' });
    }
});
// Create new license key
app.post("/admin/license-keys", requireAdmin, (req, res) => {
    try {
        const { durationDays, notes } = req.body;
        if (!durationDays || !Number.isInteger(Number(durationDays)) || Number(durationDays) <= 0) {
            return res.status(400).json({
                success: false,
                error: 'Valid duration in days is required'
            });
        }
        const licenseKey = createLicenseKey(Number(durationDays), req.user.id, notes);
        console.log(`Admin ${req.user.username} created license key: ${licenseKey.key_code} (${durationDays} days)`);
        res.json({
            success: true,
            licenseKey,
            message: `License key created successfully: ${licenseKey.key_code}`
        });
    }
    catch (error) {
        console.error('Error creating license key:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to create license key'
        });
    }
});
// Get license key statistics
app.get("/admin/license-keys/stats.json", requireAdmin, (req, res) => {
    try {
        const stats = getLicenseKeyStats();
        const subscriptionStats = getPremiumSubscriptionStats();
        res.json({
            success: true,
            stats,
            subscriptionStats
        });
    }
    catch (error) {
        console.error('Error getting license key stats:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to get license key statistics'
        });
    }
});
// Get list of creators for filter
app.get("/admin/license-keys/creators", requireAdmin, (req, res) => {
    try {
        const creators = db.prepare(`
      SELECT DISTINCT u.id, u.username 
      FROM users u 
      INNER JOIN license_keys lk ON u.id = lk.created_by_admin_id 
      WHERE u.role = 'admin'
      ORDER BY u.username
    `).all();
        res.json({
            success: true,
            creators
        });
    }
    catch (error) {
        console.error('Error getting creators:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to get creators list'
        });
    }
});
// Cleanup expired subscriptions
app.post("/admin/license-keys/cleanup", requireAdmin, (req, res) => {
    try {
        const cleanedCount = cleanupExpiredSubscriptions();
        console.log(`Admin ${req.user.username} cleaned up ${cleanedCount} expired subscriptions`);
        res.json({
            success: true,
            message: `Cleaned up ${cleanedCount} expired subscriptions`,
            cleanedCount
        });
    }
    catch (error) {
        console.error('Error cleaning up expired subscriptions:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to cleanup expired subscriptions'
        });
    }
});
// Cleanup expired license keys (permanently deletes them)
app.post("/admin/license-keys/cleanup-expired-keys", requireAdmin, (req, res) => {
    try {
        const cleanedCount = cleanupExpiredLicenseKeys();
        console.log(`Admin ${req.user.username} cleaned up ${cleanedCount} expired license keys`);
        res.json({
            success: true,
            message: `Cleaned up ${cleanedCount} expired license keys`,
            cleanedCount
        });
    }
    catch (error) {
        console.error('Error cleaning up expired license keys:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to cleanup expired license keys'
        });
    }
});
// Export license keys
app.get("/admin/license-keys/export", requireAdmin, (req, res) => {
    try {
        const { format, status, creator, dateRange, durationMin, durationMax } = req.query;
        // Build the query with filters
        let query = `
      SELECT lk.*, u.username as created_by_username, u2.username as used_by_username
      FROM license_keys lk
      LEFT JOIN users u ON lk.created_by_admin_id = u.id
      LEFT JOIN users u2 ON lk.used_by_user_id = u2.id
      WHERE 1=1
    `;
        const params = [];
        // Status filter
        if (status && status !== 'all') {
            if (status === 'unused') {
                query += ' AND lk.is_used = 0';
            }
            else if (status === 'used') {
                query += ' AND lk.is_used = 1';
            }
            else if (status === 'expired') {
                query += ' AND lk.expires_at < datetime("now")';
            }
        }
        // Creator filter
        if (creator && creator !== 'all') {
            query += ' AND lk.created_by_admin_id = ?';
            params.push(creator);
        }
        // Duration filter
        if (durationMin && durationMax) {
            query += ' AND lk.duration_days >= ? AND lk.duration_days <= ?';
            params.push(durationMin, durationMax);
        }
        else if (durationMin) {
            query += ' AND lk.duration_days >= ?';
            params.push(durationMin);
        }
        else if (durationMax) {
            query += ' AND lk.duration_days <= ?';
            params.push(durationMax);
        }
        // Date range filter
        if (dateRange && dateRange !== 'all') {
            const now = new Date();
            let startDate;
            switch (dateRange) {
                case 'today':
                    startDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
                    break;
                case 'week':
                    startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                    break;
                case 'month':
                    startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
                    break;
                case 'quarter':
                    startDate = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
                    break;
                case 'year':
                    startDate = new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000);
                    break;
                default:
                    startDate = new Date(0);
            }
            query += ' AND lk.created_at >= ?';
            params.push(startDate.toISOString());
        }
        query += ' ORDER BY lk.created_at DESC';
        const licenseKeys = db.prepare(query).all(...params);
        // Generate filename with timestamp
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
        let filename = `license-keys-export-${timestamp}`;
        if (format === 'csv') {
            filename += '.csv';
            // Generate CSV content
            const headers = [
                'Key Code',
                'Duration (Days)',
                'Status',
                'Used By',
                'Used At',
                'Expires At',
                'Created By',
                'Created At',
                'Notes'
            ];
            const csvRows = [headers.join(',')];
            licenseKeys.forEach(key => {
                const status = key.is_used ? 'Used' : 'Unused';
                const usedBy = key.used_by_username || '';
                const usedAt = key.used_at ? new Date(key.used_at).toLocaleString() : '';
                const expiresAt = key.expires_at ? new Date(key.expires_at).toLocaleString() : '';
                const createdAt = new Date(key.created_at).toLocaleString();
                const notes = (key.notes || '').replace(/"/g, '""'); // Escape quotes
                const keyCode = key.key_code.replace(/"/g, '""'); // Escape quotes
                const row = [
                    `"${keyCode}"`,
                    key.duration_days,
                    status,
                    `"${usedBy}"`,
                    `"${usedAt}"`,
                    `"${expiresAt}"`,
                    `"${key.created_by_username || ''}"`,
                    `"${createdAt}"`,
                    `"${notes}"`
                ];
                csvRows.push(row.join(','));
            });
            const csvContent = csvRows.join('\n');
            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.send(csvContent);
        }
        else if (format === 'json') {
            filename += '.json';
            const exportData = {
                exportedAt: new Date().toISOString(),
                totalKeys: licenseKeys.length,
                filters: {
                    status,
                    creator,
                    dateRange,
                    durationMin,
                    durationMax
                },
                licenseKeys: licenseKeys.map(key => ({
                    keyCode: key.key_code,
                    durationDays: key.duration_days,
                    status: key.is_used ? 'used' : 'unused',
                    usedBy: key.used_by_username,
                    usedAt: key.used_at,
                    expiresAt: key.expires_at,
                    createdBy: key.created_by_username,
                    createdAt: key.created_at,
                    notes: key.notes
                }))
            };
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.json(exportData);
        }
        else if (format === 'txt') {
            filename += '.txt';
            const txtContent = licenseKeys.map(key => key.key_code).join('\n');
            res.setHeader('Content-Type', 'text/plain');
            res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
            res.send(txtContent);
        }
        else {
            return res.status(400).json({
                success: false,
                error: 'Invalid format. Supported formats: csv, json, txt'
            });
        }
        console.log(`Admin ${req.user.username} exported ${licenseKeys.length} license keys in ${format} format`);
    }
    catch (error) {
        console.error('Error exporting license keys:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to export license keys'
        });
    }
});
// Bulk generate license keys
app.post("/admin/license-keys/bulk", requireAdmin, (req, res) => {
    try {
        const { quantity, durationDays, notes } = req.body;
        if (!quantity || !Number.isInteger(Number(quantity)) || Number(quantity) <= 0 || Number(quantity) > 100) {
            return res.status(400).json({
                success: false,
                error: 'Valid quantity between 1 and 100 is required'
            });
        }
        if (!durationDays || !Number.isInteger(Number(durationDays)) || Number(durationDays) <= 0) {
            return res.status(400).json({
                success: false,
                error: 'Valid duration in days is required'
            });
        }
        const licenseKeys = [];
        const numKeys = Number(quantity);
        const duration = Number(durationDays);
        // Generate multiple license keys
        for (let i = 0; i < numKeys; i++) {
            const licenseKey = createLicenseKey(duration, req.user.id, notes);
            licenseKeys.push(licenseKey);
        }
        console.log(`Admin ${req.user.username} bulk generated ${numKeys} license keys (${duration} days each)`);
        res.json({
            success: true,
            licenseKeys,
            message: `Successfully generated ${numKeys} license keys`
        });
    }
    catch (error) {
        console.error('Error bulk generating license keys:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to bulk generate license keys'
        });
    }
});
/* ============================================================================
   User License Key Redemption Routes
   ========================================================================== */
// User redemption page
app.get("/redeem", requireAuth, (req, res) => {
    try {
        const subscription = getUserPremiumSubscription(req.user.id);
        const allSubscriptions = getUserPremiumSubscriptions(req.user.id);
        res.render("redeem", {
            user: req.user,
            currentSubscription: subscription,
            allSubscriptions
        });
    }
    catch (error) {
        console.error('Error loading redemption page:', error);
        res.status(500).send('Error loading redemption page');
    }
});
// Redeem license key
app.post("/redeem", requireAuth, (req, res) => {
    try {
        const { licenseKey } = req.body;
        if (!licenseKey || typeof licenseKey !== 'string') {
            return res.status(400).json({
                success: false,
                error: 'License key is required'
            });
        }
        const result = redeemLicenseKey(licenseKey.trim().toUpperCase(), req.user.id);
        if (result.success) {
            console.log(`User ${req.user.username} redeemed license key: ${licenseKey}`);
        }
        else {
            console.log(`User ${req.user.username} failed to redeem license key: ${licenseKey} - ${result.message}`);
        }
        res.json(result);
    }
    catch (error) {
        console.error('Error redeeming license key:', error);
        res.status(500).json({
            success: false,
            error: 'An error occurred while redeeming the license key'
        });
    }
});
// Get user's premium subscription info
app.get("/api/premium-status", requireAuth, (req, res) => {
    try {
        const subscription = getUserPremiumSubscription(req.user.id);
        const hasPremium = premiumFeatures.hasPremiumAccess(req.user.id, req.user.role);
        res.json({
            success: true,
            hasPremium,
            subscription,
            role: req.user.role
        });
    }
    catch (error) {
        console.error('Error getting premium status:', error);
        res.status(500).json({
            success: false,
            error: 'Failed to get premium status'
        });
    }
});
// Check eBay API rate limits endpoint
app.post("/admin/check-rate-limits", requireAdmin, async (req, res) => {
    try {
        // Get a valid token
        const token = await ensureToken();
        if (!token) {
            return res.status(401).json({
                success: false,
                error: "No valid eBay API token available"
            });
        }
        // Try to get rate limit info from a simple API call that we know works
        // We'll use the browse API and check response headers for rate limit info
        const testResponse = await fetch(`https://api.ebay.com/buy/browse/v1/item_summary/search?q=test&limit=1`, {
            method: 'GET',
            headers: {
                'Authorization': `Bearer ${token}`,
                'X-EBAY-C-MARKETPLACE-ID': 'EBAY_GB',
                'Content-Type': 'application/json'
            }
        });
        // Check if we got rate limit headers
        const rateLimitRemaining = testResponse.headers.get('X-RateLimit-Remaining');
        const rateLimitReset = testResponse.headers.get('X-RateLimit-Reset');
        const rateLimitLimit = testResponse.headers.get('X-RateLimit-Limit');
        if (rateLimitRemaining !== null && rateLimitLimit !== null) {
            // We have rate limit headers, use them
            const remaining = parseInt(rateLimitRemaining);
            const limit = parseInt(rateLimitLimit);
            const used = limit - remaining;
            let resetTime = new Date().toISOString();
            if (rateLimitReset) {
                try {
                    resetTime = new Date(parseInt(rateLimitReset) * 1000).toISOString();
                }
                catch (e) {
                    // Use current time if parsing fails
                }
            }
            // Log this API call
            logApiCall('/item_summary/search', 'GET', testResponse.status, 0, req.user.id, undefined, undefined);
            return res.json({
                success: true,
                usage: {
                    calls: used,
                    quota: limit,
                    resetTime: resetTime,
                    source: 'response_headers'
                }
            });
        }
        // If no rate limit headers, fall back to showing recent API usage from our logs
        const now = new Date();
        const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
        // Get recent API calls from our database
        const recentCalls = await db.prepare(`
      SELECT COUNT(*) as count, 
             SUM(CASE WHEN status_code = 429 THEN 1 ELSE 0 END) as rate_limited
      FROM api_calls 
      WHERE created_at > ? AND user_id = ?
    `).all(oneHourAgo.toISOString(), req.user.id);
        const totalCalls = recentCalls[0]?.count || 0;
        const rateLimited = recentCalls[0]?.rate_limited || 0;
        // Estimate quota based on typical eBay API limits (usually 5000 calls per hour)
        const estimatedQuota = 5000;
        const estimatedUsed = Math.min(totalCalls, estimatedQuota);
        const estimatedRemaining = Math.max(0, estimatedQuota - estimatedUsed);
        // Log this API call
        logApiCall('/item_summary/search', 'GET', testResponse.status, 0, req.user.id, undefined, undefined);
        res.json({
            success: true,
            usage: {
                calls: estimatedUsed,
                quota: estimatedQuota,
                resetTime: new Date(now.getTime() + 60 * 60 * 1000).toISOString(), // 1 hour from now
                source: 'estimated_from_logs',
                note: 'Rate limit info estimated from recent API calls. eBay does not provide real-time rate limit data.',
                recent_calls: totalCalls,
                rate_limited_calls: rateLimited
            }
        });
    }
    catch (error) {
        console.error('Error checking rate limits:', error);
        res.status(500).json({
            success: false,
            error: `Failed to check rate limits: ${error.message}`
        });
    }
});
/* ============================================================================
   API Keys Management Routes
   ========================================================================== */
// Simple test route
app.get("/test-route", (req, res) => {
    res.json({ message: "Simple test route working!" });
});
// API Keys management page
app.get("/admin/api-keys", requireAdmin, async (req, res) => {
    try {
        // Get API token status
        let tokenStatus = "Unknown";
        let tokenExpiry = null;
        let lastTokenRefresh = null;
        try {
            const token = await ensureToken();
            if (token) {
                tokenStatus = "Valid";
                // Try to decode JWT to get expiry (if it's a JWT)
                try {
                    const parts = token.split('.');
                    if (parts.length === 3) {
                        const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
                        if (payload.exp) {
                            tokenExpiry = new Date(payload.exp * 1000);
                        }
                    }
                }
                catch (e) {
                    // Not a JWT or can't decode
                }
            }
            else {
                tokenStatus = "Invalid/Missing";
            }
        }
        catch (error) {
            console.error('Error getting token status:', error);
            tokenStatus = "Error: " + error.message;
        }
        // Get system stats
        const totalUsers = db.prepare("SELECT COUNT(*) as count FROM users").get();
        const totalKeywords = db.prepare("SELECT COUNT(*) as count FROM keywords").get();
        const totalLogs = db.prepare("SELECT COUNT(*) as count FROM logs").get();
        const activeSearches = 0; // Sniper monitor functionality removed
        // Get rate limit info (if we have any stored)
        const rateLimitInfo = {
            last429Error: null,
            total429Errors: 0,
            lastSuccessfulRequest: null
        };
        // Check for recent 429 errors
        const recent429s = db.prepare(`
      SELECT * FROM logs 
      WHERE error LIKE '%429%' OR error LIKE '%rate limit%'
      ORDER BY created_at DESC 
      LIMIT 5
    `).all();
        if (recent429s.length > 0) {
            rateLimitInfo.last429Error = recent429s[0].created_at;
            rateLimitInfo.total429Errors = recent429s.length;
        }
        // Get successful requests
        const lastSuccess = db.prepare(`
      SELECT created_at FROM logs 
      WHERE error IS NULL 
      ORDER BY created_at DESC 
      LIMIT 1
    `).get();
        if (lastSuccess) {
            rateLimitInfo.lastSuccessfulRequest = lastSuccess.created_at;
        }
        // Get API call statistics
        let apiCallStats = null;
        try {
            // Create prepared statements locally to avoid module load issues
            const getApiCallStatsLocal = db.prepare(`
        SELECT 
          COUNT(*) as total_calls,
          COUNT(CASE WHEN status_code >= 200 AND status_code < 300 THEN 1 END) as successful_calls,
          COUNT(CASE WHEN status_code >= 400 THEN 1 END) as error_calls,
          COUNT(CASE WHEN status_code = 429 THEN 1 END) as rate_limit_calls,
          AVG(response_time_ms) as avg_response_time,
          MAX(created_at) as last_call
        FROM api_calls
        WHERE created_at >= datetime('now', '-24 hours')
      `);
            apiCallStats = getApiCallStatsLocal.get();
        }
        catch (error) {
            console.error('Error getting API call stats:', error);
            apiCallStats = { total_calls: 0, successful_calls: 0, error_calls: 0, rate_limit_calls: 0, avg_response_time: 0, last_call: null };
        }
        res.render("admin_api_keys", {
            user: req.user,
            tokenStatus,
            tokenExpiry,
            lastTokenRefresh,
            systemStats: {
                totalUsers: totalUsers.count,
                totalKeywords: totalKeywords.count,
                totalLogs: totalLogs.count,
                activeSearches
            },
            rateLimitInfo,
            recent429s,
            apiCallStats
        });
    }
    catch (error) {
        console.error('Error in admin API keys page:', error);
        res.status(500).send('Internal server error');
    }
});
// Get all API keys
app.get("/admin/api-keys.json", requireAdmin, (req, res) => {
    try {
        const apiKeys = getAllApiKeys();
        res.json({ ok: true, apiKeys });
    }
    catch (error) {
        console.error('Error fetching API keys:', error);
        res.status(500).json({ ok: false, error: 'Failed to fetch API keys' });
    }
});
// Get specific API key
app.get("/admin/api-keys/:id.json", requireAdmin, (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const apiKey = getApiKeyById(id);
        if (!apiKey) {
            return res.status(404).json({ ok: false, error: 'API key not found' });
        }
        res.json({ ok: true, apiKey });
    }
    catch (error) {
        console.error('Error fetching API key:', error);
        res.status(500).json({ ok: false, error: 'Failed to fetch API key' });
    }
});
// Create new API key
app.post("/admin/api-keys", requireAdmin, (req, res) => {
    try {
        const { name, client_id, client_secret, environment, priority, daily_calls_limit, notes, is_active } = req.body;
        if (!name || !client_id || !client_secret) {
            return res.status(400).json({ ok: false, error: 'Name, client_id, and client_secret are required' });
        }
        const apiKey = createApiKey({
            name,
            client_id,
            client_secret,
            environment: environment || 'PROD',
            priority: priority || 0,
            daily_calls_limit: daily_calls_limit || 5000,
            notes: notes || null,
            is_active: is_active !== false
        });
        res.json({ ok: true, apiKey });
    }
    catch (error) {
        console.error('Error creating API key:', error);
        res.status(500).json({ ok: false, error: 'Failed to create API key' });
    }
});
// Update API key
app.put("/admin/api-keys/:id", requireAdmin, (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const { name, client_id, client_secret, environment, priority, daily_calls_limit, notes, is_active } = req.body;
        const updateData = {};
        if (name !== undefined)
            updateData.name = name;
        if (client_id !== undefined)
            updateData.client_id = client_id;
        if (client_secret !== undefined && client_secret !== '••••••••')
            updateData.client_secret = client_secret;
        if (environment !== undefined)
            updateData.environment = environment;
        if (priority !== undefined)
            updateData.priority = priority;
        if (daily_calls_limit !== undefined)
            updateData.daily_calls_limit = daily_calls_limit;
        if (notes !== undefined)
            updateData.notes = notes;
        if (is_active !== undefined)
            updateData.is_active = is_active;
        const apiKey = updateApiKey(id, updateData);
        if (!apiKey) {
            return res.status(404).json({ ok: false, error: 'API key not found' });
        }
        res.json({ ok: true, apiKey });
    }
    catch (error) {
        console.error('Error updating API key:', error);
        res.status(500).json({ ok: false, error: 'Failed to update API key' });
    }
});
// Delete API key
app.delete("/admin/api-keys/:id", requireAdmin, (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const success = deleteApiKey(id);
        if (!success) {
            return res.status(404).json({ ok: false, error: 'API key not found' });
        }
        res.json({ ok: true });
    }
    catch (error) {
        console.error('Error deleting API key:', error);
        res.status(500).json({ ok: false, error: 'Failed to delete API key' });
    }
});
// Test API key
app.post("/admin/api-keys/:id/test", requireAdmin, async (req, res) => {
    try {
        const id = parseInt(req.params.id);
        // Validate ID
        if (!id || isNaN(id)) {
            return res.status(400).json({ success: false, error: 'Invalid API key ID' });
        }
        console.log(`Testing API key with ID: ${id}`);
        // Check if API key exists first
        const apiKey = getApiKeyById(id);
        if (!apiKey) {
            console.log(`API key with ID ${id} not found`);
            return res.status(404).json({ success: false, error: 'API key not found' });
        }
        console.log(`Found API key: ${apiKey.name} (${apiKey.environment})`);
        const result = await testApiKey(id);
        if (result.success) {
            console.log(`API key test successful for ID: ${id}`);
            res.json({ success: true, message: 'API key test successful' });
        }
        else {
            console.log(`API key test failed for ID: ${id}, error: ${result.error}`);
            res.status(400).json({ success: false, error: result.error });
        }
    }
    catch (error) {
        console.error('Error testing API key:', error);
        res.status(500).json({ success: false, error: 'Failed to test API key' });
    }
});
// Get API key statistics
app.get("/admin/api-keys/stats.json", requireAdmin, (req, res) => {
    try {
        const stats = getApiKeyStats();
        res.json({ ok: true, stats });
    }
    catch (error) {
        console.error('Error fetching API key stats:', error);
        res.status(500).json({ ok: false, error: 'Failed to fetch API key stats' });
    }
});
// Get recent API call logs
app.get("/admin/api-keys/logs.json", requireAdmin, (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 50;
        const logs = getRecentApiCallLogs(limit);
        res.json({ ok: true, logs });
    }
    catch (error) {
        console.error('Error fetching API call logs:', error);
        res.status(500).json({ ok: false, error: 'Failed to fetch API call logs' });
    }
});
/* ============================================================================
   Notifications Management (admin only)
   ========================================================================== */
// Notifications management page
app.get("/admin/notifications", requireAdmin, (req, res) => {
    res.render("admin_notifications", { user: req.user });
});
// Get all notifications (JSON API)
app.get("/admin/notifications.json", requireAdmin, (req, res) => {
    try {
        const notifications = db.prepare(`
      SELECT id, title, content, type, pages, priority, is_active, is_dismissible, 
             start_date, end_date, created_at, updated_at
      FROM notifications 
      ORDER BY priority DESC, created_at DESC
    `).all();
        res.json({ success: true, notifications });
    }
    catch (error) {
        console.error('Error fetching notifications:', error);
        res.status(500).json({ success: false, error: 'Failed to fetch notifications' });
    }
});
// Create new notification
app.post("/admin/notifications", requireAdmin, (req, res) => {
    try {
        const { title, content, type, pages, priority, is_dismissible, start_date, end_date } = req.body;
        if (!title || !content || !type || !pages || !Array.isArray(pages)) {
            return res.status(400).json({ success: false, error: 'Missing required fields' });
        }
        const pagesJson = JSON.stringify(pages);
        const result = db.prepare(`
      INSERT INTO notifications (title, content, type, pages, priority, is_dismissible, start_date, end_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(title, content, type, pagesJson, priority || 'normal', is_dismissible === 'true' ? 1 : 0, start_date || null, end_date || null);
        res.json({ success: true, id: Number(result.lastInsertRowid) });
    }
    catch (error) {
        console.error('Error creating notification:', error);
        res.status(500).json({ success: false, error: 'Failed to create notification' });
    }
});
// Toggle notification status
app.post("/admin/notifications/:id/toggle", requireAdmin, (req, res) => {
    try {
        const id = parseInt(req.params.id);
        const { is_active } = req.body;
        if (isNaN(id)) {
            return res.status(400).json({ success: false, error: 'Invalid notification ID' });
        }
        const result = db.prepare(`
      UPDATE notifications 
      SET is_active = ?, updated_at = CURRENT_TIMESTAMP 
      WHERE id = ?
    `).run(is_active ? 1 : 0, id);
        if (result.changes === 0) {
            return res.status(404).json({ success: false, error: 'Notification not found' });
        }
        res.json({ success: true });
    }
    catch (error) {
        console.error('Error toggling notification:', error);
        res.status(500).json({ success: false, error: 'Failed to update notification' });
    }
});
// Delete notification
app.delete("/admin/notifications/:id", requireAdmin, (req, res) => {
    try {
        const id = parseInt(req.params.id);
        if (isNaN(id)) {
            return res.status(400).json({ success: false, error: 'Invalid notification ID' });
        }
        const result = db.prepare('DELETE FROM notifications WHERE id = ?').run(id);
        if (result.changes === 0) {
            return res.status(404).json({ success: false, error: 'Notification not found' });
        }
        res.json({ success: true });
    }
    catch (error) {
        console.error('Error deleting notification:', error);
        res.status(500).json({ success: false, error: 'Failed to delete notification' });
    }
});
// Get active notifications for display (public endpoint)
app.get("/notifications.json", (req, res) => {
    try {
        const now = new Date().toISOString();
        const notifications = db.prepare(`
      SELECT id, title, content, type, pages, priority, is_dismissible
      FROM notifications 
      WHERE is_active = 1 
        AND (start_date IS NULL OR start_date <= ?)
        AND (end_date IS NULL OR end_date >= ?)
      ORDER BY priority DESC, created_at DESC
    `).all(now, now);
        res.json({ success: true, notifications });
    }
    catch (error) {
        console.error('Error fetching active notifications:', error);
        res.status(500).json({ success: false, error: 'Failed to fetch notifications' });
    }
});
// Sniper monitoring endpoints
app.get("/admin/sniper-status.json", requireAdmin, async (req, res) => {
    try {
        const sniperService = (await import('./sniperService.js')).default;
        const activeSearches = sniperService.getActiveSearches();
        const stats = sniperService.getStats();
        // Get user details for active searches
        const searchesWithUsers = activeSearches.map(search => {
            const user = getUserById(search.userId);
            return {
                id: search.id,
                userId: search.userId,
                keywordIds: search.keywordIds,
                cronSchedule: search.cronSchedule,
                isActive: search.isActive,
                totalRuns: search.totalRuns,
                totalAlerts: search.totalAlerts,
                username: user?.username || 'Unknown',
                userRole: user?.role || 'standard',
                keywordCount: search.keywordIds.length,
                lastRunAt: search.lastRunAt?.toISOString() || null,
            };
        });
        res.json({
            ok: true,
            activeSearches: searchesWithUsers,
            stats
        });
    }
    catch (error) {
        console.error('Error fetching sniper status:', error);
        res.status(500).json({ ok: false, error: 'Failed to fetch sniper status' });
    }
});
app.post("/admin/sniper/stop-all", requireAdmin, async (req, res) => {
    try {
        const sniperService = (await import('./sniperService.js')).default;
        await sniperService.stopAllSniperSearches();
        console.log(`Admin ${req.user.username} stopped all sniper searches`);
        res.json({
            ok: true,
            message: "All sniper searches stopped successfully"
        });
    }
    catch (error) {
        console.error('Error stopping all sniper searches:', error);
        res.status(500).json({ ok: false, error: 'Failed to stop sniper searches' });
    }
});
app.post("/admin/sniper/stop-user/:userId", requireAdmin, async (req, res) => {
    try {
        const userId = parseInt(req.params.userId);
        if (!userId || isNaN(userId)) {
            return res.status(400).json({ ok: false, error: 'Invalid user ID' });
        }
        const sniperService = (await import('./sniperService.js')).default;
        const result = await sniperService.stopSniperSearch(userId);
        if (result.success) {
            console.log(`Admin ${req.user.username} stopped sniper search for user ${userId}`);
            res.json({ ok: true, message: "Sniper search stopped successfully" });
        }
        else {
            res.json({ ok: false, error: result.error });
        }
    }
    catch (error) {
        console.error('Error stopping user sniper search:', error);
        res.status(500).json({ ok: false, error: 'Failed to stop sniper search' });
    }
});
// Debug endpoint to test sniper search manually
app.post("/admin/sniper/test-search", requireAdmin, async (req, res) => {
    try {
        const { keyword, windowMinutes } = req.body;
        if (!keyword) {
            return res.status(400).json({ ok: false, error: 'Keyword is required' });
        }
        const { searchNewlyListedWithRotation } = await import('./ebayClientWithRotation.js');
        // Calculate search window
        const now = new Date();
        const minutes = windowMinutes || 5;
        const fromTime = new Date(now.getTime() - minutes * 60 * 1000);
        console.log(`🧪 DEBUG: Testing search for "${keyword}" with ${minutes}min window`);
        console.log(`🧪 DEBUG: From ${fromTime.toISOString()} to ${now.toISOString()}`);
        // Test search with time window
        const searchResults = await searchNewlyListedWithRotation(keyword, {
            limit: 10,
            startFromISO: fromTime.toISOString(),
            startToISO: now.toISOString(),
            environment: process.env.EBAY_ENV || 'PROD',
            user_id: req.user.id,
            keyword_term: keyword
        });
        console.log(`🧪 DEBUG: Found ${searchResults?.itemSummaries?.length || 0} items`);
        // Also test without time window for comparison
        const searchResultsNoWindow = await searchNewlyListedWithRotation(keyword, {
            limit: 10,
            environment: process.env.EBAY_ENV || 'PROD',
            user_id: req.user.id,
            keyword_term: keyword
        });
        console.log(`🧪 DEBUG: Without window: Found ${searchResultsNoWindow?.itemSummaries?.length || 0} items`);
        res.json({
            ok: true,
            keyword,
            windowMinutes: minutes,
            searchWindow: {
                from: fromTime.toISOString(),
                to: now.toISOString()
            },
            resultsWithWindow: {
                count: searchResults?.itemSummaries?.length || 0,
                items: searchResults?.itemSummaries?.slice(0, 3)?.map((item) => ({
                    id: item.itemId,
                    title: item.title,
                    price: item.price,
                    itemCreationDate: item.itemCreationDate,
                    itemOriginDate: item.itemOriginDate
                })) || []
            },
            resultsWithoutWindow: {
                count: searchResultsNoWindow?.itemSummaries?.length || 0,
                items: searchResultsNoWindow?.itemSummaries?.slice(0, 3)?.map((item) => ({
                    id: item.itemId,
                    title: item.title,
                    price: item.price,
                    itemCreationDate: item.itemCreationDate,
                    itemOriginDate: item.itemOriginDate
                })) || []
            }
        });
    }
    catch (error) {
        console.error('🧪 DEBUG: Test search error:', error);
        res.status(500).json({ ok: false, error: 'Test search failed', details: error instanceof Error ? error.message : String(error) });
    }
});
/* ============================================================================
   User Profile endpoints (protected)
   ========================================================================== */
// User profile page
app.get("/user-profile", requireAuth, (req, res) => {
    const user = getUserById(req.user.id);
    if (!user)
        return res.status(404).send("User not found");
    // Get premium username change info
    const usernameChangeInfo = premiumFeatures.canChangeUsername(user);
    res.render("user_profile", {
        user: req.user,
        usernameChangeInfo,
        success: req.query.success,
        error: req.query.error
    });
});
// Update username
app.post("/user-profile/update-username", requireAuth, (req, res) => {
    try {
        const { username } = req.body;
        const userId = req.user.id;
        if (!username || username.trim().length < 3) {
            return res.status(400).json({ success: false, error: "Username must be at least 3 characters long" });
        }
        const trimmedUsername = username.trim();
        // Check if username is already taken
        const existingUser = db.prepare("SELECT id FROM users WHERE username = ? AND id != ?").get(trimmedUsername, userId);
        if (existingUser) {
            return res.status(400).json({ success: false, error: "Username is already taken" });
        }
        // Check if user can change username (premium feature check)
        const user = getUserById(userId);
        if (!user)
            return res.status(404).json({ success: false, error: "User not found" });
        const usernameCheck = premiumFeatures.canChangeUsername(user);
        if (!usernameCheck.canChange) {
            return res.status(403).json({
                success: false,
                error: usernameCheck.reason,
                isPremiumFeature: user.role === 'standard'
            });
        }
        // Update username
        const now = new Date();
        const stmt = db.prepare(`
      UPDATE users 
      SET username = ?, last_username_change = ?, username_change_count = username_change_count + 1 
      WHERE id = ?
    `);
        stmt.run(trimmedUsername, now.toISOString(), userId);
        // Update session
        req.user.username = trimmedUsername;
        res.json({ success: true, message: "Username updated successfully", username: trimmedUsername });
    }
    catch (error) {
        console.error('Error updating username:', error);
        res.status(500).json({ success: false, error: "Failed to update username" });
    }
});
// Get user's own security keyword
app.get("/user/security-keyword", requireAuth, (req, res) => {
    try {
        const userId = req.user.id;
        const user = db.prepare("SELECT id, username, email, password_reset_keyword FROM users WHERE id = ?").get(userId);
        if (!user) {
            return res.status(404).json({ ok: false, error: "User not found" });
        }
        let keyword = null;
        let hasKeyword = false;
        if (user.password_reset_keyword) {
            try {
                keyword = decryptKeyword(user.password_reset_keyword);
                hasKeyword = true;
            }
            catch (error) {
                console.error('Error decrypting security keyword:', error);
                keyword = null;
                hasKeyword = false;
            }
        }
        res.json({
            ok: true,
            hasKeyword,
            keyword
        });
    }
    catch (error) {
        console.error('Error getting security keyword:', error);
        res.status(500).json({ ok: false, error: "Failed to get security keyword" });
    }
});
// Update security keyword
app.post("/user/profile/security-keyword", requireAuth, async (req, res) => {
    try {
        const { currentPassword, newResetKeyword, confirmResetKeyword } = req.body;
        const userId = req.user.id;
        if (!currentPassword || !newResetKeyword || !confirmResetKeyword) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("All fields are required"));
        }
        if (newResetKeyword.length < 3) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("Security keyword must be at least 3 characters"));
        }
        if (newResetKeyword !== confirmResetKeyword) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("Security keywords do not match"));
        }
        // Verify current password
        const user = getUserById(userId);
        if (!user || !user.password_hash) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("User not found"));
        }
        const passwordMatch = await bcrypt.compare(currentPassword, user.password_hash);
        if (!passwordMatch) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("Current password is incorrect"));
        }
        // Encrypt the new security keyword
        const encryptedKeyword = encryptKeyword(newResetKeyword);
        // Update security keyword
        db.prepare("UPDATE users SET password_reset_keyword = ? WHERE id = ?")
            .run(encryptedKeyword, userId);
        console.log(`✅ Security keyword updated for user: ${user.username}`);
        res.redirect("/user-profile?success=" + encodeURIComponent("Security keyword updated successfully"));
    }
    catch (error) {
        console.error('Error updating security keyword:', error);
        res.redirect("/user-profile?error=" + encodeURIComponent("Failed to update security keyword"));
    }
});
// Update email
app.post("/user-profile/update-email", requireAuth, (req, res) => {
    try {
        const { email } = req.body;
        const userId = req.user.id;
        if (!email || !email.includes('@')) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("Please enter a valid email address"));
        }
        const trimmedEmail = email.trim().toLowerCase();
        // Check if email is already taken
        const existingUser = db.prepare("SELECT id FROM users WHERE email = ? AND id != ?").get(trimmedEmail, userId);
        if (existingUser) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("Email address is already in use"));
        }
        // Update email
        const stmt = db.prepare("UPDATE users SET email = ? WHERE id = ?");
        stmt.run(trimmedEmail, userId);
        // Update session
        req.user.email = trimmedEmail;
        res.redirect("/user-profile?success=" + encodeURIComponent("Email address updated successfully"));
    }
    catch (error) {
        console.error('Error updating email:', error);
        res.redirect("/user-profile?error=" + encodeURIComponent("Failed to update email address"));
    }
});
// Update password
app.post("/user-profile/update-password", requireAuth, async (req, res) => {
    try {
        const { currentPassword, newPassword, confirmPassword } = req.body;
        const userId = req.user.id;
        if (!currentPassword || !newPassword || !confirmPassword) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("All password fields are required"));
        }
        if (newPassword !== confirmPassword) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("New passwords do not match"));
        }
        if (newPassword.length < 8) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("New password must be at least 8 characters long"));
        }
        // Verify current password
        const user = getUserById(userId);
        if (!user)
            return res.status(404).send("User not found");
        const isValidPassword = await bcrypt.compare(currentPassword, user.password_hash || '');
        if (!isValidPassword) {
            return res.redirect("/user-profile?error=" + encodeURIComponent("Current password is incorrect"));
        }
        // Hash new password
        const saltRounds = 10;
        const newPasswordHash = await bcrypt.hash(newPassword, saltRounds);
        // Update password
        const stmt = db.prepare("UPDATE users SET password_hash = ? WHERE id = ?");
        stmt.run(newPasswordHash, userId);
        res.redirect("/user-profile?success=" + encodeURIComponent("Password updated successfully"));
    }
    catch (error) {
        console.error('Error updating password:', error);
        res.redirect("/user-profile?error=" + encodeURIComponent("Failed to update password"));
    }
});
/* ============================================================================
   Admin User Management endpoints (admin only)
   ========================================================================== */
// PATCH endpoint for updating user fields (admin)
app.patch("/admin/users/:id", requireAdmin, (req, res) => {
    try {
        const userId = parseInt(req.params.id);
        const { username, email, role, is_active, cron_schedule } = req.body;
        if (!userId || !Number.isFinite(userId)) {
            return res.status(400).json({ ok: false, error: "Invalid user ID" });
        }
        // Check if user exists
        const user = db.prepare("SELECT id, username, email, role FROM users WHERE id = ?").get(userId);
        if (!user) {
            return res.status(404).json({ ok: false, error: "User not found" });
        }
        // Update username if provided
        if (username !== undefined) {
            if (!username || username.trim().length < 3) {
                return res.status(400).json({ ok: false, error: "Username must be at least 3 characters long" });
            }
            const trimmedUsername = username.trim().toLowerCase();
            // Check if username is already taken by another user
            const existingUser = db.prepare("SELECT id FROM users WHERE username = ? AND id != ?").get(trimmedUsername, userId);
            if (existingUser) {
                return res.status(400).json({ ok: false, error: "Username is already taken" });
            }
            db.prepare("UPDATE users SET username = ? WHERE id = ?").run(trimmedUsername, userId);
        }
        // Update email if provided
        if (email !== undefined) {
            if (!email || !email.includes('@')) {
                return res.status(400).json({ ok: false, error: "Please enter a valid email address" });
            }
            const trimmedEmail = email.trim().toLowerCase();
            // Check if email is already taken by another user
            const existingUser = db.prepare("SELECT id FROM users WHERE email = ? AND id != ?").get(trimmedEmail, userId);
            if (existingUser) {
                return res.status(400).json({ ok: false, error: "Email address is already in use" });
            }
            db.prepare("UPDATE users SET email = ? WHERE id = ?").run(trimmedEmail, userId);
        }
        // Update role if provided
        if (role !== undefined) {
            const normalizedRole = normRole(String(role));
            db.prepare("UPDATE users SET role = ? WHERE id = ?").run(normalizedRole, userId);
        }
        // Update active status if provided
        if (is_active !== undefined) {
            const activeStatus = is_active ? 1 : 0;
            db.prepare("UPDATE users SET is_active = ? WHERE id = ?").run(activeStatus, userId);
        }
        // Update cron schedule if provided
        if (cron_schedule !== undefined) {
            const cronSchedule = String(cron_schedule || "").trim();
            if (cronSchedule) {
                db.prepare("UPDATE users SET cron_schedule = ? WHERE id = ?").run(cronSchedule, userId);
            }
        }
        console.log(`Admin ${req.user.username} updated user ${userId}:`, { username, email, role, is_active, cron_schedule });
        res.json({ ok: true, message: "User updated successfully" });
    }
    catch (error) {
        console.error('Error updating user:', error);
        res.status(500).json({ ok: false, error: "Failed to update user" });
    }
});
// Update user username (admin)
app.post("/admin/users/:id/update-username", requireAdmin, (req, res) => {
    try {
        const userId = parseInt(req.params.id);
        const { username } = req.body;
        if (!username || username.trim().length < 3) {
            return res.status(400).json({ success: false, error: "Username must be at least 3 characters long" });
        }
        const trimmedUsername = username.trim();
        // Check if username is already taken
        const existingUser = db.prepare("SELECT id FROM users WHERE username = ? AND id != ?").get(trimmedUsername, userId);
        if (existingUser) {
            return res.status(400).json({ success: false, error: "Username is already taken" });
        }
        // Update username
        const stmt = db.prepare("UPDATE users SET username = ? WHERE id = ?");
        stmt.run(trimmedUsername, userId);
        res.json({ success: true, message: "Username updated successfully" });
    }
    catch (error) {
        console.error('Error updating username:', error);
        res.status(500).json({ success: false, error: "Failed to update username" });
    }
});
// Update user email (admin)
app.post("/admin/users/:id/update-email", requireAdmin, (req, res) => {
    try {
        const userId = parseInt(req.params.id);
        const { email } = req.body;
        if (!email || !email.includes('@')) {
            return res.status(400).json({ success: false, error: "Please enter a valid email address" });
        }
        const trimmedEmail = email.trim().toLowerCase();
        // Check if email is already taken
        const existingUser = db.prepare("SELECT id FROM users WHERE email = ? AND id != ?").get(trimmedEmail, userId);
        if (existingUser) {
            return res.status(400).json({ success: false, error: "Email address is already in use" });
        }
        // Update email
        const stmt = db.prepare("UPDATE users SET email = ? WHERE id = ?");
        stmt.run(trimmedEmail, userId);
        res.json({ success: true, message: "Email address updated successfully" });
    }
    catch (error) {
        console.error('Error updating email:', error);
        res.status(500).json({ success: false, error: "Failed to update email address" });
    }
});
// Reset user password (admin)
app.post("/admin/users/:id/reset-password", requireAdmin, async (req, res) => {
    try {
        console.log('🔄 ADMIN Password reset request received:', {
            userId: req.params.id,
            newPassword: req.body.newPassword,
            userAgent: req.headers['user-agent'],
            timestamp: new Date().toISOString()
        });
        const userId = parseInt(req.params.id);
        const { newPassword } = req.body;
        console.log('📝 Password reset data:', {
            userId,
            passwordLength: newPassword?.length,
            hasPassword: !!newPassword
        });
        if (!newPassword || newPassword.length < 8) {
            console.log('❌ Password validation failed:', {
                hasPassword: !!newPassword,
                length: newPassword?.length
            });
            return res.status(400).json({ success: false, error: "Password must be at least 8 characters long" });
        }
        // Check if user exists
        const user = getUserById(userId);
        if (!user) {
            console.log('❌ User not found:', userId);
            return res.status(404).json({ success: false, error: "User not found" });
        }
        console.log('👤 User found:', {
            id: user.id,
            username: user.username,
            email: user.email
        });
        // Hash the new password
        const saltRounds = 10;
        const passwordHash = await bcrypt.hash(newPassword, saltRounds);
        console.log('🔐 Password hashed successfully');
        // Update password
        const stmt = db.prepare("UPDATE users SET password_hash = ? WHERE id = ?");
        const result = stmt.run(passwordHash, userId);
        console.log('✅ Password updated in database:', {
            changes: result.changes,
            userId
        });
        // Verify the password was stored correctly
        const updatedUser = getUserById(userId);
        if (updatedUser && updatedUser.password_hash) {
            const isValid = await bcrypt.compare(newPassword, updatedUser.password_hash);
            console.log('🔍 Password verification:', {
                stored: !!updatedUser.password_hash,
                verification: isValid,
                hashLength: updatedUser.password_hash.length
            });
            if (!isValid) {
                console.error('❌ Password verification failed - hash mismatch!');
                return res.status(500).json({ success: false, error: "Password verification failed" });
            }
        }
        res.json({ success: true, message: "Password reset successfully" });
    }
    catch (error) {
        console.error('❌ Error resetting password:', {
            error: error instanceof Error ? error.message : String(error),
            stack: error instanceof Error ? error.stack : undefined,
            userId: req.params.id,
            timestamp: new Date().toISOString()
        });
        res.status(500).json({ success: false, error: "Failed to reset password" });
    }
});
// Debug route to check user password hash (admin only)
app.get("/admin/debug/user/:id", requireAdmin, (req, res) => {
    try {
        const userId = parseInt(req.params.id);
        const user = getUserById(userId);
        if (!user) {
            return res.status(404).json({ error: "User not found" });
        }
        res.json({
            id: user.id,
            username: user.username,
            email: user.email,
            hasPasswordHash: !!user.password_hash,
            passwordHashLength: user.password_hash?.length || 0,
            passwordHashPreview: user.password_hash ? user.password_hash.substring(0, 20) + '...' : null,
            isActive: user.is_active
        });
    }
    catch (error) {
        res.status(500).json({ error: "Failed to get user info" });
    }
});
// Get user's security keyword (admin only)
app.get("/admin/users/:id/security-keyword", requireAdmin, (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isFinite(id))
        return res.status(400).json({ ok: false, error: "Invalid id" });
    const user = db.prepare("SELECT id, username, email, password_reset_keyword FROM users WHERE id = ?").get(id);
    if (!user)
        return res.status(404).json({ ok: false, error: "User not found" });
    let keyword = null;
    let hasKeyword = false;
    if (user.password_reset_keyword) {
        try {
            keyword = decryptKeyword(user.password_reset_keyword);
            hasKeyword = true;
        }
        catch (error) {
            console.error('Error decrypting security keyword:', error);
            keyword = null;
            hasKeyword = false;
        }
    }
    res.json({
        ok: true,
        hasKeyword,
        keyword,
        username: user.username,
        email: user.email
    });
});
// Delete user account (admin)
app.delete("/admin/users/:id", requireAdmin, (req, res) => {
    try {
        const userId = parseInt(req.params.id);
        const adminId = req.user.id;
        // Prevent admin from deleting themselves
        if (userId === adminId) {
            return res.status(400).json({ success: false, error: "You cannot delete your own account" });
        }
        // Check if user exists
        const user = db.prepare("SELECT id, username, role FROM users WHERE id = ?").get(userId);
        if (!user) {
            return res.status(404).json({ success: false, error: "User not found" });
        }
        // Prevent deletion of other admin accounts (optional safety measure)
        if (user.role === 'admin') {
            return res.status(400).json({ success: false, error: "Cannot delete admin accounts" });
        }
        // Start transaction to ensure all related data is deleted
        const deleteUser = db.transaction(() => {
            // Delete user's keywords
            db.prepare("DELETE FROM keywords WHERE user_id = ?").run(userId);
            // Delete user's telegram configs
            db.prepare("DELETE FROM user_telegram_config WHERE user_id = ?").run(userId);
            // Delete user's logs (table is called 'logs', not 'user_logs')
            db.prepare("DELETE FROM logs WHERE user_id = ?").run(userId);
            // Delete user's alerts log entries
            db.prepare("DELETE FROM alerts_log WHERE user_id = ?").run(userId);
            // Delete user's seen items
            db.prepare("DELETE FROM user_seen WHERE user_id = ?").run(userId);
            db.prepare("DELETE FROM user_seen_global WHERE user_id = ?").run(userId);
            // Delete user's API call logs
            db.prepare("DELETE FROM api_calls WHERE user_id = ?").run(userId);
            // Delete the user (this should cascade to any remaining references)
            db.prepare("DELETE FROM users WHERE id = ?").run(userId);
            return user.username;
        });
        const deletedUsername = deleteUser();
        console.log(`Admin ${req.user.username} deleted user account: ${deletedUsername} (ID: ${userId})`);
        res.json({
            success: true,
            message: `User account '${deletedUsername}' has been permanently deleted`,
            deletedUserId: userId
        });
    }
    catch (error) {
        console.error('Error deleting user:', error);
        console.error('Error details:', {
            message: error?.message,
            stack: error?.stack,
            userId: req.params.id,
            adminId: req.user?.id
        });
        res.status(500).json({
            success: false,
            error: "Failed to delete user account",
            details: error?.message || "Unknown error"
        });
    }
});

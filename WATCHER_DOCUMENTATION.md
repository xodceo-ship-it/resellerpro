# WATCHER - eBay Alert Sniper Documentation

## Table of Contents
1. [Overview](#overview)
2. [User Roles & Permissions](#user-roles--permissions)
3. [Core Features](#core-features)
4. [API Key Management & Rotation](#api-key-management--rotation)
5. [Keyword Management](#keyword-management)
6. [Notification System](#notification-system)
7. [Sniper Service & Automation](#sniper-service--automation)
8. [Premium Features](#premium-features)
9. [Database Schema](#database-schema)
10. [Technical Architecture](#technical-architecture)
11. [Deployment & Configuration](#deployment--configuration)

## Overview

WATCHER is a sophisticated eBay listing monitoring system that automatically scans for new listings matching user-defined keywords and sends real-time alerts via Telegram. The system features advanced filtering, API key rotation, premium subscriptions, and automated sniper searches.

## User Roles & Permissions

### 1. Standard Users
- **Access Level**: Basic functionality
- **Keyword Limits**: Standard limits
- **Cron Schedules**: Limited to slower intervals (5+ minutes)
- **Features**: Basic keyword monitoring, standard filters
- **API Calls**: Standard rate limits

### 2. Premium Users
- **Access Level**: Enhanced functionality
- **Keyword Limits**: Higher limits
- **Cron Schedules**: Access to faster intervals (1-3 minutes)
- **Features**: Advanced filters, AI suggestions, faster scanning
- **API Calls**: Higher rate limits
- **Upgrade Path**: Via license key redemption

### 3. Admin Users
- **Access Level**: Full system control
- **Keyword Limits**: Unlimited
- **Cron Schedules**: All intervals including admin-only options
- **Features**: All premium features + admin tools
- **Management**: User management, API key management, system monitoring
- **API Calls**: Highest priority

## Core Features

### 1. Keyword Monitoring
- **Real-time Scanning**: Continuous monitoring of eBay listings
- **Multiple Match Modes**: ALL, ANY, PHRASE, EXACT, REGEX
- **Price Filtering**: Min/max price ranges in GBP
- **Listing Format**: Auction vs Fixed Price filtering
- **Include/Exclude Terms**: JSON arrays for complex matching
- **Seller Filtering**: Include or exclude specific sellers

### 2. Advanced Filters (Premium Feature)
- **Category Filtering**: eBay category-based filtering
- **Condition Filtering**: Item condition restrictions
- **Location Filtering**: Geographic restrictions
- **Shipping Filtering**: Shipping method preferences
- **Seller Username**: Specific seller targeting

### 3. AI Keyword Suggestions
- **Smart Suggestions**: AI-powered keyword recommendations
- **Category-Based**: Suggestions tailored to specific categories
- **Related Terms**: Automatically generated related keywords
- **Trend Analysis**: Popular and trending keyword suggestions

## API Key Management & Rotation

### 1. API Key Structure
```sql
CREATE TABLE api_keys (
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
```

### 2. Rotation Algorithm
- **Priority-Based**: Higher priority keys used first
- **Usage Balancing**: Lower usage keys preferred
- **Error Handling**: Keys with recent 429 errors deprioritized
- **Daily Limits**: Automatic switching when daily limits reached
- **Fallback System**: Graceful degradation when keys fail

### 3. API Call Logging
```sql
CREATE TABLE api_call_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  api_key_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'GET',
  status_code INTEGER,
  response_time_ms INTEGER,
  user_id INTEGER,
  keyword_term TEXT,
  error_message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 4. Rate Limiting & Circuit Breaker
- **429 Error Handling**: Automatic retry with different keys
- **Circuit Breaker**: Temporary blocking when rate limited
- **Exponential Backoff**: Increasing delays between retries
- **Health Monitoring**: Continuous API key health assessment

## Keyword Management

### 1. Keyword Structure
```sql
CREATE TABLE keywords (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,                -- owner (nullable for legacy rows)
  term TEXT NOT NULL UNIQUE,
  min_price REAL,                 -- GBP minimum
  max_price REAL,                 -- GBP maximum
  listing_format TEXT,            -- 'AUCTION' | 'FIXED_PRICE' | null
  include_terms TEXT,             -- JSON array of strings
  exclude_terms TEXT,             -- JSON array of strings
  match_mode TEXT,                -- 'ALL' | 'ANY' | 'PHRASE' | 'EXACT' | 'REGEX'
  exclude_sellers TEXT,           -- JSON array of seller usernames
  category_id TEXT,               -- eBay category ID
  category_name TEXT,             -- Human-readable category name
  seller_username TEXT,           -- Specific seller username
  seller_include INTEGER DEFAULT 1, -- 1 = include, 0 = exclude
  condition_filter TEXT,          -- Item condition
  location_filter TEXT,           -- Geographic location
  shipping_filter TEXT,           -- Shipping method
  created_at TEXT DEFAULT (datetime('now'))
);
```

### 2. Match Modes
- **ALL**: All terms must be present
- **ANY**: Any term can be present
- **PHRASE**: Exact phrase matching
- **EXACT**: Exact string matching
- **REGEX**: Regular expression matching

### 3. Advanced Filtering Logic
```typescript
private matchesFilters(item: any, keyword: Keyword): boolean {
  // Price filters
  if (keyword.min_price !== null || keyword.max_price !== null) {
    const itemPrice = parseFloat(item.price?.value || '0');
    if (keyword.min_price !== null && itemPrice < keyword.min_price) return false;
    if (keyword.max_price !== null && itemPrice > keyword.max_price) return false;
  }

  // Listing format filter
  if (keyword.listing_format) {
    const itemFormat = item.buyingOptions?.[0]?.type;
    if (keyword.listing_format === 'AUCTION' && itemFormat !== 'AUCTION') return false;
    if (keyword.listing_format === 'FIXED_PRICE' && itemFormat !== 'FIXED_PRICE') return false;
  }

  // Include terms filter
  if (keyword.include_terms) {
    const includeTerms = JSON.parse(keyword.include_terms) as string[];
    const itemText = `${item.title} ${item.shortDescription || ''}`.toLowerCase();
    // Apply match mode logic
  }

  // Additional filters...
}
```

## Notification System

### 1. Telegram Integration
- **Personal Bots**: Each user can configure their own Telegram bot
- **HTML Formatting**: Rich message formatting with HTML
- **Retry Logic**: Multiple attempts with different approaches
- **Token Validation**: Automatic bot token validation
- **Error Handling**: Comprehensive error reporting

### 2. Message Format
```html
<b>New eBay listing</b>
<b>Keyword:</b> {keyword}
<b>Title:</b> {title}
<b>Description:</b> {description}
<b>Live (UK):</b> {start_time}
<b>Listing type:</b> {format}
<b>Price:</b> {price}
{url}
```

### 3. Configuration Storage
```sql
CREATE TABLE user_telegram_config (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  bot_token TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

## Sniper Service & Automation

### 1. Cron Schedule Options

#### Standard Users
- Every 5 minutes: `*/5 * * * *`
- Every 10 minutes: `*/10 * * * *`
- Every 15 minutes: `*/15 * * * *`
- Every 30 minutes: `*/30 * * * *`
- Every hour: `0 * * * *`

#### Premium Users
- Every minute: `*/1 * * * *` (Premium only)
- Every 2 minutes: `*/2 * * * *` (Premium only)
- Every 3 minutes: `*/3 * * * *` (Premium only)
- All standard options

#### Admin Users
- Every 30 seconds: `*/30 * * * * *` (Admin only)
- All premium and standard options

### 2. Sniper Search Management
```sql
CREATE TABLE sniper_searches (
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
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 3. Execution Flow
1. **Cron Trigger**: Scheduled execution based on user's cron schedule
2. **Keyword Retrieval**: Fetch user's active keywords
3. **API Call**: Search eBay with rotation and retry logic
4. **Filtering**: Apply all keyword filters and advanced filters
5. **Deduplication**: Check against seen items database
6. **Alert Generation**: Create and send Telegram notifications
7. **Logging**: Record execution statistics and errors

### 4. Error Handling & Recovery
- **Graceful Degradation**: Continue with available keywords if some fail
- **Retry Logic**: Multiple attempts with different API keys
- **Circuit Breaker**: Temporary suspension during rate limiting
- **Logging**: Comprehensive error tracking and reporting

## Premium Features

### 1. License Key System
```sql
CREATE TABLE license_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key_code TEXT UNIQUE NOT NULL,
  duration_days INTEGER NOT NULL,
  is_used INTEGER DEFAULT 0,
  used_by_user_id INTEGER,
  used_at DATETIME,
  expires_at DATETIME,
  created_by_admin_id INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  notes TEXT
);
```

### 2. Premium Subscriptions
```sql
CREATE TABLE user_premium_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  license_key_id INTEGER,
  started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL,
  is_active INTEGER DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 3. Premium Feature Access
- **Advanced Filters**: Category, seller, condition, location filtering
- **AI Suggestions**: Smart keyword recommendations
- **Faster Scanning**: 1-3 minute intervals
- **Higher Limits**: Increased keyword and API call limits
- **Priority Support**: Higher priority in API key rotation

### 4. License Key Management
- **Generation**: Admin can generate keys with custom durations
- **Bulk Generation**: Create multiple keys at once
- **Export**: Export keys in CSV, JSON, or TXT formats
- **Validation**: Comprehensive key validation and statistics
- **Cleanup**: Automatic cleanup of expired keys

## Database Schema

### 1. Core Tables
- **users**: User accounts and roles
- **keywords**: Search keywords and filters
- **alerts_log**: Alert history and notifications
- **seen_items**: Deduplication tracking
- **logs**: System and error logs

### 2. API Management
- **api_keys**: eBay API key management
- **api_call_logs**: API usage tracking
- **api_calls**: General API call statistics

### 3. Automation
- **sniper_searches**: Automated search configurations
- **user_telegram_config**: Notification settings

### 4. Premium System
- **license_keys**: Premium license management
- **user_premium_subscriptions**: Active premium subscriptions

## Technical Architecture

### 1. Backend (Node.js/TypeScript)
- **Express.js**: Web framework and API
- **SQLite**: Database with prepared statements
- **Cron**: Scheduled task management
- **Axios**: HTTP client for API calls

### 2. Frontend (EJS Templates)
- **Server-side Rendering**: EJS templating engine
- **Responsive Design**: Mobile-friendly interface
- **Real-time Updates**: WebSocket-like progress updates
- **Modal System**: Interactive user interface

### 3. Key Modules
- **ebayClientWithRotation.ts**: API client with key rotation
- **sniperService.ts**: Automated search execution
- **notifier.ts**: Telegram notification system
- **premiumFeatures.ts**: Premium feature management
- **apiKeyManager.ts**: API key rotation logic

### 4. Security Features
- **Session Management**: Secure user sessions
- **Role-based Access**: Granular permission system
- **Input Validation**: Comprehensive input sanitization
- **SQL Injection Prevention**: Prepared statements
- **Rate Limiting**: API call throttling

## Deployment & Configuration

### 1. Environment Variables
- **Database**: SQLite file path
- **Session Secret**: Session encryption key
- **Default Settings**: Min/max prices, listing formats
- **API Configuration**: Default API key settings

### 2. File Structure
```
src/
├── server.ts              # Main server file
├── db.ts                  # Database schema and setup
├── ebayClientWithRotation.ts  # API client with rotation
├── sniperService.ts       # Automated search service
├── notifier.ts           # Telegram notifications
├── premiumFeatures.ts    # Premium feature management
├── apiKeyManager.ts      # API key rotation
└── views/                # EJS templates
    ├── layout.ejs        # Main layout
    ├── keywords.ejs      # Keyword management
    ├── admin.ejs         # Admin dashboard
    └── ...
```

### 3. Build Process
- **TypeScript Compilation**: Source to JavaScript
- **Asset Management**: Static file serving
- **Database Migration**: Automatic schema updates
- **Production Optimization**: Minification and compression

### 4. Monitoring & Logging
- **Health Endpoints**: System status monitoring
- **Error Tracking**: Comprehensive error logging
- **Performance Metrics**: API call timing and success rates
- **User Activity**: Login and usage tracking

---

## Quick Start Guide

1. **Installation**: Clone repository and run `npm install`
2. **Configuration**: Set up environment variables
3. **Database**: SQLite database auto-creates on first run
4. **API Keys**: Add eBay API keys via admin panel
5. **Users**: Create admin account and manage users
6. **Keywords**: Add monitoring keywords
7. **Telegram**: Configure notification bots
8. **Automation**: Set up sniper searches

## Support & Maintenance

- **Logs**: Check `/logs` endpoint for system logs
- **Health**: Monitor `/health` endpoint for system status
- **Backups**: Regular database backups via admin panel
- **Updates**: Follow semantic versioning for updates
- **Documentation**: This file and inline code comments

---

*Last Updated: January 2025*
*Version: 1.0.0*




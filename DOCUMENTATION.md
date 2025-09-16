# WATCHER - eBay Alert Sniper Documentation

## Table of Contents
1. [Overview](#overview)
2. [User Roles & Permissions](#user-roles--permissions)
3. [Core Features](#core-features)
4. [API Rotation System](#api-rotation-system)
5. [Premium Features & License Management](#premium-features--license-management)
6. [Keyword Management](#keyword-management)
7. [Sniper Service](#sniper-service)
8. [Telegram Notifications](#telegram-notifications)
9. [Admin Features](#admin-features)
10. [Database Schema](#database-schema)
11. [Installation & Setup](#installation--setup)

## Overview

WATCHER is a sophisticated eBay alert sniper application that monitors eBay listings in real-time based on user-defined keywords and filters. The system automatically searches for newly listed items matching specific criteria and sends instant notifications via Telegram when matches are found.

### Key Capabilities
- **Real-time Monitoring**: Continuous scanning of eBay for new listings
- **Advanced Filtering**: Price ranges, categories, sellers, conditions, and more
- **API Rotation**: Intelligent API key management to avoid rate limits
- **Multi-user Support**: Role-based access with different feature tiers
- **Telegram Integration**: Instant notifications for found items
- **Premium Features**: Enhanced functionality for paid users

## User Roles & Permissions

### 1. Standard Users
**Default role for new registrations**

**Features:**
- Basic keyword monitoring
- Standard cron schedules (5+ minutes)
- 1 active sniper search
- Basic price filtering
- 2 username changes
- 100 log entries retention

**Limitations:**
- No advanced filters (category, seller, condition, location)
- No AI keyword suggestions
- No high-frequency scanning
- Limited active searches

### 2. Premium Users
**Upgraded role with enhanced features**

**Features:**
- All standard features
- Advanced filtering options
- AI keyword suggestions
- High-frequency scanning (1-3 minutes)
- 5 active sniper searches
- 5 username changes
- Unlimited log entries
- Faster scanning intervals

**Premium Benefits:**
- Category filtering
- Seller inclusion/exclusion
- Condition filtering (New, Used, etc.)
- Location filtering
- Shipping options filtering
- AI-powered keyword suggestions
- Enhanced match modes (ALL, ANY, PHRASE, EXACT, REGEX)

### 3. Admin Users
**Full system access and management**

**Features:**
- All premium features
- Ultra-high frequency scanning (30 seconds)
- 50 active sniper searches
- Unlimited username changes
- User management
- API key management
- License key generation
- System monitoring
- Database management

## Core Features

### 1. Keyword Management
**Central feature for defining search criteria**

**Basic Keywords:**
- Search term
- Minimum price (GBP)
- Maximum price (GBP)
- Listing format (Auction/Fixed Price)

**Advanced Keywords (Premium):**
- Category filtering
- Seller inclusion/exclusion
- Condition filtering
- Location filtering
- Shipping options
- Include/exclude terms
- Match modes (ALL, ANY, PHRASE, EXACT, REGEX)

### 2. Real-time Monitoring
**Automated scanning system**

**How it works:**
1. Users define keywords with filters
2. System runs on configurable cron schedules
3. Searches eBay API for newly listed items
4. Applies advanced filters to results
5. Sends notifications for matches
6. Tracks seen items to avoid duplicates

**Search Windows:**
- Calculated based on cron frequency
- Ensures no items are missed between scans
- Adaptive window sizing for different intervals

### 3. Duplicate Prevention
**Multi-level deduplication system**

**Levels:**
1. **Per-keyword deduplication**: Items seen for specific keywords
2. **Per-user global deduplication**: Items seen by specific users
3. **Global deduplication**: System-wide item tracking

## API Rotation System

### Overview
**Intelligent API key management to maximize throughput and avoid rate limits**

### Key Components

#### 1. API Key Management
**Database-driven key rotation**

**Key Properties:**
- `name`: Human-readable identifier
- `client_id` & `client_secret`: eBay API credentials
- `environment`: PROD or SANDBOX
- `is_active`: Enable/disable key
- `priority`: Higher numbers = higher priority
- `daily_calls_used`: Current day's usage
- `daily_calls_limit`: Maximum daily calls (default: 5000)
- `last_used_at`: Timestamp of last use
- `last_429_error_at`: Last rate limit error
- `total_calls`: Lifetime call count
- `total_errors`: Lifetime error count

#### 2. Smart Key Selection
**Intelligent key prioritization**

**Selection Criteria:**
1. Active status
2. Environment match (PROD/SANDBOX)
3. Priority (higher first)
4. Usage (lower first)
5. Recent 429 errors (avoid recently rate-limited keys)

#### 3. Rate Limit Handling
**Advanced retry and circuit breaker system**

**Features:**
- Exponential backoff for retries
- Circuit breaker for rate-limited keys
- Automatic key rotation on 429 errors
- Intelligent delay management
- Error tracking and logging

#### 4. Usage Tracking
**Comprehensive API call monitoring**

**Tracked Metrics:**
- Call count per key
- Response times
- Error rates
- Rate limit incidents
- Daily usage patterns
- User attribution

### API Rotation Workflow

1. **Key Selection**: System selects best available key
2. **Request Execution**: Makes API call with selected key
3. **Response Handling**: Processes success or error
4. **Usage Update**: Updates key statistics
5. **Error Management**: Handles rate limits and retries
6. **Key Rotation**: Switches to next key if needed

## Premium Features & License Management

### License Key System
**Flexible subscription management**

#### License Key Generation
**Admin-created access keys**

**Key Properties:**
- 16-character alphanumeric code (XXXX-XXXX-XXXX-XXXX)
- Configurable duration (days)
- Admin attribution
- Usage tracking
- Expiration dates

#### Redemption Process
**User-friendly activation**

1. User enters license key
2. System validates key (unused, not expired)
3. Creates/extends premium subscription
4. Updates user role to premium
5. Provides expiration information

#### Subscription Management
**Flexible subscription handling**

**Features:**
- Automatic expiration handling
- Subscription extension for existing users
- Role management
- Usage tracking
- Cleanup of expired subscriptions

### Premium Feature Access
**Role-based feature unlocking**

**Access Methods:**
1. **Direct Role**: User has 'premium' or 'admin' role
2. **Active Subscription**: Valid premium subscription
3. **Admin Override**: Admin users always have access

## Keyword Management

### Match Modes
**Flexible search term matching**

#### 1. ALL Mode
**All terms must be present**
- Example: "vintage camera" matches "vintage film camera"
- Most restrictive matching

#### 2. ANY Mode
**Any term can be present**
- Example: "vintage camera" matches "vintage" OR "camera"
- Most permissive matching

#### 3. PHRASE Mode
**Exact phrase matching**
- Example: "vintage camera" matches only "vintage camera"
- Exact string matching

#### 4. EXACT Mode
**Exact term matching**
- Example: "camera" matches only "camera"
- Single term exact match

#### 5. REGEX Mode
**Regular expression matching**
- Example: "camera.*vintage" matches "camera vintage" or "camera is vintage"
- Advanced pattern matching

### Advanced Filters (Premium)

#### Category Filtering
**eBay category-based filtering**
- Hierarchical category selection
- Category name display
- Category ID mapping

#### Seller Filtering
**Include or exclude specific sellers**
- Seller username targeting
- Include mode: Only from specific sellers
- Exclude mode: Exclude specific sellers

#### Condition Filtering
**Item condition-based filtering**
- New items only
- Used items only
- Specific condition grades

#### Location Filtering
**Geographic filtering**
- Country-based filtering
- Region-specific searches
- Local pickup options

#### Shipping Filtering
**Shipping method filtering**
- Free shipping only
- Express shipping
- Local delivery options

## Sniper Service

### Architecture
**Robust background processing system**

#### Core Components
1. **SniperService Class**: Main orchestration
2. **Cron Scheduling**: Time-based execution
3. **Keyword Processing**: Search term handling
4. **API Integration**: eBay API communication
5. **Filtering Engine**: Advanced filter application
6. **Notification System**: Alert delivery

#### Search Execution Flow

1. **Cron Trigger**: Scheduled execution based on user's cron schedule
2. **Keyword Retrieval**: Load user's active keywords
3. **API Key Selection**: Choose best available API key
4. **Search Execution**: Query eBay API for each keyword
5. **Filter Application**: Apply advanced filters to results
6. **Duplicate Check**: Verify items haven't been seen
7. **Notification Sending**: Send alerts for new matches
8. **Statistics Update**: Update search metrics

#### Search Window Calculation
**Intelligent time window management**

**Purpose**: Ensure no items are missed between scans
**Method**: Calculate window based on cron frequency
- Every minute: 2-minute window
- Every 5 minutes: 10-minute window
- Every 15 minutes: 30-minute window

### Cron Schedule Options

#### Standard Users
- Every 5 minutes: `*/5 * * * *`
- Every 10 minutes: `*/10 * * * *`
- Every 15 minutes: `*/15 * * * *`
- Every 30 minutes: `*/30 * * * *`
- Every hour: `0 * * * *`

#### Premium Users
- Every minute: `*/1 * * * *`
- Every 2 minutes: `*/2 * * * *`
- Every 3 minutes: `*/3 * * * *`
- Plus all standard options

#### Admin Users
- Every 30 seconds: `*/30 * * * * *`
- Plus all premium and standard options

### Search Limits

#### Active Search Limits
- **Standard**: 1 active search
- **Premium**: 5 active searches
- **Admin**: 50 active searches

#### API Call Limits
- **Per user**: Configurable limits
- **Per keyword**: Rate limiting
- **Global**: System-wide limits

## Telegram Notifications

### Configuration
**User-specific bot setup**

#### Required Setup
1. **Bot Token**: Telegram bot API token
2. **Chat ID**: Target chat/group ID
3. **Validation**: Token and chat ID verification

#### Bot Token Format
- Pattern: `1234567890:ABCdefGHIjklMNOpqrsTUVwxyz`
- Validation: Regex pattern matching
- Testing: Automatic token validation

### Notification System
**Reliable message delivery**

#### Message Format
**Rich HTML-formatted alerts**

```
🎯 NEW LISTING FOUND!

📦 Title: [Item Title]
💰 Price: £[Price] ([Currency])
🏷️ Format: [Auction/Fixed Price]
📅 Listed: [Date/Time]
🔗 Link: [eBay URL]

Keyword: [Search Term]
Filters: [Active Filters]
```

#### Delivery Features
- HTML formatting support
- Link previews enabled
- Retry mechanism (3 attempts)
- Error handling and logging
- Delivery confirmation

#### Error Handling
- Invalid bot token detection
- Network timeout handling
- Rate limit management
- Fallback delivery methods

## Admin Features

### User Management
**Comprehensive user administration**

#### User Operations
- **View Users**: List all users with filtering
- **Edit Users**: Modify user details and roles
- **Activate/Deactivate**: Enable/disable user accounts
- **Bulk Actions**: Mass user operations
- **Search & Filter**: Find users by various criteria

#### User Information
- Username and email
- Role and status
- Keyword count
- Creation date
- Last login
- Premium subscription status

### API Key Management
**Centralized API key administration**

#### Key Operations
- **Add Keys**: Create new API keys
- **Edit Keys**: Modify key properties
- **Test Keys**: Validate key functionality
- **Delete Keys**: Remove unused keys
- **Monitor Usage**: Track key performance

#### Key Monitoring
- Daily usage statistics
- Error rate tracking
- Rate limit incidents
- Performance metrics
- Usage patterns

### License Key Management
**Premium subscription control**

#### License Operations
- **Generate Keys**: Create new license keys
- **Set Duration**: Configure key validity periods
- **Track Usage**: Monitor key redemption
- **View Statistics**: Usage and expiration data

#### Subscription Management
- Active subscription tracking
- Expiration monitoring
- User upgrade management
- Revenue tracking

### System Monitoring
**Application health and performance**

#### Monitoring Features
- **API Health**: eBay API status monitoring
- **Rate Limits**: Current rate limit status
- **Error Tracking**: System error monitoring
- **Performance Metrics**: Response time tracking
- **Usage Statistics**: System-wide usage data

#### Dashboard Features
- Real-time statistics
- Error rate monitoring
- API call tracking
- User activity overview
- System health indicators

### Database Management
**Data administration and maintenance**

#### Backup System
- **Automatic Backups**: Scheduled database backups
- **Manual Backups**: On-demand backup creation
- **Restore Functionality**: Database restoration
- **Backup Management**: Storage and cleanup

#### Data Operations
- **Export Data**: CSV export functionality
- **Log Management**: Log cleanup and rotation
- **Statistics**: Database usage statistics
- **Maintenance**: Database optimization

## Database Schema

### Core Tables

#### Users Table
```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'standard',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_login DATETIME,
  last_username_change DATETIME DEFAULT NULL,
  username_change_count INTEGER DEFAULT 0
);
```

#### Keywords Table
```sql
CREATE TABLE keywords (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  term TEXT NOT NULL UNIQUE,
  min_price REAL,
  max_price REAL,
  listing_format TEXT,
  include_terms TEXT,
  exclude_terms TEXT,
  match_mode TEXT,
  exclude_sellers TEXT,
  category_id TEXT,
  category_name TEXT,
  seller_username TEXT,
  seller_include INTEGER DEFAULT 1,
  condition_filter TEXT,
  location_filter TEXT,
  shipping_filter TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);
```

#### API Keys Table
```sql
CREATE TABLE api_keys (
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
);
```

#### Sniper Searches Table
```sql
CREATE TABLE sniper_searches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  keyword_ids TEXT NOT NULL,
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
```

#### License Keys Table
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
  notes TEXT,
  FOREIGN KEY (used_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by_admin_id) REFERENCES users(id) ON DELETE SET NULL
);
```

### Supporting Tables

#### Alerts Log
- Stores all sent notifications
- Links to keywords and users
- Includes item details and timestamps

#### Seen Items
- Prevents duplicate notifications
- Multiple deduplication levels
- Per-keyword and per-user tracking

#### API Call Logs
- Tracks all API requests
- Performance monitoring
- Error tracking and debugging

#### Telegram Config
- User-specific bot configuration
- Token and chat ID storage
- Configuration validation

## Installation & Setup

### Prerequisites
- Node.js (v16 or higher)
- SQLite database
- eBay Developer Account
- Telegram Bot (for notifications)

### Environment Variables
```bash
# Database
DATABASE_URL=./data.db

# eBay API (if not using rotation)
EBAY_CLIENT_ID=your_client_id
EBAY_CLIENT_SECRET=your_client_secret
EBAY_ENVIRONMENT=PROD

# Session
SESSION_SECRET=your_session_secret

# Optional
LISTING_FORMAT=AUCTION
DEFAULT_MIN_PRICE=0
DEFAULT_MAX_PRICE=1000
```

### Installation Steps

1. **Clone Repository**
   ```bash
   git clone [repository-url]
   cd watcher-ebay-sniper
   ```

2. **Install Dependencies**
   ```bash
   npm install
   ```

3. **Configure Environment**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

4. **Initialize Database**
   ```bash
   npm run db:init
   ```

5. **Start Application**
   ```bash
   npm run dev
   ```

### Initial Setup

1. **Create Admin User**
   - Register first user
   - Manually set role to 'admin' in database

2. **Configure API Keys**
   - Add eBay API keys via admin panel
   - Test key functionality

3. **Set Up Telegram Bot**
   - Create bot with @BotFather
   - Get bot token and chat ID
   - Configure in user settings

### Production Deployment

1. **Build Application**
   ```bash
   npm run build
   ```

2. **Set Production Environment**
   ```bash
   NODE_ENV=production npm start
   ```

3. **Configure Reverse Proxy**
   - Use Nginx or Apache
   - SSL certificate setup
   - Domain configuration

4. **Set Up Monitoring**
   - Log monitoring
   - Error tracking
   - Performance monitoring

### Maintenance

#### Daily Tasks
- Monitor API key usage
- Check error logs
- Verify backup completion

#### Weekly Tasks
- Review user activity
- Clean up old logs
- Update API keys if needed

#### Monthly Tasks
- Analyze usage patterns
- Review premium subscriptions
- Database optimization

---

## Support & Troubleshooting

### Common Issues

#### API Rate Limits
- **Symptom**: 429 errors in logs
- **Solution**: Add more API keys or reduce scan frequency

#### Telegram Notifications Not Working
- **Symptom**: No notifications received
- **Solution**: Verify bot token and chat ID configuration

#### Database Errors
- **Symptom**: Application crashes or data issues
- **Solution**: Check database file permissions and integrity

### Performance Optimization

#### API Key Management
- Use multiple API keys for higher throughput
- Monitor usage and rotate keys as needed
- Set appropriate daily limits

#### Database Optimization
- Regular VACUUM operations
- Index optimization
- Log cleanup

#### Cron Schedule Optimization
- Balance frequency with API limits
- Use appropriate intervals for different use cases
- Monitor system performance

---

*This documentation covers the complete functionality of the WATCHER eBay Alert Sniper application. For additional support or feature requests, please contact the development team.*



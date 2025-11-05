# Railway Environment Variables Setup

## Generated Session Keys (Use these):

```
SESSION_KEY_1=1jfIg37zoos/FLXaWE9WqQmjSi4kY59JHNaoXo4Ap6I=
SESSION_KEY_2=8nqRRAHEbtKk+PnwGaoidq+bhVIjJaBKuTzBR4M0jCY=
```

## Required Variables to Set in Railway Dashboard:

### 1. Session & Security
```
SESSION_KEY_1=1jfIg37zoos/FLXaWE9WqQmjSi4kY59JHNaoXo4Ap6I=
SESSION_KEY_2=8nqRRAHEbtKk+PnwGaoidq+bhVIjJaBKuTzBR4M0jCY=
KEYWORD_ENCRYPTION_KEY=watcher-default-encryption-key-change-me-32chars!!
```

### 2. eBay API (YOU NEED TO PROVIDE THESE)
```
EBAY_CLIENT_ID=<YOUR_EBAY_CLIENT_ID>
EBAY_CLIENT_SECRET=<YOUR_EBAY_CLIENT_SECRET>
EBAY_ENV=PROD
EBAY_OAUTH_SCOPE=https://api.ebay.com/oauth/api_scope
```

### 3. Database & Server
```
SQLITE_FILE=/app/data/data.db
NODE_ENV=production
PORT=3000
```

### 4. Cron & Search (Optional - has defaults)
```
CRON_SCHEDULE=*/2 * * * *
WINDOW_SECONDS=180
SEARCH_LIMIT=50
```

### 5. Sniper Service (Optional - has defaults)
```
SNIPER_MAX_API_CALLS=25
SNIPER_KEYWORD_DELAY_MS=2000
SNIPER_ALERT_DELAY_MS=1000
SNIPER_API_CALL_DELAY_MS=1000
SNIPER_TELEGRAM_DELAY_MS=500
SNIPER_GLOBAL_DELAY_MS=2000
SNIPER_MAX_CONCURRENT=3
```

### 6. Telegram (Optional - if you use Telegram)
```
TELEGRAM_BOT_TOKEN=<YOUR_TELEGRAM_BOT_TOKEN>
TELEGRAM_CHAT_ID=<YOUR_TELEGRAM_CHAT_ID>
```

### 7. Push Notifications (Has defaults in code - these are from your dist)
```
VAPID_PUBLIC_KEY=BC9U6Rra4V0BJW39OIxZA8b_ygcMFJpAMWiBGeNvwFFVNrgXeY9INgelPE9u7Nmq42S7243mfvaAuaTbnIqIOSY
VAPID_PRIVATE_KEY=WTcr_RzI1u-bDeJvZYT9iGQRN9Kh6-6AN6otrbPXQPA
VAPID_SUBJECT=mailto:admin@watcher.com
```

### 8. AI Features (Optional)
```
OPENAI_API_KEY=<YOUR_OPENAI_API_KEY>
```

## How to Set in Railway:

1. Go to your Railway project dashboard
2. Click on your service
3. Go to "Variables" tab
4. Click "New Variable" for each variable above
5. Copy and paste the name and value

## Minimum Required to Start:

At minimum, you MUST set:
- SESSION_KEY_1
- SESSION_KEY_2  
- EBAY_CLIENT_ID
- EBAY_CLIENT_SECRET
- EBAY_ENV=PROD
- SQLITE_FILE=/app/data/data.db
- NODE_ENV=production

## Note:

The app will use default values for optional variables, but you should set them for production use.


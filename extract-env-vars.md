# Environment Variables for Railway Deployment

Based on your codebase, here are all the environment variables your app uses:

## 🔴 REQUIRED Variables (Must be set):

### Session Keys (Generate secure random strings)
```bash
SESSION_KEY_1=<generate a secure random string>
SESSION_KEY_2=<generate a secure random string>
```
**Note:** These are used for cookie encryption. Generate with: `openssl rand -base64 32`

### eBay API (Required for app functionality)
```bash
EBAY_CLIENT_ID=<your_ebay_client_id>
EBAY_CLIENT_SECRET=<your_ebay_client_secret>
EBAY_ENV=PROD
```

### Database
```bash
SQLITE_FILE=/app/data/data.db
NODE_ENV=production
```

## 🟡 RECOMMENDED Variables (Has defaults but should be set):

```bash
PORT=3000  # Railway sets this automatically, but good to have
CRON_SCHEDULE=*/2 * * * *
WINDOW_SECONDS=180
SEARCH_LIMIT=50
```

## 🟢 OPTIONAL Variables (Has defaults in code):

### Sniper Service Configuration
```bash
SNIPER_MAX_API_CALLS=25
SNIPER_KEYWORD_DELAY_MS=2000
SNIPER_ALERT_DELAY_MS=1000
SNIPER_API_CALL_DELAY_MS=1000
SNIPER_TELEGRAM_DELAY_MS=500
SNIPER_GLOBAL_DELAY_MS=2000
SNIPER_MAX_CONCURRENT=3
```

### Telegram Integration
```bash
TELEGRAM_BOT_TOKEN=<your_telegram_bot_token>
TELEGRAM_CHAT_ID=<your_telegram_chat_id>
```

### Push Notifications (VAPID Keys)
Your code has default VAPID keys, but you should generate new ones:
```bash
VAPID_PUBLIC_KEY=BC9U6Rra4V0BJW39OIxZA8b_ygcMFJpAMWiBGeNvwFFVNrgXeY9INgelPE9u7Nmq42S7243mfvaAuaTbnIqIOSY
VAPID_PRIVATE_KEY=WTcr_RzI1u-bDeJvZYT9iGQRN9Kh6-6AN6otrbPXQPA
VAPID_SUBJECT=mailto:admin@watcher.com
```
**To generate new VAPID keys:** `npx web-push generate-vapid-keys`

### AI Features
```bash
OPENAI_API_KEY=<your_openai_api_key>
```

### Keyword Encryption
```bash
KEYWORD_ENCRYPTION_KEY=<default: 'watcher-default-encryption-key-change-me-32chars!!'>
```
**Note:** Change this to a secure 32-character key!

### Price Filters (Optional)
```bash
MIN_PRICE=
MAX_PRICE=
LISTING_FORMAT=
```

## 📝 Where to Find Your Values:

1. **eBay API Credentials:** Log in to eBay Developers Program (https://developer.ebay.com/)
2. **Telegram Bot Token:** Get from @BotFather on Telegram
3. **Telegram Chat ID:** Get from your Telegram bot
4. **OpenAI API Key:** Get from https://platform.openai.com/api-keys
5. **Session Keys:** Generate with `openssl rand -base64 32` (run twice)
6. **VAPID Keys:** Generate with `npx web-push generate-vapid-keys`

## 🚀 Quick Setup Commands:

```bash
# Generate session keys
echo "SESSION_KEY_1=$(openssl rand -base64 32)"
echo "SESSION_KEY_2=$(openssl rand -base64 32)"

# Generate VAPID keys
npx web-push generate-vapid-keys
```


# Quick Railway Deployment Guide

## Prerequisites
- Railway account at [railway.app](https://railway.app)
- Your code pushed to GitHub (or use Railway CLI)

## Step 1: Commit & Push Your Code (if using GitHub)

```bash
# Add your changes
git add .

# Commit (or review changes first)
git commit -m "Prepare for Railway deployment"

# Push to GitHub
git push origin main
```

## Step 2: Deploy to Railway

### Option A: Deploy from GitHub (Recommended)

1. Go to [railway.app](https://railway.app) and sign in
2. Click **"New Project"**
3. Select **"Deploy from GitHub repo"**
4. Authorize Railway to access your GitHub account (if first time)
5. Choose your repository: `WATCHER - eBay Alert Sniper`
6. Railway will automatically:
   - Detect it's a Node.js project
   - Run `npm install`
   - Run `npm run build` (from your build script)
   - Start with `npm start`

### Option B: Deploy using Railway CLI

```bash
# Install Railway CLI
npm install -g @railway/cli

# Login to Railway
railway login

# Initialize project (in your project directory)
railway init

# Deploy
railway up
```

## Step 3: Configure Environment Variables

In your Railway project dashboard:

1. Go to the **"Variables"** tab
2. Click **"New Variable"** and add each one:

### Required Variables:
```
SESSION_KEY_1=your_session_key_1_here
SESSION_KEY_2=your_session_key_2_here
EBAY_CLIENT_ID=your_ebay_client_id_here
EBAY_CLIENT_SECRET=your_ebay_client_secret_here
EBAY_ENV=PROD
```

### Recommended Variables:
```
PORT=3000
NODE_ENV=production
SQLITE_FILE=/app/data/data.db
```

### Optional Variables (with defaults):
```
CRON_SCHEDULE=*/2 * * * *
WINDOW_SECONDS=180
SEARCH_LIMIT=50
SNIPER_MAX_API_CALLS=25
SNIPER_KEYWORD_DELAY_MS=2000
SNIPER_ALERT_DELAY_MS=1000
SNIPER_API_CALL_DELAY_MS=1000
SNIPER_TELEGRAM_DELAY_MS=500
SNIPER_GLOBAL_DELAY_MS=2000
SNIPER_MAX_CONCURRENT=3
```

### Telegram Integration (Optional):
```
TELEGRAM_BOT_TOKEN=your_telegram_bot_token_here
TELEGRAM_CHAT_ID=your_telegram_chat_id_here
```

### Push Notifications (Optional):
```
VAPID_PUBLIC_KEY=your_vapid_public_key_here
VAPID_PRIVATE_KEY=your_vapid_private_key_here
VAPID_SUBJECT=mailto:admin@watcher.com
```

### AI Features (Optional):
```
OPENAI_API_KEY=your_openai_api_key_here
```

**Important Notes:**
- Railway automatically sets the `PORT` environment variable - your app will use it
- Never commit `.env` files or actual API keys to GitHub
- Use Railway's environment variables for all sensitive data

## Step 4: Add Persistent Volume for Database

1. In Railway dashboard, go to your service
2. Click **"Settings"** tab
3. Scroll to **"Volumes"** section
4. Click **"Add Volume"**
5. Set:
   - **Path**: `/app/data`
   - **Mount Path**: `/app/data`
6. This ensures your SQLite database persists across deployments

## Step 5: Get Your Domain

1. In Railway dashboard, go to **"Settings"** tab
2. Under **"Domains"**, Railway provides a default domain (e.g., `your-app.railway.app`)
3. You can add a custom domain if needed
4. Your app will be live at this URL once deployed!

## Step 6: Monitor Deployment

1. Go to **"Deployments"** tab to see build logs
2. Check **"Logs"** tab for application logs
3. Visit your Railway domain to test the app
4. Check `/health` endpoint: `https://your-app.railway.app/health`

## Troubleshooting

### Build Fails
- Check Railway logs for errors
- Ensure `package.json` has all dependencies
- Verify TypeScript compiles locally: `npm run build`

### App Won't Start
- Check environment variables are set correctly
- Verify database path: `/app/data/data.db`
- Check logs for specific error messages

### Database Issues
- Ensure persistent volume is mounted at `/app/data`
- Check file permissions
- Verify `SQLITE_FILE` environment variable is set

### Health Check Fails
- Verify `/health` endpoint is accessible
- Check Railway logs for errors
- Ensure app is listening on the correct port

## Next Steps After Deployment

1. ✅ Test login and registration
2. ✅ Verify API key configuration works
3. ✅ Test keyword alerts
4. ✅ Set up automated backups (see BACKUP_SYSTEM.md)
5. ✅ Monitor performance and usage

Your app should now be live on Railway! 🚀


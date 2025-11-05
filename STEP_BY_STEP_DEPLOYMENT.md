# Step-by-Step Railway Deployment Guide

Follow these steps to deploy your WATCHER app to Railway using Nixpacks (automatic Node.js detection).

## Step 1: Create Railway Project

1. Go to https://railway.app and **sign in** (or create account if needed)
2. Click **"New Project"** button
3. Select **"Empty Project"**
4. Name your project (e.g., "ResellerPro" or "WATCHER")

## Step 2: Create a Service

1. In your new project, click **"New Service"** or the **"+"** button
2. Select **"Empty Service"** or **"Docker"**
3. Name it (e.g., "RSP-Live" or "watcher-app")

## Step 3: Verify Build Configuration

1. Click on your **service name** (the one you just created)
2. Go to the **"Settings"** tab
3. Scroll to **"Build & Deploy"** section
4. Verify **"Builder"** is set to **"Nixpacks"** (this is the default and should auto-detect)
5. Verify **"Start Command"** is set to `npm start` (or leave empty, Railway will use package.json)
6. Railway will automatically detect your Node.js project and build it

## Step 4: Connect Your Code

You have two options:

### Option A: Deploy via Railway CLI (Recommended)

1. **Open Terminal** on your computer
2. Navigate to your project folder:
   ```bash
   cd "/Users/ben/Library/CloudStorage/Dropbox/Development - Main Folder/WATCHER - eBay Alert Sniper/Source Code/Live"
   ```
3. **Login to Railway**:
   ```bash
   railway login
   ```
   (This will open your browser to authenticate)
4. **Link to your project**:
   ```bash
   railway link
   ```
   - Select your project when prompted
   - Select your service when prompted
5. **Deploy**:
   ```bash
   railway up --service "YOUR_SERVICE_NAME"
   ```
   (Replace YOUR_SERVICE_NAME with the actual service name from Step 2)

### Option B: Deploy via GitHub

1. Push your code to GitHub (if not already done)
2. In Railway dashboard → Service Settings → Source
3. Click **"Connect GitHub"**
4. Select your repository
5. Railway will auto-deploy

## Step 5: Add Persistent Volume for Database

1. In your Railway service, go to **"Settings"** tab
2. Scroll to **"Volumes"** section
3. Click **"Add Volume"**
4. Set:
   - **Path**: `/app/data`
   - **Mount Path**: `/app/data`
5. Click **"Add"**

**This is important!** Without this, your database will be lost when the service restarts.

## Step 6: Set Environment Variables

1. In your Railway service, go to **"Variables"** tab
2. Click **"New Variable"** button
3. Add each variable one by one:

### REQUIRED Variables (Copy these exactly):

```
SESSION_KEY_1=1jfIg37zoos/FLXaWE9WqQmjSi4kY59JHNaoXo4Ap6I=
```

```
SESSION_KEY_2=8nqRRAHEbtKk+PnwGaoidq+bhVIjJaBKuTzBR4M0jCY=
```

```
EBAY_CLIENT_ID=BenBond-Watcher-PRD-7e47ec0e6-e2dc22d5
```

```
EBAY_CLIENT_SECRET=PRD-e47ec0e6ca1f-efb2-4c7c-b7f2-05b4
```

```
EBAY_ENV=PROD
```

```
SQLITE_FILE=/app/data/data.db
```

```
NODE_ENV=production
```

### Recommended Variables:

```
PORT=3000
```

```
CRON_SCHEDULE=*/2 * * * *
```

```
WINDOW_SECONDS=180
```

```
SEARCH_LIMIT=50
```

```
SNIPER_MAX_API_CALLS=25
```

```
SNIPER_KEYWORD_DELAY_MS=2000
```

```
SNIPER_ALERT_DELAY_MS=1000
```

```
SNIPER_API_CALL_DELAY_MS=1000
```

```
SNIPER_TELEGRAM_DELAY_MS=500
```

```
SNIPER_GLOBAL_DELAY_MS=2000
```

```
SNIPER_MAX_CONCURRENT=3
```

```
VAPID_PUBLIC_KEY=BC9U6Rra4V0BJW39OIxZA8b_ygcMFJpAMWiBGeNvwFFVNrgXeY9INgelPE9u7Nmq42S7243mfvaAuaTbnIqIOSY
```

```
VAPID_PRIVATE_KEY=WTcr_RzI1u-bDeJvZYT9iGQRN9Kh6-6AN6otrbPXQPA
```

```
VAPID_SUBJECT=mailto:admin@watcher.com
```

```
KEYWORD_ENCRYPTION_KEY=watcher-default-encryption-key-change-me-32chars!!
```

**Note:** After adding each variable, Railway will automatically redeploy. You can add them all at once, or wait for the first deployment to finish.

## Step 7: Monitor Deployment

1. Go to **"Deployments"** tab in your Railway service
2. You should see a deployment in progress
3. Click on it to see build logs
4. Wait for it to complete (usually 3-5 minutes for first build)

## Step 8: Get Your Domain

1. Go to **"Settings"** tab
2. Scroll to **"Domains"** section
3. Railway will provide a default domain (e.g., `your-app.up.railway.app`)
4. Copy this domain - this is your live app URL!

## Step 9: Test Your Deployment

1. Visit your Railway domain (from Step 8)
2. Test the health endpoint: `https://your-domain.up.railway.app/health`
   - Should return: `{"status":"healthy",...}`
3. Try accessing the main app URL

## Step 10: Check Logs (if issues)

If the app doesn't work:
1. Go to **"Logs"** tab in Railway
2. Look for errors
3. Common issues:
   - Missing environment variables (check Step 6)
   - Database path issues (check Step 5 - Volume)
   - Build errors (check Dockerfile)

## Troubleshooting

### App shows 404 or error
- Check all required environment variables are set (Step 6)
- Verify persistent volume is mounted (Step 5)
- Check logs for specific errors

### Build fails
- Verify package.json is correct
- Check that all dependencies are listed in package.json
- Check build logs in Railway dashboard - Nixpacks will show what it detected

### Database not persisting
- Verify volume is mounted at `/app/data` (Step 5)
- Check `SQLITE_FILE` environment variable is `/app/data/data.db`

### Can't access app
- Check deployment is complete (Step 7)
- Verify domain is generated (Step 8)
- Check service is running (green status in Railway)

## Next Steps After Deployment

1. ✅ Test all functionality
2. ✅ Set up Telegram variables (if using Telegram)
3. ✅ Configure OpenAI API key (if using AI features)
4. ✅ Set up admin user account
5. ✅ Test keyword alerts
6. ✅ Monitor performance

---

**Your app should now be live on Railway! 🚀**

If you get stuck at any step, let me know which step and what you're seeing!


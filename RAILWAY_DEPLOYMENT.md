# Railway Deployment Guide for WATCHER eBay Alert Sniper

This guide will help you deploy your WATCHER eBay Alert Sniper application to Railway.

## Prerequisites

1. A Railway account (sign up at [railway.app](https://railway.app))
2. Your eBay API credentials
3. Telegram bot token (if using Telegram notifications)
4. OpenAI API key (if using AI keyword helper)

## Step 1: Prepare Your Repository

The following files have been created for Railway deployment:
- `railway.json` - Railway configuration
- `Procfile` - Process definition
- `env.example` - Environment variables template

## Step 2: Deploy to Railway

### Option A: Deploy from GitHub (Recommended)

1. **Push your code to GitHub:**
   ```bash
   git add .
   git commit -m "Add Railway deployment configuration"
   git push origin main
   ```

2. **Connect to Railway:**
   - Go to [railway.app](https://railway.app) and sign in
   - Click "New Project"
   - Select "Deploy from GitHub repo"
   - Choose your repository
   - Railway will automatically detect the Node.js project

### Option B: Deploy using Railway CLI

1. **Install Railway CLI:**
   ```bash
   npm install -g @railway/cli
   ```

2. **Login to Railway:**
   ```bash
   railway login
   ```

3. **Initialize and deploy:**
   ```bash
   railway init
   railway up
   ```

## Step 3: Configure Environment Variables

In your Railway project dashboard:

1. Go to the "Variables" tab
2. Add the following environment variables (use the values from `env.example` as reference):

### Required Variables:
```
SESSION_KEY_1=your_session_key_1_here
SESSION_KEY_2=your_session_key_2_here
EBAY_CLIENT_ID=your_ebay_client_id_here
EBAY_CLIENT_SECRET=your_ebay_client_secret_here
EBAY_ENV=PROD
```

### Optional Variables (with defaults):
```
PORT=3000
NODE_ENV=production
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

## Step 4: Database Setup

Railway will automatically create a persistent volume for your SQLite database. The database file will be stored at `/app/data/data.db` in production.

## Step 5: Domain Configuration

1. In your Railway project, go to the "Settings" tab
2. Under "Domains", Railway will provide a default domain
3. You can add a custom domain if needed

## Step 6: Monitor Your Deployment

1. Check the "Deployments" tab to see build logs
2. Use the "Logs" tab to monitor application logs
3. The application will be available at your Railway domain

## Important Notes

### Database Persistence
- Railway provides persistent storage for your SQLite database
- The database file is stored at `/app/data/data.db`
- Make sure to backup your database regularly

### Environment Variables
- Never commit actual API keys to your repository
- Use Railway's environment variables for sensitive data
- The `env.example` file shows all required variables

### Build Process
- Railway will automatically run `npm run build` during deployment
- The build process compiles TypeScript and copies view files
- The application starts with `npm start`

### Scaling
- Railway automatically handles scaling based on traffic
- You can configure scaling settings in the Railway dashboard

## Troubleshooting

### Common Issues:

1. **Build Failures:**
   - Check that all dependencies are in `package.json`
   - Ensure TypeScript compilation succeeds locally

2. **Environment Variables:**
   - Verify all required environment variables are set
   - Check that API keys are valid

3. **Database Issues:**
   - Ensure the `/app/data` directory is writable
   - Check database file permissions

4. **Port Configuration:**
   - Railway automatically sets the `PORT` environment variable
   - Your app should use `process.env.PORT || 3000`

### Getting Help:
- Check Railway's documentation: [docs.railway.app](https://docs.railway.app)
- View application logs in the Railway dashboard
- Use Railway's support if needed

## Security Considerations

1. **API Keys:** Never expose API keys in your code or logs
2. **Session Keys:** Use strong, random session keys
3. **HTTPS:** Railway provides HTTPS by default
4. **Database:** SQLite database is stored securely on Railway's infrastructure

## Next Steps

After successful deployment:
1. Test all functionality with your Railway domain
2. Set up monitoring and alerts
3. Configure custom domain if needed
4. Set up automated backups
5. Monitor performance and scale as needed

Your WATCHER eBay Alert Sniper should now be running on Railway! 🚀

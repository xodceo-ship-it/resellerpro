# Deploy to Railway via Web Dashboard

Since the CLI is having issues with indexing, here's how to deploy via Railway's web interface:

## Option 1: Connect GitHub Repository (Recommended)

1. **Create a GitHub repository** (if you don't have one):
   - Go to https://github.com/new
   - Create a new repository (can be private)
   - Don't initialize with README

2. **Push your code to GitHub**:
   ```bash
   git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
   git add .
   git commit -m "Initial commit for Railway deployment"
   git push -u origin main
   ```

3. **Connect to Railway**:
   - Go to your Railway project dashboard
   - Click on your service "RSP-Live"
   - Go to "Settings" tab
   - Under "Source", click "Connect GitHub"
   - Select your repository
   - Railway will automatically deploy!

## Option 2: Deploy via Railway CLI (Alternative)

If you want to try CLI again, the indexing can take 5-10 minutes. You can:

1. Run `railway up --service RSP-Live` in your terminal
2. Wait for it to complete (it may take several minutes)
3. Check the Railway dashboard for deployment status

## Option 3: Manual Upload (if available)

Some Railway plans allow manual file upload:
- Go to your service in Railway dashboard
- Look for "Deploy" or "Upload" option
- Upload a zip file of your project (excluding node_modules, .git, backups)

## After Deployment

Once deployed, remember to:
1. Set environment variables in Railway dashboard → Variables tab
2. Add a persistent volume for the database at `/app/data`
3. Check logs if the app doesn't start


#!/bin/bash
# Railway Deployment Script
# This creates a clean archive for Railway deployment

set -e

echo "🚀 Creating Railway deployment package..."

# Create a temporary directory
TMP_DIR=$(mktemp -d)
DEPLOY_DIR="$TMP_DIR/watcher-deploy"

echo "📦 Copying essential files..."

# Create deployment directory
mkdir -p "$DEPLOY_DIR"

# Copy essential files
cp package.json package-lock.json "$DEPLOY_DIR/"
cp tsconfig.json "$DEPLOY_DIR/"
cp railway.json "$DEPLOY_DIR/"
cp Procfile "$DEPLOY_DIR/" 2>/dev/null || echo "web: npm start" > "$DEPLOY_DIR/Procfile"

# Copy source code
cp -r src "$DEPLOY_DIR/"
cp -r public "$DEPLOY_DIR/" 2>/dev/null || true

# Copy .railwayignore
cp .railwayignore "$DEPLOY_DIR/" 2>/dev/null || true

echo "✅ Files copied to: $DEPLOY_DIR"
echo ""
echo "📊 Deployment package contents:"
du -sh "$DEPLOY_DIR"
echo ""
echo "📁 Files:"
ls -la "$DEPLOY_DIR"
echo ""
echo "🚀 Deploying to Railway..."
cd "$DEPLOY_DIR"
railway up --detach

echo ""
echo "🧹 Cleaning up..."
rm -rf "$TMP_DIR"

echo "✅ Deployment initiated!"


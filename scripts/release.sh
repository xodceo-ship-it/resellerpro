#!/bin/bash

# Release Script for eBay Alerts Application
# This script handles versioning, building, and deploying releases

set -e

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

print_status() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_header() {
    echo -e "${BLUE}[RELEASE]${NC} $1"
}

# Check if we're in a git repository
if [ ! -d ".git" ]; then
    print_error "Not in a git repository. Please run this from the project root."
    exit 1
fi

# Check if there are uncommitted changes
if ! git diff-index --quiet HEAD --; then
    print_error "You have uncommitted changes. Please commit or stash them first."
    git status --short
    exit 1
fi

# Get current version from package.json
CURRENT_VERSION=$(node -p "require('./package.json').version")
print_header "Current version: $CURRENT_VERSION"

# Determine release type
RELEASE_TYPE=${1:-patch}

if [[ ! "$RELEASE_TYPE" =~ ^(major|minor|patch)$ ]]; then
    print_error "Invalid release type. Use: major, minor, or patch"
    echo "Usage: $0 [major|minor|patch]"
    exit 1
fi

# Calculate new version
NEW_VERSION=$(npm version $RELEASE_TYPE --no-git-tag-version)
NEW_VERSION=${NEW_VERSION#v}  # Remove 'v' prefix

print_header "New version: $NEW_VERSION"

# Update version in package.json
print_status "Updating version to $NEW_VERSION..."

# Build the application
print_status "Building application..."
npm run build

# Run tests (if you have them)
if [ -f "package.json" ] && grep -q '"test"' package.json; then
    print_status "Running tests..."
    npm test
fi

# Commit the version bump and build
print_status "Committing version bump and build..."
git add package.json package-lock.json
# Temporarily remove dist from gitignore to commit build
if grep -q "^dist/$" .gitignore; then
    sed -i.bak 's|^dist/$|# dist/|' .gitignore
    git add dist/
    git add .gitignore
    # Restore gitignore after commit
    mv .gitignore.bak .gitignore
fi
git commit -m "Release v$NEW_VERSION

- Version bump to $NEW_VERSION
- Built application for production
- Ready for deployment"

# Create git tag
print_status "Creating git tag v$NEW_VERSION..."
git tag -a "v$NEW_VERSION" -m "Release v$NEW_VERSION"

# Push to remote (if configured)
if git remote | grep -q origin; then
    print_status "Pushing to remote repository..."
    git push origin main
    git push origin "v$NEW_VERSION"
fi

# Deploy to Railway
print_status "Deploying to Railway..."
railway up

# Wait for deployment to complete
print_status "Waiting for deployment to complete..."
sleep 10

# Test the deployment
print_status "Testing deployment..."
APP_URL=$(railway domain | head -n 1)
if curl -s "$APP_URL/health" | grep -q "healthy"; then
    print_status "✅ Deployment successful!"
    print_status "Application URL: $APP_URL"
else
    print_warning "⚠️  Deployment may have issues. Check Railway logs."
fi

print_header "🎉 Release v$NEW_VERSION completed successfully!"
echo ""
echo "What was done:"
echo "  ✅ Version bumped to $NEW_VERSION"
echo "  ✅ Application built"
echo "  ✅ Changes committed and tagged"
echo "  ✅ Deployed to Railway"
echo "  ✅ Deployment tested"
echo ""
echo "Next steps:"
echo "  📝 Update CHANGELOG.md with new features"
echo "  🚀 Your app is live at: $APP_URL"
echo ""
echo "To make changes for the next release:"
echo "  1. Make your changes locally"
echo "  2. Test with: npm run dev"
echo "  3. Commit changes: git add . && git commit -m 'Your changes'"
echo "  4. Create new release: ./scripts/release.sh [major|minor|patch]"

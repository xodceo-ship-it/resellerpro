#!/bin/bash

# Git Backup Setup Script
# Comprehensive setup for Git-based backup system

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

# Function to print colored output
print_color() {
    local color=$1
    local message=$2
    echo -e "${color}${message}${NC}"
}

# Function to check if command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to prompt for user input
prompt_user() {
    local prompt="$1"
    local default="$2"
    local response
    
    if [ -n "$default" ]; then
        read -p "$prompt [$default]: " response
        echo "${response:-$default}"
    else
        read -p "$prompt: " response
        echo "$response"
    fi
}

print_color $BLUE "🚀 WATCHER Git Backup Setup"
print_color $BLUE "============================"
echo ""

# Check prerequisites
print_color $YELLOW "Checking prerequisites..."

if ! command_exists git; then
    print_color $RED "❌ Git is not installed. Please install Git first."
    exit 1
fi

if ! command_exists node; then
    print_color $RED "❌ Node.js is not installed. Please install Node.js first."
    exit 1
fi

print_color $GREEN "✅ Git found: $(git --version)"
print_color $GREEN "✅ Node.js found: $(node --version)"
echo ""

# Get configuration from user
print_color $CYAN "📝 Configuration Setup"
echo ""

BACKUP_REPO_URL=$(prompt_user "Enter your Git repository URL for backups (optional)" "")
BACKUP_FREQUENCY=$(prompt_user "Backup frequency (daily/hourly/custom)" "daily")

# Create .env.backup file with configuration
print_color $YELLOW "Creating backup configuration..."

cat > "$PROJECT_ROOT/.env.backup" << EOF
# Git Backup Configuration
# Generated on $(date)

# Remote Git repository URL for backups (optional)
BACKUP_REPO_URL=$BACKUP_REPO_URL

# Local backup directory
BACKUP_REPO_DIR=./git-backups

# Maximum local backups to keep
MAX_LOCAL_BACKUPS=50

# Database file path
SQLITE_FILE=./data.db

# Backup frequency for cron
BACKUP_FREQUENCY=$BACKUP_FREQUENCY
EOF

print_color $GREEN "✅ Configuration saved to .env.backup"

# Initialize Git backup system
print_color $YELLOW "Initializing Git backup system..."
cd "$PROJECT_ROOT"

if node scripts/git-backup-manager.mjs setup; then
    print_color $GREEN "✅ Git backup system initialized successfully"
else
    print_color $RED "❌ Failed to initialize Git backup system"
    exit 1
fi

# Set up cron job
print_color $CYAN "⏰ Setting up automatic backups..."
echo ""

case $BACKUP_FREQUENCY in
    "hourly")
        CRON_SCHEDULE="0 * * * *"
        DESCRIPTION="every hour"
        ;;
    "daily")
        CRON_SCHEDULE="0 2 * * *"
        DESCRIPTION="daily at 2 AM"
        ;;
    "custom")
        CRON_SCHEDULE=$(prompt_user "Enter cron schedule (e.g., '0 2 * * *')" "0 2 * * *")
        DESCRIPTION="custom schedule"
        ;;
    *)
        CRON_SCHEDULE="0 2 * * *"
        DESCRIPTION="daily at 2 AM"
        ;;
esac

# Create backup command
BACKUP_COMMAND="cd $PROJECT_ROOT && source .env.backup && node scripts/git-backup-manager.mjs backup >> logs/git-backup.log 2>&1"

# Add to crontab
print_color $YELLOW "Adding cron job for $DESCRIPTION..."

# Create logs directory
mkdir -p "$PROJECT_ROOT/logs"

# Remove existing git backup cron jobs and add new one
(crontab -l 2>/dev/null | grep -v "git-backup-manager.mjs"; echo "$CRON_SCHEDULE $BACKUP_COMMAND") | crontab -

print_color $GREEN "✅ Cron job added: $DESCRIPTION"
print_color $BLUE "📝 Backup logs will be written to: logs/git-backup.log"

echo ""
print_color $CYAN "📋 Setup Summary"
print_color $CYAN "=================="
echo "✅ Git backup system initialized"
echo "✅ Configuration saved to .env.backup"
echo "✅ Automatic backups scheduled: $DESCRIPTION"
echo "✅ Backup logs: logs/git-backup.log"

if [ -n "$BACKUP_REPO_URL" ]; then
    echo "✅ Remote repository: $BACKUP_REPO_URL"
else
    echo "⚠️  No remote repository configured (backups will be local only)"
fi

echo ""
print_color $CYAN "🛠️  Available Commands"
print_color $CYAN "====================="
echo "npm run backup:git-setup    - Run this setup again"
echo "npm run backup:git-create   - Create a manual backup"
echo "npm run backup:git-list     - List backup history"
echo "npm run backup:status       - Show backup status"
echo ""

print_color $YELLOW "To disable automatic backups:"
print_color $YELLOW "crontab -e"
print_color $YELLOW "Remove the line containing 'git-backup-manager.mjs'"

echo ""
print_color $GREEN "🎉 Git backup system is ready!"

if [ -z "$BACKUP_REPO_URL" ]; then
    echo ""
    print_color $YELLOW "💡 Tip: To add remote backup storage later:"
    print_color $YELLOW "1. Create a Git repository (GitHub, GitLab, etc.)"
    print_color $YELLOW "2. Update BACKUP_REPO_URL in .env.backup"
    print_color $YELLOW "3. Run: npm run backup:git-create"
fi

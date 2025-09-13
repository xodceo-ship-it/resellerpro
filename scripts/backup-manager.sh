#!/bin/bash

# Backup Manager Script
# Provides a simple interface for database backup operations

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_color() {
    local color=$1
    local message=$2
    echo -e "${color}${message}${NC}"
}

# Function to show help
show_help() {
    echo "📦 Backup Manager"
    echo ""
    echo "Usage: $0 [COMMAND]"
    echo ""
    echo "Commands:"
    echo "  backup, b      Create a new database backup"
    echo "  list, l        List all available backups"
    echo "  restore, r     Restore from backup (interactive)"
    echo "  auto-backup    Set up automatic backups (cron)"
    echo "  status         Show backup status and statistics"
    echo "  help, h        Show this help message"
    echo ""
    echo "Examples:"
    echo "  $0 backup                    # Create a backup"
    echo "  $0 list                      # List all backups"
    echo "  $0 restore                   # Interactive restore"
    echo ""
}

# Function to create backup
create_backup() {
    print_color $BLUE "📦 Creating database backup..."
    cd "$PROJECT_ROOT"
    
    if node scripts/backup-db.mjs create; then
        print_color $GREEN "✅ Backup completed successfully!"
    else
        print_color $RED "❌ Backup failed!"
        exit 1
    fi
}

# Function to list backups
list_backups() {
    print_color $BLUE "📋 Listing available backups..."
    cd "$PROJECT_ROOT"
    node scripts/backup-db.mjs list
}

# Function to restore from backup
restore_backup() {
    print_color $YELLOW "🔄 Starting interactive restore..."
    cd "$PROJECT_ROOT"
    node scripts/restore-db.mjs interactive
}

# Function to show backup status
show_status() {
    print_color $BLUE "📊 Backup Status"
    echo ""
    
    cd "$PROJECT_ROOT"
    
    # Check if database exists
    if [ -f "data.db" ]; then
        DB_SIZE=$(du -h data.db | cut -f1)
        DB_MODIFIED=$(stat -f "%Sm" -t "%Y-%m-%d %H:%M:%S" data.db 2>/dev/null || stat -c "%y" data.db 2>/dev/null | cut -d' ' -f1,2 | cut -d'.' -f1)
        echo "📄 Current database: data.db (${DB_SIZE})"
        echo "🕐 Last modified: ${DB_MODIFIED}"
    else
        print_color $YELLOW "⚠️  No database file found"
    fi
    
    echo ""
    
    # Check backup directory
    if [ -d "backups" ]; then
        BACKUP_COUNT=$(find backups -name "data_backup_*.db" 2>/dev/null | wc -l | tr -d ' ')
        if [ "$BACKUP_COUNT" -gt 0 ]; then
            BACKUP_SIZE=$(du -sh backups 2>/dev/null | cut -f1 || echo "unknown")
            echo "💾 Backups found: ${BACKUP_COUNT} files (${BACKUP_SIZE} total)"
            
            # Show latest backup
            LATEST_BACKUP=$(find backups -name "data_backup_*.db" -exec stat -f "%m %N" {} \; 2>/dev/null | sort -nr | head -1 | cut -d' ' -f2- || find backups -name "data_backup_*.db" -printf "%T@ %p\n" 2>/dev/null | sort -nr | head -1 | cut -d' ' -f2-)
            if [ -n "$LATEST_BACKUP" ]; then
                LATEST_NAME=$(basename "$LATEST_BACKUP")
                LATEST_SIZE=$(du -h "$LATEST_BACKUP" 2>/dev/null | cut -f1 || echo "unknown")
                LATEST_DATE=$(stat -f "%Sm" -t "%Y-%m-%d %H:%M:%S" "$LATEST_BACKUP" 2>/dev/null || stat -c "%y" "$LATEST_BACKUP" 2>/dev/null | cut -d' ' -f1,2 | cut -d'.' -f1)
                echo "🕐 Latest backup: ${LATEST_NAME} (${LATEST_SIZE}) - ${LATEST_DATE}"
            fi
        else
            print_color $YELLOW "⚠️  No backups found"
        fi
    else
        print_color $YELLOW "⚠️  Backup directory does not exist"
    fi
    
    echo ""
    
    # Check if cron is set up
    if crontab -l 2>/dev/null | grep -q "backup-db.mjs"; then
        print_color $GREEN "⏰ Automatic backups: ENABLED"
        echo "   Cron schedule:"
        crontab -l 2>/dev/null | grep "backup-db.mjs" | sed 's/^/   /'
    else
        print_color $YELLOW "⏰ Automatic backups: DISABLED"
    fi
}

# Function to set up automatic backups
setup_auto_backup() {
    print_color $BLUE "⏰ Setting up automatic backups..."
    
    echo ""
    echo "Select backup frequency:"
    echo "1) Daily at 2 AM"
    echo "2) Every 6 hours"
    echo "3) Every 12 hours"
    echo "4) Custom schedule"
    echo ""
    read -p "Enter choice (1-4): " choice
    
    case $choice in
        1)
            CRON_SCHEDULE="0 2 * * *"
            DESCRIPTION="daily at 2 AM"
            ;;
        2)
            CRON_SCHEDULE="0 */6 * * *"
            DESCRIPTION="every 6 hours"
            ;;
        3)
            CRON_SCHEDULE="0 */12 * * *"
            DESCRIPTION="every 12 hours"
            ;;
        4)
            echo ""
            echo "Enter cron schedule (e.g., '0 2 * * *' for daily at 2 AM):"
            read -p "Schedule: " CRON_SCHEDULE
            DESCRIPTION="custom schedule"
            ;;
        *)
            print_color $RED "❌ Invalid choice"
            exit 1
            ;;
    esac
    
    # Create the cron job
    BACKUP_COMMAND="cd $PROJECT_ROOT && node scripts/backup-db.mjs create >> logs/backup.log 2>&1"
    
    # Add to crontab
    (crontab -l 2>/dev/null | grep -v "backup-db.mjs"; echo "$CRON_SCHEDULE $BACKUP_COMMAND") | crontab -
    
    # Create logs directory if it doesn't exist
    mkdir -p "$PROJECT_ROOT/logs"
    
    print_color $GREEN "✅ Automatic backup scheduled: $DESCRIPTION"
    print_color $BLUE "📝 Backup logs will be written to: logs/backup.log"
    
    echo ""
    print_color $YELLOW "To disable automatic backups, run:"
    print_color $YELLOW "crontab -e"
    print_color $YELLOW "And remove the line containing 'backup-db.mjs'"
}

# Main script logic
case "${1:-help}" in
    "backup"|"b")
        create_backup
        ;;
    "list"|"l")
        list_backups
        ;;
    "restore"|"r")
        restore_backup
        ;;
    "status"|"s")
        show_status
        ;;
    "auto-backup"|"auto")
        setup_auto_backup
        ;;
    "help"|"h"|*)
        show_help
        ;;
esac

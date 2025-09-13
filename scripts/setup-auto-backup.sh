#!/bin/bash

# Auto-backup Setup Script
# Sets up systemd timer or cron job for automatic database backups

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

print_color() {
    local color=$1
    local message=$2
    echo -e "${color}${message}${NC}"
}

setup_cron_backup() {
    print_color $BLUE "Setting up cron-based backup..."
    
    # Default to daily at 2 AM
    CRON_SCHEDULE=${1:-"0 2 * * *"}
    BACKUP_COMMAND="cd $PROJECT_ROOT && node scripts/backup-db.mjs create >> $PROJECT_ROOT/logs/backup.log 2>&1"
    
    # Create logs directory
    mkdir -p "$PROJECT_ROOT/logs"
    
    # Add to crontab (remove existing backup jobs first)
    (crontab -l 2>/dev/null | grep -v "backup-db.mjs"; echo "$CRON_SCHEDULE $BACKUP_COMMAND") | crontab -
    
    print_color $GREEN "✅ Cron backup scheduled: $CRON_SCHEDULE"
    print_color $BLUE "📝 Logs will be written to: $PROJECT_ROOT/logs/backup.log"
}

setup_systemd_backup() {
    print_color $BLUE "Setting up systemd-based backup..."
    
    # Create systemd service file
    SERVICE_FILE="/etc/systemd/system/ebay-alerts-backup.service"
    TIMER_FILE="/etc/systemd/system/ebay-alerts-backup.timer"
    
    if [ "$EUID" -ne 0 ]; then
        print_color $RED "❌ Root access required for systemd setup"
        print_color $YELLOW "Run with sudo or use cron option instead"
        exit 1
    fi
    
    # Create service file
    cat > "$SERVICE_FILE" << EOF
[Unit]
Description=eBay Alerts Database Backup
After=network.target

[Service]
Type=oneshot
User=nodejs
WorkingDirectory=$PROJECT_ROOT
ExecStart=/usr/bin/node $PROJECT_ROOT/scripts/backup-db.mjs create
StandardOutput=append:$PROJECT_ROOT/logs/backup.log
StandardError=append:$PROJECT_ROOT/logs/backup.log

[Install]
WantedBy=multi-user.target
EOF

    # Create timer file (daily at 2 AM)
    cat > "$TIMER_FILE" << EOF
[Unit]
Description=Run eBay Alerts Database Backup Daily
Requires=ebay-alerts-backup.service

[Timer]
OnCalendar=daily
Persistent=true
RandomizedDelaySec=300

[Install]
WantedBy=timers.target
EOF

    # Create logs directory
    mkdir -p "$PROJECT_ROOT/logs"
    chown nodejs:nodejs "$PROJECT_ROOT/logs" 2>/dev/null || true
    
    # Reload systemd and enable timer
    systemctl daemon-reload
    systemctl enable ebay-alerts-backup.timer
    systemctl start ebay-alerts-backup.timer
    
    print_color $GREEN "✅ Systemd backup timer enabled"
    print_color $BLUE "📝 Logs will be written to: $PROJECT_ROOT/logs/backup.log"
    
    # Show status
    systemctl status ebay-alerts-backup.timer --no-pager
}

show_help() {
    echo "⏰ Auto-backup Setup"
    echo ""
    echo "Usage: $0 [METHOD] [SCHEDULE]"
    echo ""
    echo "Methods:"
    echo "  cron      Use cron for scheduling (default)"
    echo "  systemd   Use systemd timer (requires root)"
    echo ""
    echo "Schedule (for cron):"
    echo "  '0 2 * * *'    Daily at 2 AM (default)"
    echo "  '0 */6 * * *'  Every 6 hours"
    echo "  '0 */12 * * *' Every 12 hours"
    echo ""
    echo "Examples:"
    echo "  $0                          # Setup cron daily backup"
    echo "  $0 cron '0 */6 * * *'      # Setup cron every 6 hours"
    echo "  sudo $0 systemd            # Setup systemd daily backup"
    echo ""
}

# Main script logic
METHOD=${1:-cron}
SCHEDULE=${2:-"0 2 * * *"}

case "$METHOD" in
    "cron")
        setup_cron_backup "$SCHEDULE"
        ;;
    "systemd")
        setup_systemd_backup
        ;;
    "help"|"-h"|"--help")
        show_help
        ;;
    *)
        print_color $RED "❌ Unknown method: $METHOD"
        show_help
        exit 1
        ;;
esac

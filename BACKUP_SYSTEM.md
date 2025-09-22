# WATCHER Backup System

Comprehensive backup and restore system with Git version control for the WATCHER eBay Alert Sniper application.

## 🚀 Quick Start

### 1. Set Up Git Backups (Recommended)
```bash
npm run backup:git-setup
```
This will:
- Initialize a Git repository for backups
- Configure automatic scheduled backups
- Set up remote repository (optional)
- Create the first backup

### 2. Create Manual Backup
```bash
# Git-based backup (recommended)
npm run backup:git-create

# Traditional backup
npm run backup:create
```

### 3. List Available Backups
```bash
# Git backup history
npm run backup:git-list

# Traditional backups
npm run backup:list
```

### 4. Restore from Backup
```bash
# Git-based restore (interactive)
npm run backup:git-restore

# Traditional restore (interactive)
npm run backup:restore
```

## 📦 Backup Types

### Git-Based Backups (Recommended)
- **Version Control**: Full Git history of all backups
- **Remote Storage**: Push to GitHub/GitLab for off-site storage
- **Multiple Formats**: SQLite files + JSON exports
- **Metadata**: Detailed backup information and statistics
- **Automated**: Scheduled backups with cron

**Structure:**
```
git-backups/
├── database-backups/     # SQLite database files
├── json-exports/         # JSON exports for inspection
├── metadata/             # Backup metadata and logs
└── README.md            # Repository documentation
```

### Traditional Backups
- **Simple**: Direct SQLite file copies
- **Fast**: Quick backup and restore
- **Local**: Stored in `./backups/` directory
- **Limited History**: Configurable retention (default: 10 files)

## 🛠️ Available Commands

### Git Backup Commands
| Command | Description |
|---------|-------------|
| `npm run backup:git-setup` | Initial setup and configuration |
| `npm run backup:git-create` | Create new Git backup |
| `npm run backup:git-list` | Show backup history and status |
| `npm run backup:git-restore` | Interactive restore from Git history |
| `npm run backup:git-init` | Initialize Git repository only |

### Traditional Backup Commands
| Command | Description |
|---------|-------------|
| `npm run backup:create` | Create SQLite backup |
| `npm run backup:list` | List available backups |
| `npm run backup:restore` | Interactive restore |
| `npm run backup:status` | Show backup system status |

### Live Site Commands
| Command | Description |
|---------|-------------|
| `npm run backup:download` | Download from live site |
| `npm run backup:cleanup` | Clean old backups |

## ⚙️ Configuration

### Environment Variables
```bash
# Git Backup Configuration
BACKUP_REPO_URL=git@github.com:username/watcher-backups.git
BACKUP_REPO_DIR=./git-backups
MAX_LOCAL_BACKUPS=50
SQLITE_FILE=./data.db

# Traditional Backup Configuration
BACKUP_DIR=./backups
MAX_BACKUPS=10
```

### Configuration Files
- `.env.backup` - Git backup configuration (created by setup)
- `git-backups/.gitignore` - Git repository ignore rules
- `git-backups/README.md` - Backup repository documentation

## 📅 Automatic Backups

### Setting Up Scheduled Backups
The setup script configures automatic backups using cron:

```bash
# Daily at 2 AM (default)
0 2 * * * cd /path/to/project && node scripts/git-backup-manager.mjs backup

# Hourly backups
0 * * * * cd /path/to/project && node scripts/git-backup-manager.mjs backup
```

### Monitoring Backups
- **Logs**: `logs/git-backup.log`
- **Status**: `npm run backup:status`
- **History**: `npm run backup:git-list`

## 🔄 Restoration Process

### What Gets Restored
✅ **Preserved:**
- User accounts (usernames, emails, password hashes)
- User roles and permissions
- Premium subscriptions and license keys
- Keywords and search configurations
- Telegram bot configurations
- API keys and settings
- All historical data (alerts, logs, etc.)

⚠️ **Requires Re-authentication:**
- Users need to log in again (sessions are not preserved)
- This is normal and secure behavior after restoration

### Restoration Steps
1. **Automatic Backup**: Current database is backed up before restore
2. **File Replacement**: Selected backup replaces current database
3. **Verification**: Restore success is verified
4. **User Notification**: Users need to log in again

## 🌐 Remote Storage Setup

### GitHub Setup
1. Create a new private repository on GitHub
2. Add it as remote:
```bash
BACKUP_REPO_URL=git@github.com:username/watcher-backups.git npm run backup:git-create
```

### GitLab Setup
1. Create a new private project on GitLab
2. Add it as remote:
```bash
BACKUP_REPO_URL=git@gitlab.com:username/watcher-backups.git npm run backup:git-create
```

### SSH Key Setup
```bash
# Generate SSH key for backups
ssh-keygen -t ed25519 -C "watcher-backups@yourdomain.com" -f ~/.ssh/watcher_backups

# Add to your Git provider (GitHub/GitLab)
cat ~/.ssh/watcher_backups.pub

# Configure SSH
echo "Host github.com
  HostName github.com
  User git
  IdentityFile ~/.ssh/watcher_backups" >> ~/.ssh/config
```

## 🚨 Disaster Recovery

### Complete System Recovery
1. **Restore Application**: Deploy application code
2. **Restore Database**: Use latest backup
3. **Verify Configuration**: Check environment variables
4. **Test System**: Verify functionality
5. **Notify Users**: Inform about re-authentication requirement

### Backup Verification
```bash
# Test backup integrity
npm run backup:git-list

# Verify recent backups exist
ls -la git-backups/database-backups/

# Check Git history
cd git-backups && git log --oneline -10
```

## 📊 Backup Statistics

### What's Included in Backups
- **Database Size**: Typically 1-50 MB depending on usage
- **Tables**: All application tables (users, keywords, alerts, etc.)
- **Indexes**: Database indexes for performance
- **Metadata**: Backup creation time, size, system info

### Storage Requirements
- **Local Storage**: ~50 backups × average size
- **Remote Storage**: Full Git history (compressed)
- **Retention**: Configurable cleanup of old backups

## 🔧 Troubleshooting

### Common Issues

#### Git Repository Not Found
```bash
# Re-run setup
npm run backup:git-setup
```

#### Permission Denied (SSH)
```bash
# Check SSH key
ssh -T git@github.com

# Fix permissions
chmod 600 ~/.ssh/watcher_backups
```

#### Backup Failed
```bash
# Check logs
tail -f logs/git-backup.log

# Verify disk space
df -h

# Check database file
ls -la data.db
```

#### Restore Failed
```bash
# Verify backup file exists
npm run backup:git-list

# Check database permissions
ls -la data.db

# Manual restore
cp git-backups/database-backups/latest.db data.db
```

### Getting Help
1. **Check Logs**: `logs/git-backup.log`
2. **Verify Configuration**: `.env.backup`
3. **Test Components**: Individual backup commands
4. **Check System**: Disk space, permissions, Git status

## 🔐 Security Considerations

### Backup Security
- **Private Repositories**: Use private Git repositories
- **SSH Keys**: Use dedicated SSH keys for backups
- **Access Control**: Limit access to backup repositories
- **Encryption**: Consider encrypted repositories for sensitive data

### Data Protection
- **Password Hashes**: Safely stored (bcrypt)
- **API Keys**: Included in backups (secure your backup repo)
- **User Data**: All user data is preserved and restored
- **Session Security**: Sessions expire after restore (security feature)

---

## 📝 Summary

The WATCHER backup system provides:
- ✅ **Complete Data Protection**: All user access and settings preserved
- ✅ **Version Control**: Git-based backup history
- ✅ **Remote Storage**: Off-site backup capability
- ✅ **Automated Scheduling**: Set-and-forget backups
- ✅ **Easy Restoration**: Interactive restore process
- ✅ **Multiple Formats**: SQLite + JSON exports
- ✅ **Comprehensive Logging**: Full audit trail

Users maintain complete access after restoration - they just need to log in again, which is the secure and expected behavior for any web application after a database restore.

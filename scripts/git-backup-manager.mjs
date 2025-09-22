#!/usr/bin/env node

/**
 * Git-Based Backup Manager
 * Enhanced backup system with Git version control and remote storage
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn, exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const PROJECT_ROOT = path.dirname(__dirname);
const DB_FILE = process.env.SQLITE_FILE || path.join(PROJECT_ROOT, 'data.db');
const BACKUP_REPO_DIR = process.env.BACKUP_REPO_DIR || path.join(PROJECT_ROOT, 'git-backups');
const REMOTE_REPO_URL = process.env.BACKUP_REPO_URL || null; // Set this to your Git repo URL
const MAX_LOCAL_BACKUPS = parseInt(process.env.MAX_LOCAL_BACKUPS || '50');

// Colors for output
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m'
};

function colorLog(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function generateTimestamp() {
  return new Date().toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .split('.')[0];
}

async function runCommand(command, cwd = PROJECT_ROOT) {
  try {
    const { stdout, stderr } = await execAsync(command, { cwd });
    return { success: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (error) {
    return { success: false, error: error.message, stdout: '', stderr: error.stderr || '' };
  }
}

async function initializeBackupRepo() {
  colorLog('🔧 Initializing Git backup repository...', 'blue');
  
  // Create backup directory
  if (!fs.existsSync(BACKUP_REPO_DIR)) {
    fs.mkdirSync(BACKUP_REPO_DIR, { recursive: true });
  }
  
  // Initialize Git repo if not exists
  const gitDir = path.join(BACKUP_REPO_DIR, '.git');
  if (!fs.existsSync(gitDir)) {
    const initResult = await runCommand('git init', BACKUP_REPO_DIR);
    if (!initResult.success) {
      throw new Error(`Failed to initialize Git repo: ${initResult.error}`);
    }
    colorLog('✅ Git repository initialized', 'green');
  }
  
  // Create .gitignore if not exists
  const gitignorePath = path.join(BACKUP_REPO_DIR, '.gitignore');
  if (!fs.existsSync(gitignorePath)) {
    const gitignoreContent = `# Ignore temporary files
*.tmp
*.log
.DS_Store
Thumbs.db

# Keep backup files
!*.db
!*.json
!*.sql
`;
    fs.writeFileSync(gitignorePath, gitignoreContent);
    colorLog('✅ Created .gitignore', 'green');
  }
  
  // Set up remote if provided
  if (REMOTE_REPO_URL) {
    const remoteResult = await runCommand('git remote get-url origin', BACKUP_REPO_DIR);
    if (!remoteResult.success) {
      const addRemoteResult = await runCommand(`git remote add origin ${REMOTE_REPO_URL}`, BACKUP_REPO_DIR);
      if (addRemoteResult.success) {
        colorLog('✅ Remote repository configured', 'green');
      } else {
        colorLog('⚠️ Warning: Could not add remote repository', 'yellow');
      }
    }
  }
  
  // Create README if not exists
  const readmePath = path.join(BACKUP_REPO_DIR, 'README.md');
  if (!fs.existsSync(readmePath)) {
    const readmeContent = `# WATCHER - Database Backups

This repository contains automated database backups for the WATCHER eBay Alert Sniper application.

## Backup Structure

- \`database-backups/\` - SQLite database files
- \`json-exports/\` - JSON exports of database contents
- \`metadata/\` - Backup metadata and logs

## Backup Schedule

Backups are created automatically and include:
- Complete database snapshots
- JSON exports for easy inspection
- Metadata with backup statistics
- Version control history

## Restoration

To restore from a backup:
1. Copy the desired .db file to your application directory
2. Restart the application
3. Users will need to log in again (normal behavior)

Last updated: ${new Date().toISOString()}
`;
    fs.writeFileSync(readmePath, readmeContent);
  }
}

async function createDatabaseBackup() {
  const timestamp = generateTimestamp();
  
  // Create directory structure
  const dbBackupDir = path.join(BACKUP_REPO_DIR, 'database-backups');
  const jsonExportDir = path.join(BACKUP_REPO_DIR, 'json-exports');
  const metadataDir = path.join(BACKUP_REPO_DIR, 'metadata');
  
  [dbBackupDir, jsonExportDir, metadataDir].forEach(dir => {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  });
  
  // 1. Create SQLite database backup
  colorLog('📦 Creating database backup...', 'blue');
  const dbBackupFile = path.join(dbBackupDir, `watcher_backup_${timestamp}.db`);
  
  if (fs.existsSync(DB_FILE)) {
    fs.copyFileSync(DB_FILE, dbBackupFile);
    const dbStats = fs.statSync(dbBackupFile);
    const dbSizeMB = (dbStats.size / (1024 * 1024)).toFixed(2);
    colorLog(`✅ Database backup created: ${dbSizeMB} MB`, 'green');
  } else {
    throw new Error(`Database file not found: ${DB_FILE}`);
  }
  
  // 2. Create JSON export (using existing backup system)
  colorLog('📄 Creating JSON export...', 'blue');
  const jsonBackupFile = path.join(jsonExportDir, `watcher_export_${timestamp}.json`);
  
  try {
    // Use the existing backup system to create JSON export
    const backupResult = await runCommand(`node scripts/backup-db.mjs create-json`, PROJECT_ROOT);
    if (backupResult.success) {
      // Find the created JSON file and move it to our backup repo
      const tempJsonFile = path.join(PROJECT_ROOT, 'backups', `ebay-alerts-backup-${timestamp}.json`);
      if (fs.existsSync(tempJsonFile)) {
        fs.copyFileSync(tempJsonFile, jsonBackupFile);
        colorLog('✅ JSON export created', 'green');
      }
    }
  } catch (error) {
    colorLog('⚠️ Warning: Could not create JSON export', 'yellow');
  }
  
  // 3. Create metadata file
  const metadata = {
    timestamp: new Date().toISOString(),
    backup_type: 'automated',
    files: {
      database: path.basename(dbBackupFile),
      json_export: fs.existsSync(jsonBackupFile) ? path.basename(jsonBackupFile) : null
    },
    database_stats: {
      size_bytes: fs.statSync(dbBackupFile).size,
      size_mb: (fs.statSync(dbBackupFile).size / (1024 * 1024)).toFixed(2),
      file_path: DB_FILE
    },
    system_info: {
      node_version: process.version,
      platform: process.platform,
      hostname: process.env.HOSTNAME || 'unknown'
    }
  };
  
  const metadataFile = path.join(metadataDir, `backup_${timestamp}.json`);
  fs.writeFileSync(metadataFile, JSON.stringify(metadata, null, 2));
  colorLog('✅ Metadata created', 'green');
  
  return { timestamp, dbBackupFile, jsonBackupFile, metadataFile, metadata };
}

async function commitAndPushBackup(backupInfo) {
  colorLog('📝 Committing backup to Git...', 'blue');
  
  // Add all files
  const addResult = await runCommand('git add .', BACKUP_REPO_DIR);
  if (!addResult.success) {
    throw new Error(`Failed to add files: ${addResult.error}`);
  }
  
  // Create commit message
  const commitMessage = `Automated backup - ${backupInfo.timestamp}

Database size: ${backupInfo.metadata.database_stats.size_mb} MB
Files: ${Object.values(backupInfo.metadata.files).filter(Boolean).length}
Platform: ${backupInfo.metadata.system_info.platform}`;
  
  // Commit
  const commitResult = await runCommand(`git commit -m "${commitMessage}"`, BACKUP_REPO_DIR);
  if (!commitResult.success) {
    if (commitResult.stderr.includes('nothing to commit')) {
      colorLog('ℹ️ No changes to commit', 'blue');
      return { committed: false, pushed: false };
    }
    throw new Error(`Failed to commit: ${commitResult.error}`);
  }
  
  colorLog('✅ Backup committed to Git', 'green');
  
  // Push to remote if configured
  let pushed = false;
  if (REMOTE_REPO_URL) {
    colorLog('🚀 Pushing to remote repository...', 'blue');
    const pushResult = await runCommand('git push origin main', BACKUP_REPO_DIR);
    if (pushResult.success) {
      colorLog('✅ Backup pushed to remote repository', 'green');
      pushed = true;
    } else {
      colorLog('⚠️ Warning: Could not push to remote repository', 'yellow');
      colorLog(`Error: ${pushResult.stderr}`, 'yellow');
    }
  }
  
  return { committed: true, pushed };
}

async function cleanupOldBackups() {
  colorLog('🧹 Cleaning up old backups...', 'blue');
  
  const dbBackupDir = path.join(BACKUP_REPO_DIR, 'database-backups');
  const jsonExportDir = path.join(BACKUP_REPO_DIR, 'json-exports');
  const metadataDir = path.join(BACKUP_REPO_DIR, 'metadata');
  
  for (const dir of [dbBackupDir, jsonExportDir, metadataDir]) {
    if (!fs.existsSync(dir)) continue;
    
    const files = fs.readdirSync(dir)
      .map(file => ({
        name: file,
        path: path.join(dir, file),
        mtime: fs.statSync(path.join(dir, file)).mtime
      }))
      .sort((a, b) => b.mtime - a.mtime);
    
    if (files.length > MAX_LOCAL_BACKUPS) {
      const filesToDelete = files.slice(MAX_LOCAL_BACKUPS);
      
      for (const file of filesToDelete) {
        fs.unlinkSync(file.path);
        colorLog(`🗑️ Deleted old backup: ${file.name}`, 'yellow');
      }
    }
  }
}

async function listBackups() {
  colorLog('📋 Git Backup History', 'blue');
  console.log('');
  
  if (!fs.existsSync(BACKUP_REPO_DIR)) {
    colorLog('❌ No Git backup repository found', 'red');
    return;
  }
  
  // Show Git log
  const logResult = await runCommand('git log --oneline -10', BACKUP_REPO_DIR);
  if (logResult.success && logResult.stdout) {
    colorLog('Recent commits:', 'cyan');
    console.log(logResult.stdout);
    console.log('');
  }
  
  // Show backup files
  const dbBackupDir = path.join(BACKUP_REPO_DIR, 'database-backups');
  if (fs.existsSync(dbBackupDir)) {
    const files = fs.readdirSync(dbBackupDir)
      .filter(file => file.endsWith('.db'))
      .map(file => {
        const filePath = path.join(dbBackupDir, file);
        const stats = fs.statSync(filePath);
        return {
          name: file,
          size: (stats.size / (1024 * 1024)).toFixed(2) + ' MB',
          created: stats.mtime.toISOString().split('T')[0] + ' ' + 
                   stats.mtime.toISOString().split('T')[1].split('.')[0]
        };
      })
      .sort((a, b) => b.created.localeCompare(a.created))
      .slice(0, 10);
    
    if (files.length > 0) {
      colorLog('Recent database backups:', 'cyan');
      files.forEach((file, index) => {
        console.log(`${index + 1}. ${file.name}`);
        console.log(`   📊 Size: ${file.size}`);
        console.log(`   🕐 Created: ${file.created}`);
        console.log('');
      });
    }
  }
}

async function createFullBackup() {
  try {
    colorLog('🚀 Starting Git-based backup process...', 'blue');
    console.log('');
    
    // Initialize repo if needed
    await initializeBackupRepo();
    
    // Create backup
    const backupInfo = await createDatabaseBackup();
    
    // Commit and push
    const gitResult = await commitAndPushBackup(backupInfo);
    
    // Cleanup old backups
    await cleanupOldBackups();
    
    console.log('');
    colorLog('✅ Git backup completed successfully!', 'green');
    colorLog(`📦 Database backup: ${backupInfo.metadata.database_stats.size_mb} MB`, 'green');
    colorLog(`📝 Committed: ${gitResult.committed ? 'Yes' : 'No'}`, 'green');
    colorLog(`🚀 Pushed to remote: ${gitResult.pushed ? 'Yes' : 'No'}`, 'green');
    
    if (REMOTE_REPO_URL && gitResult.pushed) {
      colorLog(`🌐 Remote repository: ${REMOTE_REPO_URL}`, 'cyan');
    }
    
  } catch (error) {
    colorLog(`❌ Backup failed: ${error.message}`, 'red');
    process.exit(1);
  }
}

async function setupGitBackup() {
  colorLog('🔧 Git Backup Setup', 'blue');
  console.log('');
  
  // Check if Git is installed
  const gitCheck = await runCommand('git --version');
  if (!gitCheck.success) {
    colorLog('❌ Git is not installed or not in PATH', 'red');
    process.exit(1);
  }
  
  colorLog(`✅ Git found: ${gitCheck.stdout}`, 'green');
  
  // Initialize backup repo
  await initializeBackupRepo();
  
  // Create initial backup
  colorLog('Creating initial backup...', 'blue');
  await createFullBackup();
  
  colorLog('', 'reset');
  colorLog('✅ Git backup system is now set up!', 'green');
  console.log('');
  colorLog('Next steps:', 'cyan');
  console.log('1. Set up a remote Git repository (GitHub, GitLab, etc.)');
  console.log('2. Set environment variable: BACKUP_REPO_URL=your-repo-url');
  console.log('3. Schedule automatic backups with cron');
  console.log('');
  colorLog('Example cron job (daily at 2 AM):', 'yellow');
  console.log('0 2 * * * cd /path/to/your/project && node scripts/git-backup-manager.mjs backup');
}

// Command line interface
const command = process.argv[2];

switch (command) {
  case 'setup':
    setupGitBackup();
    break;
  case 'backup':
    createFullBackup();
    break;
  case 'list':
    listBackups();
    break;
  case 'init':
    initializeBackupRepo();
    break;
  default:
    console.log('🔄 Git Backup Manager');
    console.log('');
    console.log('Commands:');
    console.log('  setup   - Initialize Git backup system and create first backup');
    console.log('  backup  - Create new backup and commit to Git');
    console.log('  list    - Show backup history');
    console.log('  init    - Initialize Git repository only');
    console.log('');
    console.log('Environment Variables:');
    console.log('  BACKUP_REPO_URL       - Remote Git repository URL');
    console.log('  BACKUP_REPO_DIR       - Local backup directory (default: ./git-backups)');
    console.log('  MAX_LOCAL_BACKUPS     - Maximum local backups to keep (default: 50)');
    console.log('  SQLITE_FILE           - Database file path (default: ./data.db)');
    console.log('');
    console.log('Examples:');
    console.log('  node git-backup-manager.mjs setup');
    console.log('  node git-backup-manager.mjs backup');
    console.log('  BACKUP_REPO_URL=git@github.com:user/backups.git node git-backup-manager.mjs backup');
    break;
}

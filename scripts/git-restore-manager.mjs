#!/usr/bin/env node

/**
 * Git-Based Restore Manager
 * Restore database from Git backup history
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';
import { promisify } from 'util';
import readline from 'readline';

const execAsync = promisify(exec);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const PROJECT_ROOT = path.dirname(__dirname);
const DB_FILE = process.env.SQLITE_FILE || path.join(PROJECT_ROOT, 'data.db');
const BACKUP_REPO_DIR = process.env.BACKUP_REPO_DIR || path.join(PROJECT_ROOT, 'git-backups');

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

function createInterface() {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
}

function askQuestion(rl, question) {
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      resolve(answer);
    });
  });
}

async function runCommand(command, cwd = BACKUP_REPO_DIR) {
  try {
    const { stdout, stderr } = await execAsync(command, { cwd });
    return { success: true, stdout: stdout.trim(), stderr: stderr.trim() };
  } catch (error) {
    return { success: false, error: error.message, stdout: '', stderr: error.stderr || '' };
  }
}

async function getGitBackupHistory() {
  if (!fs.existsSync(BACKUP_REPO_DIR)) {
    throw new Error('Git backup repository not found. Run setup first.');
  }
  
  // Get commit history with backup information
  const logResult = await runCommand('git log --oneline --grep="Automated backup" -20');
  if (!logResult.success) {
    throw new Error(`Failed to get Git history: ${logResult.error}`);
  }
  
  const commits = logResult.stdout.split('\n')
    .filter(line => line.trim())
    .map(line => {
      const [hash, ...messageParts] = line.split(' ');
      const message = messageParts.join(' ');
      const timestamp = message.match(/Automated backup - (.+)/)?.[1] || 'Unknown';
      return { hash, message, timestamp };
    });
  
  return commits;
}

async function getAvailableBackupFiles(commitHash = null) {
  const dbBackupDir = path.join(BACKUP_REPO_DIR, 'database-backups');
  
  if (commitHash) {
    // Get files from specific commit
    const result = await runCommand(`git show ${commitHash}:database-backups --name-only`);
    if (result.success) {
      return result.stdout.split('\n').filter(line => line.endsWith('.db'));
    }
  }
  
  // Get current files
  if (fs.existsSync(dbBackupDir)) {
    return fs.readdirSync(dbBackupDir)
      .filter(file => file.endsWith('.db'))
      .sort((a, b) => {
        const aTime = fs.statSync(path.join(dbBackupDir, a)).mtime;
        const bTime = fs.statSync(path.join(dbBackupDir, b)).mtime;
        return bTime - aTime;
      });
  }
  
  return [];
}

async function selectBackupFromHistory() {
  colorLog('📋 Git Backup History', 'blue');
  console.log('');
  
  const commits = await getGitBackupHistory();
  if (commits.length === 0) {
    throw new Error('No backup commits found in Git history');
  }
  
  commits.forEach((commit, index) => {
    console.log(`${index + 1}. ${commit.timestamp}`);
    console.log(`   🔗 ${commit.hash.substring(0, 8)} - ${commit.message.substring(0, 80)}`);
    console.log('');
  });
  
  const rl = createInterface();
  const selection = await askQuestion(rl, `Select backup to restore (1-${commits.length}) or 'q' to quit: `);
  
  if (selection.toLowerCase() === 'q') {
    rl.close();
    process.exit(0);
  }
  
  const selectedIndex = parseInt(selection) - 1;
  if (isNaN(selectedIndex) || selectedIndex < 0 || selectedIndex >= commits.length) {
    rl.close();
    throw new Error('Invalid selection');
  }
  
  const selectedCommit = commits[selectedIndex];
  
  // Get available backup files for this commit
  const backupFiles = await getAvailableBackupFiles(selectedCommit.hash);
  if (backupFiles.length === 0) {
    rl.close();
    throw new Error('No backup files found for selected commit');
  }
  
  // If multiple files, let user choose
  let selectedFile = backupFiles[0];
  if (backupFiles.length > 1) {
    console.log('');
    colorLog('Available backup files:', 'cyan');
    backupFiles.forEach((file, index) => {
      console.log(`${index + 1}. ${file}`);
    });
    
    const fileSelection = await askQuestion(rl, `Select file (1-${backupFiles.length}): `);
    const fileIndex = parseInt(fileSelection) - 1;
    if (isNaN(fileIndex) || fileIndex < 0 || fileIndex >= backupFiles.length) {
      rl.close();
      throw new Error('Invalid file selection');
    }
    selectedFile = backupFiles[fileIndex];
  }
  
  rl.close();
  return { commit: selectedCommit, file: selectedFile };
}

async function restoreFromGitCommit(commitHash, filename) {
  colorLog('🔄 Restoring from Git backup...', 'blue');
  
  // Create temporary file to extract backup
  const tempDir = path.join(PROJECT_ROOT, 'temp-restore');
  if (!fs.existsSync(tempDir)) {
    fs.mkdirSync(tempDir, { recursive: true });
  }
  
  const tempFile = path.join(tempDir, filename);
  
  try {
    // Extract file from Git commit
    const extractResult = await runCommand(`git show ${commitHash}:database-backups/${filename} > "${tempFile}"`);
    if (!extractResult.success) {
      throw new Error(`Failed to extract backup file: ${extractResult.error}`);
    }
    
    // Verify extracted file
    if (!fs.existsSync(tempFile)) {
      throw new Error('Failed to extract backup file');
    }
    
    const stats = fs.statSync(tempFile);
    if (stats.size === 0) {
      throw new Error('Extracted backup file is empty');
    }
    
    colorLog(`✅ Backup extracted: ${(stats.size / (1024 * 1024)).toFixed(2)} MB`, 'green');
    
    // Create backup of current database if it exists
    if (fs.existsSync(DB_FILE)) {
      const timestamp = new Date().toISOString()
        .replace(/[:.]/g, '-')
        .replace('T', '_')
        .split('.')[0];
      
      const currentBackupPath = `${DB_FILE}.pre-restore-${timestamp}`;
      fs.copyFileSync(DB_FILE, currentBackupPath);
      colorLog(`💾 Current database backed up to: ${path.basename(currentBackupPath)}`, 'yellow');
    }
    
    // Restore database
    fs.copyFileSync(tempFile, DB_FILE);
    
    const restoredStats = fs.statSync(DB_FILE);
    colorLog(`✅ Database restored successfully!`, 'green');
    colorLog(`📄 Database file: ${DB_FILE}`, 'green');
    colorLog(`📊 Size: ${(restoredStats.size / (1024 * 1024)).toFixed(2)} MB`, 'green');
    
  } finally {
    // Cleanup temp file
    if (fs.existsSync(tempFile)) {
      fs.unlinkSync(tempFile);
    }
    if (fs.existsSync(tempDir)) {
      fs.rmdirSync(tempDir);
    }
  }
}

async function listGitBackups() {
  try {
    colorLog('📋 Git Backup Repository Status', 'blue');
    console.log('');
    
    if (!fs.existsSync(BACKUP_REPO_DIR)) {
      colorLog('❌ Git backup repository not found', 'red');
      colorLog('Run: npm run backup:git-setup', 'yellow');
      return;
    }
    
    // Show repository info
    const statusResult = await runCommand('git status --porcelain');
    const logResult = await runCommand('git log --oneline -5');
    const remoteResult = await runCommand('git remote get-url origin');
    
    if (remoteResult.success) {
      colorLog(`🌐 Remote repository: ${remoteResult.stdout}`, 'cyan');
    } else {
      colorLog('📁 Local repository only', 'yellow');
    }
    
    if (statusResult.success && statusResult.stdout) {
      colorLog('⚠️ Uncommitted changes detected', 'yellow');
    } else {
      colorLog('✅ Repository is clean', 'green');
    }
    
    console.log('');
    
    if (logResult.success && logResult.stdout) {
      colorLog('Recent commits:', 'cyan');
      console.log(logResult.stdout);
    }
    
    console.log('');
    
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
        colorLog('Recent backup files:', 'cyan');
        files.forEach((file, index) => {
          console.log(`${index + 1}. ${file.name}`);
          console.log(`   📊 Size: ${file.size}`);
          console.log(`   🕐 Created: ${file.created}`);
          console.log('');
        });
      } else {
        colorLog('No backup files found', 'yellow');
      }
    }
    
  } catch (error) {
    colorLog(`❌ Error: ${error.message}`, 'red');
  }
}

async function interactiveRestore() {
  try {
    colorLog('🔄 Git Backup Restore', 'blue');
    console.log('');
    
    const selection = await selectBackupFromHistory();
    
    console.log('');
    colorLog('⚠️  WARNING: This will replace your current database!', 'yellow');
    colorLog(`📦 Backup: ${selection.file}`, 'yellow');
    colorLog(`🔗 Commit: ${selection.commit.hash} - ${selection.commit.timestamp}`, 'yellow');
    console.log('');
    
    const rl = createInterface();
    const confirm = await askQuestion(rl, 'Are you sure you want to continue? (yes/no): ');
    rl.close();
    
    if (confirm.toLowerCase() !== 'yes') {
      colorLog('👋 Restore cancelled', 'yellow');
      process.exit(0);
    }
    
    await restoreFromGitCommit(selection.commit.hash, selection.file);
    
    console.log('');
    colorLog('🎉 Restore completed successfully!', 'green');
    colorLog('ℹ️  Users will need to log in again (normal after restore)', 'blue');
    
  } catch (error) {
    colorLog(`❌ Restore failed: ${error.message}`, 'red');
    process.exit(1);
  }
}

// Command line interface
const command = process.argv[2];

switch (command) {
  case 'interactive':
    interactiveRestore();
    break;
  case 'list':
    listGitBackups();
    break;
  default:
    console.log('🔄 Git Restore Manager');
    console.log('');
    console.log('Commands:');
    console.log('  interactive  - Interactive restore from Git history');
    console.log('  list         - Show Git backup repository status');
    console.log('');
    console.log('Environment Variables:');
    console.log('  BACKUP_REPO_DIR  - Git backup directory (default: ./git-backups)');
    console.log('  SQLITE_FILE      - Database file path (default: ./data.db)');
    console.log('');
    console.log('Examples:');
    console.log('  node git-restore-manager.mjs interactive');
    console.log('  node git-restore-manager.mjs list');
    break;
}

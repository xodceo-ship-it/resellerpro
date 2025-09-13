#!/usr/bin/env node

/**
 * Live Backup Manager
 * Enhanced backup manager for downloading entire database from live site
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const LIVE_SITE_URL = process.env.LIVE_SITE_URL || 'https://your-live-site.com';
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(__dirname, '..', 'live-backups');
const MAX_BACKUPS = parseInt(process.env.MAX_BACKUPS || '20');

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

function createBackupDirectory() {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    colorLog(`📁 Created backup directory: ${BACKUP_DIR}`, 'blue');
  }
}

async function downloadFromLiveSite() {
  try {
    colorLog('🌐 Downloading database from live site...', 'blue');
    
    const timestamp = new Date().toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .split('.')[0];
    
    const filename = `live-backup-${timestamp}.json`;
    const filepath = path.join(BACKUP_DIR, filename);
    
    // Use curl to download the backup
    const curlCommand = `curl -s -o "${filepath}" "${LIVE_SITE_URL}/admin/backup/download"`;
    
    return new Promise((resolve, reject) => {
      const process = spawn('sh', ['-c', curlCommand], { stdio: 'pipe' });
      
      let errorOutput = '';
      process.stderr.on('data', (data) => {
        errorOutput += data.toString();
      });
      
      process.on('close', (code) => {
        if (code === 0) {
          const stats = fs.statSync(filepath);
          const fileSizeMB = (stats.size / (1024 * 1024)).toFixed(2);
          
          colorLog(`✅ Downloaded live database backup!`, 'green');
          colorLog(`📄 File: ${filename}`, 'cyan');
          colorLog(`📊 Size: ${fileSizeMB} MB`, 'cyan');
          colorLog(`🕐 Created: ${new Date().toISOString()}`, 'cyan');
          
          resolve(filepath);
        } else {
          colorLog(`❌ Download failed (exit code: ${code})`, 'red');
          if (errorOutput) {
            colorLog(`Error: ${errorOutput}`, 'red');
          }
          reject(new Error(`Download failed with exit code ${code}`));
        }
      });
    });
    
  } catch (error) {
    colorLog(`❌ Download error: ${error.message}`, 'red');
    throw error;
  }
}

async function downloadDatabaseFile() {
  try {
    colorLog('🗄️ Downloading raw database file...', 'blue');
    
    const timestamp = new Date().toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .split('.')[0];
    
    const filename = `live-database-${timestamp}.db`;
    const filepath = path.join(BACKUP_DIR, filename);
    
    // This would require a new endpoint on the live site to serve the raw .db file
    colorLog('⚠️ Raw database download requires a new endpoint on live site', 'yellow');
    colorLog('💡 Use JSON export instead: node live-backup-manager.mjs download-json', 'yellow');
    
    return null;
    
  } catch (error) {
    colorLog(`❌ Database file download error: ${error.message}`, 'red');
    throw error;
  }
}

function listBackups() {
  try {
    if (!fs.existsSync(BACKUP_DIR)) {
      colorLog('📂 No backup directory found', 'yellow');
      return;
    }

    const files = fs.readdirSync(BACKUP_DIR)
      .filter(file => file.startsWith('live-backup-') && file.endsWith('.json'))
      .map(file => {
        const filePath = path.join(BACKUP_DIR, file);
        const stats = fs.statSync(filePath);
        return {
          name: file,
          size: (stats.size / (1024 * 1024)).toFixed(2) + ' MB',
          created: stats.mtime.toISOString().split('T')[0] + ' ' + 
                   stats.mtime.toISOString().split('T')[1].split('.')[0]
        };
      })
      .sort((a, b) => b.created.localeCompare(a.created));

    if (files.length === 0) {
      colorLog('📂 No live backups found', 'yellow');
      return;
    }

    colorLog(`📋 Found ${files.length} live backup(s):`, 'blue');
    console.log('');
    files.forEach((file, index) => {
      colorLog(`${index + 1}. ${file.name}`, 'cyan');
      colorLog(`   📊 Size: ${file.size}`, 'white');
      colorLog(`   🕐 Created: ${file.created}`, 'white');
      console.log('');
    });
  } catch (error) {
    colorLog(`❌ Error listing backups: ${error.message}`, 'red');
  }
}

async function restoreFromBackup(backupName) {
  try {
    if (!backupName) {
      colorLog('❌ Please specify a backup name', 'red');
      colorLog('Usage: node live-backup-manager.mjs restore <backup-name>', 'yellow');
      return;
    }

    const backupPath = path.join(BACKUP_DIR, backupName);
    
    if (!fs.existsSync(backupPath)) {
      colorLog(`❌ Backup file not found: ${backupName}`, 'red');
      return;
    }

    colorLog(`🔄 Restoring from backup: ${backupName}`, 'blue');
    
    // Read the backup file
    const backupData = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    
    if (!backupData || !backupData.data) {
      colorLog('❌ Invalid backup file format', 'red');
      return;
    }

    // Create a restore script
    const restoreScript = `
import Database from "better-sqlite3";
import fs from 'fs';

const db = new Database('data.db');

try {
  console.log('🔄 Starting database restore...');
  
  // Begin transaction
  db.exec('BEGIN TRANSACTION');
  
  let totalRestored = 0;
  
  for (const [tableName, rows] of Object.entries(${JSON.stringify(backupData.data)})) {
    if (!Array.isArray(rows) || rows.length === 0) continue;
    
    try {
      // Clear existing data
      db.exec(\`DELETE FROM \${tableName}\`);
      
      // Insert backup data
      if (rows.length > 0) {
        const columns = Object.keys(rows[0]);
        const placeholders = columns.map(() => '?').join(', ');
        const insertSql = \`INSERT INTO \${tableName} (\${columns.join(', ')}) VALUES (\${placeholders})\`;
        const insert = db.prepare(insertSql);
        
        for (const row of rows) {
          insert.run(...columns.map(col => row[col]));
        }
        
        totalRestored += rows.length;
        console.log(\`✅ Restored \${tableName}: \${rows.length} records\`);
      }
    } catch (error) {
      console.error(\`❌ Error restoring \${tableName}:\`, error.message);
    }
  }
  
  // Commit transaction
  db.exec('COMMIT');
  
  console.log(\`✅ Database restore completed! \${totalRestored} records restored.\`);
  console.log(\`📅 Restored from backup: ${backupData.timestamp}\`);
  
} catch (error) {
  console.error('❌ Restore failed:', error.message);
  db.exec('ROLLBACK');
  process.exit(1);
} finally {
  db.close();
}
`;

    // Write restore script
    const restoreScriptPath = path.join(__dirname, '..', 'restore-from-live.mjs');
    fs.writeFileSync(restoreScriptPath, restoreScript);
    
    colorLog('📝 Created restore script: restore-from-live.mjs', 'green');
    colorLog('⚠️ Please review the script before running:', 'yellow');
    colorLog('   node restore-from-live.mjs', 'cyan');
    
  } catch (error) {
    colorLog(`❌ Restore preparation failed: ${error.message}`, 'red');
  }
}

function cleanupOldBackups() {
  try {
    if (!fs.existsSync(BACKUP_DIR)) return;

    const files = fs.readdirSync(BACKUP_DIR)
      .filter(file => file.startsWith('live-backup-') && file.endsWith('.json'))
      .map(file => ({
        name: file,
        path: path.join(BACKUP_DIR, file),
        mtime: fs.statSync(path.join(BACKUP_DIR, file)).mtime
      }))
      .sort((a, b) => b.mtime - a.mtime);

    if (files.length > MAX_BACKUPS) {
      const filesToDelete = files.slice(MAX_BACKUPS);
      
      colorLog(`🧹 Cleaning up ${filesToDelete.length} old backup(s)...`, 'blue');
      
      filesToDelete.forEach(file => {
        fs.unlinkSync(file.path);
        colorLog(`🗑️  Deleted: ${file.name}`, 'yellow');
      });
    }
  } catch (error) {
    colorLog(`⚠️  Warning: Could not clean up old backups: ${error.message}`, 'yellow');
  }
}

function showHelp() {
  colorLog('🌐 Live Backup Manager', 'cyan');
  console.log('');
  colorLog('Usage: node live-backup-manager.mjs [COMMAND]', 'white');
  console.log('');
  colorLog('Commands:', 'white');
  colorLog('  download-json    Download JSON backup from live site', 'green');
  colorLog('  download-db      Download raw database file (requires new endpoint)', 'green');
  colorLog('  list             List all downloaded backups', 'blue');
  colorLog('  restore <name>   Create restore script from backup', 'yellow');
  colorLog('  cleanup          Clean up old backups', 'magenta');
  colorLog('  help             Show this help message', 'white');
  console.log('');
  colorLog('Environment variables:', 'white');
  colorLog('  LIVE_SITE_URL    - URL of your live site (default: https://your-live-site.com)', 'cyan');
  colorLog('  BACKUP_DIR       - Local backup directory (default: ../live-backups)', 'cyan');
  colorLog('  MAX_BACKUPS      - Maximum backups to keep (default: 20)', 'cyan');
  console.log('');
  colorLog('Examples:', 'white');
  colorLog('  LIVE_SITE_URL=https://my-site.railway.app node live-backup-manager.mjs download-json', 'cyan');
  colorLog('  node live-backup-manager.mjs list', 'cyan');
  colorLog('  node live-backup-manager.mjs restore live-backup-2024-01-15_10-30-00.json', 'cyan');
}

// Main script logic
const command = process.argv[2];

async function main() {
  createBackupDirectory();
  
  switch (command) {
    case 'download-json':
      try {
        await downloadFromLiveSite();
        cleanupOldBackups();
      } catch (error) {
        process.exit(1);
      }
      break;
      
    case 'download-db':
      try {
        await downloadDatabaseFile();
      } catch (error) {
        process.exit(1);
      }
      break;
      
    case 'list':
      listBackups();
      break;
      
    case 'restore':
      const backupName = process.argv[3];
      await restoreFromBackup(backupName);
      break;
      
    case 'cleanup':
      cleanupOldBackups();
      break;
      
    case 'help':
    default:
      showHelp();
      break;
  }
}

main().catch(error => {
  colorLog(`❌ Unexpected error: ${error.message}`, 'red');
  process.exit(1);
});


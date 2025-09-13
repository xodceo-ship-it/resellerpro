#!/usr/bin/env node

/**
 * Database Restore Script
 * Restores a SQLite database from backup
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import readline from 'readline';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const DB_FILE = process.env.SQLITE_FILE || path.join(__dirname, '..', 'data.db');
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups');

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

async function listAndSelectBackup() {
  try {
    if (!fs.existsSync(BACKUP_DIR)) {
      console.log('❌ No backup directory found');
      process.exit(1);
    }

    const files = fs.readdirSync(BACKUP_DIR)
      .filter(file => file.startsWith('data_backup_') && file.endsWith('.db'))
      .map(file => {
        const filePath = path.join(BACKUP_DIR, file);
        const stats = fs.statSync(filePath);
        return {
          name: file,
          path: filePath,
          size: (stats.size / (1024 * 1024)).toFixed(2) + ' MB',
          created: stats.mtime.toISOString().split('T')[0] + ' ' + 
                   stats.mtime.toISOString().split('T')[1].split('.')[0]
        };
      })
      .sort((a, b) => b.created.localeCompare(a.created));

    if (files.length === 0) {
      console.log('❌ No backup files found');
      process.exit(1);
    }

    console.log('📋 Available backups:');
    console.log('');
    files.forEach((file, index) => {
      console.log(`${index + 1}. ${file.name}`);
      console.log(`   📊 Size: ${file.size}`);
      console.log(`   🕐 Created: ${file.created}`);
      console.log('');
    });

    const rl = createInterface();
    
    const selection = await askQuestion(rl, `Select backup to restore (1-${files.length}) or 'q' to quit: `);
    
    if (selection.toLowerCase() === 'q') {
      console.log('👋 Restore cancelled');
      rl.close();
      process.exit(0);
    }

    const selectedIndex = parseInt(selection) - 1;
    
    if (isNaN(selectedIndex) || selectedIndex < 0 || selectedIndex >= files.length) {
      console.log('❌ Invalid selection');
      rl.close();
      process.exit(1);
    }

    const selectedBackup = files[selectedIndex];
    
    // Confirm restoration
    console.log(`\n⚠️  WARNING: This will replace your current database!`);
    console.log(`📄 Current database: ${DB_FILE}`);
    console.log(`💾 Backup to restore: ${selectedBackup.name}`);
    console.log(`📊 Backup size: ${selectedBackup.size}`);
    console.log(`🕐 Backup created: ${selectedBackup.created}`);
    
    const confirm = await askQuestion(rl, '\nAre you sure you want to continue? (yes/no): ');
    
    rl.close();
    
    if (confirm.toLowerCase() !== 'yes') {
      console.log('👋 Restore cancelled');
      process.exit(0);
    }

    return selectedBackup.path;
  } catch (error) {
    console.error(`❌ Error selecting backup:`, error.message);
    process.exit(1);
  }
}

async function restoreFromFile(backupPath) {
  try {
    // Verify backup file exists
    if (!fs.existsSync(backupPath)) {
      console.log(`❌ Backup file not found: ${backupPath}`);
      process.exit(1);
    }

    // Create a backup of current database if it exists
    if (fs.existsSync(DB_FILE)) {
      const timestamp = new Date().toISOString()
        .replace(/[:.]/g, '-')
        .replace('T', '_')
        .split('.')[0];
      
      const currentBackupPath = `${DB_FILE}.pre-restore-${timestamp}`;
      fs.copyFileSync(DB_FILE, currentBackupPath);
      console.log(`💾 Current database backed up to: ${currentBackupPath}`);
    }

    // Restore from backup
    fs.copyFileSync(backupPath, DB_FILE);
    
    // Verify restoration
    const stats = fs.statSync(DB_FILE);
    const fileSizeMB = (stats.size / (1024 * 1024)).toFixed(2);
    
    console.log(`✅ Database restored successfully!`);
    console.log(`💾 Restored from: ${backupPath}`);
    console.log(`📄 Database file: ${DB_FILE}`);
    console.log(`📊 Size: ${fileSizeMB} MB`);
    
  } catch (error) {
    console.error(`❌ Restore failed:`, error.message);
    process.exit(1);
  }
}

async function restoreFromSpecificFile(filePath) {
  const fullPath = path.resolve(filePath);
  
  if (!fs.existsSync(fullPath)) {
    console.log(`❌ File not found: ${fullPath}`);
    process.exit(1);
  }

  const rl = createInterface();
  
  console.log(`⚠️  WARNING: This will replace your current database!`);
  console.log(`📄 Current database: ${DB_FILE}`);
  console.log(`💾 Backup to restore: ${fullPath}`);
  
  const confirm = await askQuestion(rl, '\nAre you sure you want to continue? (yes/no): ');
  rl.close();
  
  if (confirm.toLowerCase() !== 'yes') {
    console.log('👋 Restore cancelled');
    process.exit(0);
  }

  await restoreFromFile(fullPath);
}

// Command line interface
const command = process.argv[2];

switch (command) {
  case 'interactive':
    (async () => {
      const backupPath = await listAndSelectBackup();
      await restoreFromFile(backupPath);
    })();
    break;
  case 'from':
    const filePath = process.argv[3];
    if (!filePath) {
      console.log('❌ Please specify a backup file path');
      console.log('Usage: node restore-db.mjs from <backup-file-path>');
      process.exit(1);
    }
    restoreFromSpecificFile(filePath);
    break;
  default:
    console.log('🔄 Database Restore Manager');
    console.log('');
    console.log('Usage:');
    console.log('  node restore-db.mjs interactive        - Select from available backups');
    console.log('  node restore-db.mjs from <file-path>   - Restore from specific file');
    console.log('');
    console.log('Environment variables:');
    console.log('  SQLITE_FILE   - Path to database file (default: ../data.db)');
    console.log('  BACKUP_DIR    - Backup directory (default: ../backups)');
    break;
}

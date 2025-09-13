#!/usr/bin/env node

/**
 * Database Backup Script
 * Creates a backup of the SQLite database with timestamp
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const DB_FILE = process.env.SQLITE_FILE || path.join(__dirname, '..', 'data.db');
const BACKUP_DIR = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups');
const MAX_BACKUPS = parseInt(process.env.MAX_BACKUPS || '10');

function createBackup() {
  try {
    // Ensure backup directory exists
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
      console.log(`📁 Created backup directory: ${BACKUP_DIR}`);
    }

    // Check if source database exists
    if (!fs.existsSync(DB_FILE)) {
      console.error(`❌ Database file not found: ${DB_FILE}`);
      process.exit(1);
    }

    // Generate timestamp for backup filename
    const timestamp = new Date().toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .split('.')[0];
    
    const backupFilename = `data_backup_${timestamp}.db`;
    const backupPath = path.join(BACKUP_DIR, backupFilename);

    // Copy database file
    fs.copyFileSync(DB_FILE, backupPath);
    
    // Get file size for confirmation
    const stats = fs.statSync(backupPath);
    const fileSizeMB = (stats.size / (1024 * 1024)).toFixed(2);
    
    console.log(`✅ Database backup created successfully!`);
    console.log(`📄 Source: ${DB_FILE}`);
    console.log(`💾 Backup: ${backupPath}`);
    console.log(`📊 Size: ${fileSizeMB} MB`);

    // Clean up old backups if we exceed the maximum
    cleanupOldBackups();

    return backupPath;
  } catch (error) {
    console.error(`❌ Backup failed:`, error.message);
    process.exit(1);
  }
}

function cleanupOldBackups() {
  try {
    // Get all backup files
    const files = fs.readdirSync(BACKUP_DIR)
      .filter(file => file.startsWith('data_backup_') && file.endsWith('.db'))
      .map(file => ({
        name: file,
        path: path.join(BACKUP_DIR, file),
        mtime: fs.statSync(path.join(BACKUP_DIR, file)).mtime
      }))
      .sort((a, b) => b.mtime - a.mtime); // Sort by modification time, newest first

    if (files.length > MAX_BACKUPS) {
      const filesToDelete = files.slice(MAX_BACKUPS);
      
      console.log(`🧹 Cleaning up ${filesToDelete.length} old backup(s)...`);
      
      filesToDelete.forEach(file => {
        fs.unlinkSync(file.path);
        console.log(`🗑️  Deleted: ${file.name}`);
      });
    }
  } catch (error) {
    console.error(`⚠️  Warning: Could not clean up old backups:`, error.message);
  }
}

function listBackups() {
  try {
    if (!fs.existsSync(BACKUP_DIR)) {
      console.log('📂 No backup directory found');
      return;
    }

    const files = fs.readdirSync(BACKUP_DIR)
      .filter(file => file.startsWith('data_backup_') && file.endsWith('.db'))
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
      console.log('📂 No backups found');
      return;
    }

    console.log(`📋 Found ${files.length} backup(s):`);
    console.log('');
    files.forEach((file, index) => {
      console.log(`${index + 1}. ${file.name}`);
      console.log(`   📊 Size: ${file.size}`);
      console.log(`   🕐 Created: ${file.created}`);
      console.log('');
    });
  } catch (error) {
    console.error(`❌ Error listing backups:`, error.message);
  }
}

// Command line interface
const command = process.argv[2];

switch (command) {
  case 'create':
    createBackup();
    break;
  case 'list':
    listBackups();
    break;
  default:
    console.log('📦 Database Backup Manager');
    console.log('');
    console.log('Usage:');
    console.log('  node backup-db.mjs create  - Create a new backup');
    console.log('  node backup-db.mjs list    - List existing backups');
    console.log('');
    console.log('Environment variables:');
    console.log('  SQLITE_FILE   - Path to database file (default: ../data.db)');
    console.log('  BACKUP_DIR    - Backup directory (default: ../backups)');
    console.log('  MAX_BACKUPS   - Maximum backups to keep (default: 10)');
    break;
}

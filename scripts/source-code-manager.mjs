#!/usr/bin/env node

/**
 * Source Code Manager
 * Manages source code archives and downloads
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const PROJECT_ROOT = path.join(__dirname, '..');
const ARCHIVE_DIR = path.join(PROJECT_ROOT, 'source-archives');
const MAX_ARCHIVES = parseInt(process.env.MAX_SOURCE_ARCHIVES || '5');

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

function createArchiveDirectory() {
  if (!fs.existsSync(ARCHIVE_DIR)) {
    fs.mkdirSync(ARCHIVE_DIR, { recursive: true });
    colorLog(`📁 Created archive directory: ${ARCHIVE_DIR}`, 'blue');
  }
}

function createSourceArchive() {
  try {
    createArchiveDirectory();
    
    const timestamp = new Date().toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .split('.')[0];
    
    const archiveName = `ebay-alerts-source-${timestamp}.tar.gz`;
    const archivePath = path.join(ARCHIVE_DIR, archiveName);
    
    colorLog('🔄 Creating source code archive...', 'blue');
    
    // Create tar archive excluding unnecessary files
    const tarProcess = spawn('tar', [
      '--exclude=node_modules',
      '--exclude=.git',
      '--exclude=dist',
      '--exclude=backups',
      '--exclude=versions',
      '--exclude=downloaded-code',
      '--exclude=source-archives',
      '--exclude=data.db*',
      '--exclude=*.log',
      '--exclude=.DS_Store',
      '--exclude=*.tar.gz',
      '--exclude=*.zip',
      '-czf', archivePath,
      '.'
    ], {
      cwd: PROJECT_ROOT,
      stdio: 'pipe'
    });
    
    return new Promise((resolve, reject) => {
      let errorOutput = '';
      
      tarProcess.stderr.on('data', (data) => {
        errorOutput += data.toString();
      });
      
      tarProcess.on('close', (code) => {
        if (code === 0) {
          const stats = fs.statSync(archivePath);
          const fileSizeMB = (stats.size / (1024 * 1024)).toFixed(2);
          
          colorLog(`✅ Source code archive created successfully!`, 'green');
          colorLog(`📄 File: ${archiveName}`, 'cyan');
          colorLog(`📊 Size: ${fileSizeMB} MB`, 'cyan');
          colorLog(`📁 Location: ${archivePath}`, 'cyan');
          
          // Clean up old archives
          cleanupOldArchives();
          
          resolve(archivePath);
        } else {
          colorLog(`❌ Failed to create source archive: ${errorOutput}`, 'red');
          reject(new Error(`Tar process failed with code ${code}`));
        }
      });
    });
    
  } catch (error) {
    colorLog(`❌ Error creating source archive: ${error.message}`, 'red');
    throw error;
  }
}

function cleanupOldArchives() {
  try {
    if (!fs.existsSync(ARCHIVE_DIR)) return;

    const files = fs.readdirSync(ARCHIVE_DIR)
      .filter(file => file.startsWith('ebay-alerts-source-') && file.endsWith('.tar.gz'))
      .map(file => ({
        name: file,
        path: path.join(ARCHIVE_DIR, file),
        mtime: fs.statSync(path.join(ARCHIVE_DIR, file)).mtime
      }))
      .sort((a, b) => b.mtime - a.mtime);

    if (files.length > MAX_ARCHIVES) {
      const filesToDelete = files.slice(MAX_ARCHIVES);
      
      colorLog(`🧹 Cleaning up ${filesToDelete.length} old source archive(s)...`, 'blue');
      
      filesToDelete.forEach(file => {
        fs.unlinkSync(file.path);
        colorLog(`🗑️  Deleted: ${file.name}`, 'yellow');
      });
    }
  } catch (error) {
    colorLog(`⚠️  Warning: Could not clean up old archives: ${error.message}`, 'yellow');
  }
}

function listArchives() {
  try {
    if (!fs.existsSync(ARCHIVE_DIR)) {
      colorLog('📂 No source archive directory found', 'yellow');
      return;
    }

    const files = fs.readdirSync(ARCHIVE_DIR)
      .filter(file => file.startsWith('ebay-alerts-source-') && file.endsWith('.tar.gz'))
      .map(file => {
        const filePath = path.join(ARCHIVE_DIR, file);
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
      colorLog('📂 No source archives found', 'yellow');
      return;
    }

    colorLog(`📋 Found ${files.length} source archive(s):`, 'blue');
    console.log('');
    files.forEach((file, index) => {
      colorLog(`${index + 1}. ${file.name}`, 'cyan');
      colorLog(`   📊 Size: ${file.size}`, 'white');
      colorLog(`   🕐 Created: ${file.created}`, 'white');
      console.log('');
    });
  } catch (error) {
    colorLog(`❌ Error listing archives: ${error.message}`, 'red');
  }
}

function showHelp() {
  colorLog('📦 Source Code Manager', 'cyan');
  console.log('');
  colorLog('Usage: node source-code-manager.mjs [COMMAND]', 'white');
  console.log('');
  colorLog('Commands:', 'white');
  colorLog('  create    Create a new source code archive', 'green');
  colorLog('  list      List all source code archives', 'blue');
  colorLog('  cleanup   Clean up old archives', 'magenta');
  colorLog('  help      Show this help message', 'white');
  console.log('');
  colorLog('Environment variables:', 'white');
  colorLog('  MAX_SOURCE_ARCHIVES  - Maximum archives to keep (default: 5)', 'cyan');
  console.log('');
  colorLog('Examples:', 'white');
  colorLog('  node source-code-manager.mjs create', 'cyan');
  colorLog('  node source-code-manager.mjs list', 'cyan');
  colorLog('  MAX_SOURCE_ARCHIVES=10 node source-code-manager.mjs create', 'cyan');
}

// Main script logic
const command = process.argv[2];

async function main() {
  switch (command) {
    case 'create':
      try {
        await createSourceArchive();
      } catch (error) {
        process.exit(1);
      }
      break;
      
    case 'list':
      listArchives();
      break;
      
    case 'cleanup':
      createArchiveDirectory();
      cleanupOldArchives();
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



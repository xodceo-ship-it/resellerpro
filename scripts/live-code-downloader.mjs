#!/usr/bin/env node

/**
 * Live Code Downloader
 * Downloads entire codebase from live site including source code, configs, and assets
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configuration
const LIVE_SITE_URL = process.env.LIVE_SITE_URL || 'https://your-live-site.com';
const DOWNLOAD_DIR = process.env.DOWNLOAD_DIR || path.join(__dirname, '..', 'downloaded-code');
const MAX_DOWNLOADS = parseInt(process.env.MAX_DOWNLOADS || '10');

// Colors for output
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m'
};

function colorLog(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function createDownloadDirectory() {
  if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });
    colorLog(`📁 Created download directory: ${DOWNLOAD_DIR}`, 'blue');
  }
}

async function downloadFile(url, filepath) {
  return new Promise((resolve, reject) => {
    const curlCommand = `curl -s -o "${filepath}" "${url}"`;
    
    const process = spawn('sh', ['-c', curlCommand], { stdio: 'pipe' });
    
    let errorOutput = '';
    process.stderr.on('data', (data) => {
      errorOutput += data.toString();
    });
    
    process.on('close', (code) => {
      if (code === 0) {
        resolve(filepath);
      } else {
        reject(new Error(`Download failed with exit code ${code}: ${errorOutput}`));
      }
    });
  });
}

async function downloadCodebase() {
  try {
    colorLog('🌐 Downloading entire codebase from live site...', 'blue');
    
    const timestamp = new Date().toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .split('.')[0];
    
    const codebaseDir = path.join(DOWNLOAD_DIR, `codebase-${timestamp}`);
    fs.mkdirSync(codebaseDir, { recursive: true });
    
    // Files to download from live site
    const filesToDownload = [
      // Source code
      { url: `${LIVE_SITE_URL}/admin/code/src/server.js`, local: 'src/server.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/db.js`, local: 'src/db.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/auth.js`, local: 'src/auth.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/ebay.js`, local: 'src/ebay.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/ebayAuth.js`, local: 'src/ebayAuth.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/ebayClient.js`, local: 'src/ebayClient.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/ebayClientWithRotation.js`, local: 'src/ebayClientWithRotation.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/ebayCategories.js`, local: 'src/ebayCategories.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/keywordSuggestions.js`, local: 'src/keywordSuggestions.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/notifier.js`, local: 'src/notifier.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/premiumFeatures.js`, local: 'src/premiumFeatures.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/sniperService.js`, local: 'src/sniperService.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/apiKeyManager.js`, local: 'src/apiKeyManager.js' },
      { url: `${LIVE_SITE_URL}/admin/code/src/aiKeywordHelper.js`, local: 'src/aiKeywordHelper.js' },
      
      // Views
      { url: `${LIVE_SITE_URL}/admin/code/views/layout.ejs`, local: 'src/views/layout.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/login.ejs`, local: 'src/views/login.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/register.ejs`, local: 'src/views/register.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/keywords.ejs`, local: 'src/views/keywords.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/logs.ejs`, local: 'src/views/logs.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/admin.ejs`, local: 'src/views/admin.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/admin_api_keys.ejs`, local: 'src/views/admin_api_keys.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/admin_backup.ejs`, local: 'src/views/admin_backup.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/admin_keywords.ejs`, local: 'src/views/admin_keywords.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/admin_sniper_monitor.ejs`, local: 'src/views/admin_sniper_monitor.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/admin_user_keywords.ejs`, local: 'src/views/admin_user_keywords.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/admin_user_logs.ejs`, local: 'src/views/admin_user_logs.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/cron_editor.ejs`, local: 'src/views/cron_editor.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/telegram_config.ejs`, local: 'src/views/telegram_config.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/user_profile.ejs`, local: 'src/views/user_profile.ejs' },
      { url: `${LIVE_SITE_URL}/admin/code/views/partials/_header.ejs`, local: 'src/views/partials/_header.ejs' },
      
      // Configuration files
      { url: `${LIVE_SITE_URL}/admin/code/package.json`, local: 'package.json' },
      { url: `${LIVE_SITE_URL}/admin/code/package-lock.json`, local: 'package-lock.json' },
      { url: `${LIVE_SITE_URL}/admin/code/tsconfig.json`, local: 'tsconfig.json' },
      { url: `${LIVE_SITE_URL}/admin/code/docker-compose.yml`, local: 'docker-compose.yml' },
      { url: `${LIVE_SITE_URL}/admin/code/Dockerfile`, local: 'Dockerfile' },
      
      // Public assets
      { url: `${LIVE_SITE_URL}/admin/code/public/favicon.svg`, local: 'public/favicon.svg' },
      { url: `${LIVE_SITE_URL}/admin/code/public/logo.svg`, local: 'public/logo.svg' },
      { url: `${LIVE_SITE_URL}/admin/code/public/mobile.css`, local: 'public/mobile.css' },
      
      // Scripts
      { url: `${LIVE_SITE_URL}/admin/code/scripts/backup-db.mjs`, local: 'scripts/backup-db.mjs' },
      { url: `${LIVE_SITE_URL}/admin/code/scripts/backup-manager.sh`, local: 'scripts/backup-manager.sh' },
      { url: `${LIVE_SITE_URL}/admin/code/scripts/dev.sh`, local: 'scripts/dev.sh' },
      { url: `${LIVE_SITE_URL}/admin/code/scripts/list_users.mjs`, local: 'scripts/list_users.mjs' },
      { url: `${LIVE_SITE_URL}/admin/code/scripts/release.sh`, local: 'scripts/release.sh' },
      { url: `${LIVE_SITE_URL}/admin/code/scripts/restore-db.mjs`, local: 'scripts/restore-db.mjs' },
      { url: `${LIVE_SITE_URL}/admin/code/scripts/setup-auto-backup.sh`, local: 'scripts/setup-auto-backup.sh' },
      { url: `${LIVE_SITE_URL}/admin/code/scripts/version.mjs`, local: 'scripts/version.mjs' },
      
      // Documentation
      { url: `${LIVE_SITE_URL}/admin/code/README.md`, local: 'README.md' },
      { url: `${LIVE_SITE_URL}/admin/code/API_KEY_ROTATION.md`, local: 'API_KEY_ROTATION.md' },
      { url: `${LIVE_SITE_URL}/admin/code/CHANGELOG.md`, local: 'CHANGELOG.md' },
      { url: `${LIVE_SITE_URL}/admin/code/DEPLOYMENT.md`, local: 'DEPLOYMENT.md' },
      { url: `${LIVE_SITE_URL}/admin/code/PREMIUM_FEATURES.md`, local: 'PREMIUM_FEATURES.md' },
      { url: `${LIVE_SITE_URL}/admin/code/RELEASE_WORKFLOW.md`, local: 'RELEASE_WORKFLOW.md' },
      { url: `${LIVE_SITE_URL}/admin/code/SNIPER_CONFIG.md`, local: 'SNIPER_CONFIG.md' },
      { url: `${LIVE_SITE_URL}/admin/code/VERSION_MANAGEMENT.md`, local: 'VERSION_MANAGEMENT.md' }
    ];
    
    let downloadedCount = 0;
    let failedCount = 0;
    
    colorLog(`📦 Downloading ${filesToDownload.length} files...`, 'cyan');
    
    for (const file of filesToDownload) {
      try {
        const localPath = path.join(codebaseDir, file.local);
        const localDir = path.dirname(localPath);
        
        // Create directory if it doesn't exist
        if (!fs.existsSync(localDir)) {
          fs.mkdirSync(localDir, { recursive: true });
        }
        
        await downloadFile(file.url, localPath);
        downloadedCount++;
        colorLog(`✅ ${file.local}`, 'green');
        
      } catch (error) {
        failedCount++;
        colorLog(`❌ ${file.local} - ${error.message}`, 'red');
      }
    }
    
    // Create a summary file
    const summary = {
      timestamp: new Date().toISOString(),
      liveSiteUrl: LIVE_SITE_URL,
      totalFiles: filesToDownload.length,
      downloaded: downloadedCount,
      failed: failedCount,
      downloadDir: codebaseDir
    };
    
    fs.writeFileSync(
      path.join(codebaseDir, 'download-summary.json'),
      JSON.stringify(summary, null, 2)
    );
    
    colorLog('', 'reset');
    colorLog(`📊 Download Summary:`, 'blue');
    colorLog(`   Total files: ${filesToDownload.length}`, 'white');
    colorLog(`   Downloaded: ${downloadedCount}`, 'green');
    colorLog(`   Failed: ${failedCount}`, failedCount > 0 ? 'red' : 'white');
    colorLog(`   Directory: ${codebaseDir}`, 'cyan');
    
    if (failedCount > 0) {
      colorLog('', 'reset');
      colorLog('⚠️  Some files failed to download. This might be because:', 'yellow');
      colorLog('   1. The file doesn\'t exist on the live site', 'white');
      colorLog('   2. The code download endpoints are not set up yet', 'white');
      colorLog('   3. There\'s a network issue', 'white');
      colorLog('', 'reset');
      colorLog('💡 To set up code download endpoints, deploy the code downloader:', 'cyan');
      colorLog('   ./deploy-code-downloader.sh --url ' + LIVE_SITE_URL, 'cyan');
    }
    
    return codebaseDir;
    
  } catch (error) {
    colorLog(`❌ Codebase download failed: ${error.message}`, 'red');
    throw error;
  }
}

async function downloadDatabase() {
  try {
    colorLog('🗄️ Downloading database...', 'blue');
    
    const timestamp = new Date().toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .split('.')[0];
    
    const filename = `database-${timestamp}.json`;
    const filepath = path.join(DOWNLOAD_DIR, filename);
    
    await downloadFile(`${LIVE_SITE_URL}/admin/backup/download`, filepath);
    
    const stats = fs.statSync(filepath);
    const fileSizeMB = (stats.size / (1024 * 1024)).toFixed(2);
    
    colorLog(`✅ Database downloaded: ${filename} (${fileSizeMB} MB)`, 'green');
    return filepath;
    
  } catch (error) {
    colorLog(`❌ Database download failed: ${error.message}`, 'red');
    throw error;
  }
}

function listDownloads() {
  try {
    if (!fs.existsSync(DOWNLOAD_DIR)) {
      colorLog('📂 No download directory found', 'yellow');
      return;
    }

    const items = fs.readdirSync(DOWNLOAD_DIR)
      .map(item => {
        const itemPath = path.join(DOWNLOAD_DIR, item);
        const stats = fs.statSync(itemPath);
        return {
          name: item,
          type: stats.isDirectory() ? 'directory' : 'file',
          size: stats.isDirectory() ? 'N/A' : (stats.size / (1024 * 1024)).toFixed(2) + ' MB',
          created: stats.mtime.toISOString().split('T')[0] + ' ' + 
                   stats.mtime.toISOString().split('T')[1].split('.')[0]
        };
      })
      .sort((a, b) => b.created.localeCompare(a.created));

    if (items.length === 0) {
      colorLog('📂 No downloads found', 'yellow');
      return;
    }

    colorLog(`📋 Found ${items.length} download(s):`, 'blue');
    console.log('');
    items.forEach((item, index) => {
      const icon = item.type === 'directory' ? '📁' : '📄';
      colorLog(`${index + 1}. ${icon} ${item.name}`, 'cyan');
      colorLog(`   📊 Size: ${item.size}`, 'white');
      colorLog(`   🕐 Created: ${item.created}`, 'white');
      console.log('');
    });
  } catch (error) {
    colorLog(`❌ Error listing downloads: ${error.message}`, 'red');
  }
}

function cleanupOldDownloads() {
  try {
    if (!fs.existsSync(DOWNLOAD_DIR)) return;

    const items = fs.readdirSync(DOWNLOAD_DIR)
      .map(item => ({
        name: item,
        path: path.join(DOWNLOAD_DIR, item),
        mtime: fs.statSync(path.join(DOWNLOAD_DIR, item)).mtime
      }))
      .sort((a, b) => b.mtime - a.mtime);

    if (items.length > MAX_DOWNLOADS) {
      const itemsToDelete = items.slice(MAX_DOWNLOADS);
      
      colorLog(`🧹 Cleaning up ${itemsToDelete.length} old download(s)...`, 'blue');
      
      itemsToDelete.forEach(item => {
        if (fs.statSync(item.path).isDirectory()) {
          fs.rmSync(item.path, { recursive: true, force: true });
        } else {
          fs.unlinkSync(item.path);
        }
        colorLog(`🗑️  Deleted: ${item.name}`, 'yellow');
      });
    }
  } catch (error) {
    colorLog(`⚠️  Warning: Could not clean up old downloads: ${error.message}`, 'yellow');
  }
}

function showHelp() {
  colorLog('🌐 Live Code Downloader', 'cyan');
  console.log('');
  colorLog('Usage: node live-code-downloader.mjs [COMMAND]', 'white');
  console.log('');
  colorLog('Commands:', 'white');
  colorLog('  download-code     Download entire codebase from live site', 'green');
  colorLog('  download-db       Download database from live site', 'green');
  colorLog('  download-all      Download both codebase and database', 'green');
  colorLog('  list              List all downloads', 'blue');
  colorLog('  cleanup           Clean up old downloads', 'magenta');
  colorLog('  help              Show this help message', 'white');
  console.log('');
  colorLog('Environment variables:', 'white');
  colorLog('  LIVE_SITE_URL     - URL of your live site (default: https://your-live-site.com)', 'cyan');
  colorLog('  DOWNLOAD_DIR      - Local download directory (default: ../downloaded-code)', 'cyan');
  colorLog('  MAX_DOWNLOADS     - Maximum downloads to keep (default: 10)', 'cyan');
  console.log('');
  colorLog('Examples:', 'white');
  colorLog('  LIVE_SITE_URL=https://my-site.railway.app node live-code-downloader.mjs download-all', 'cyan');
  colorLog('  node live-code-downloader.mjs list', 'cyan');
  colorLog('  node live-code-downloader.mjs cleanup', 'cyan');
}

// Main script logic
const command = process.argv[2];

async function main() {
  createDownloadDirectory();
  
  switch (command) {
    case 'download-code':
      try {
        await downloadCodebase();
        cleanupOldDownloads();
      } catch (error) {
        process.exit(1);
      }
      break;
      
    case 'download-db':
      try {
        await downloadDatabase();
        cleanupOldDownloads();
      } catch (error) {
        process.exit(1);
      }
      break;
      
    case 'download-all':
      try {
        colorLog('🚀 Downloading everything from live site...', 'blue');
        await downloadCodebase();
        await downloadDatabase();
        cleanupOldDownloads();
        colorLog('✅ Complete download finished!', 'green');
      } catch (error) {
        process.exit(1);
      }
      break;
      
    case 'list':
      listDownloads();
      break;
      
    case 'cleanup':
      cleanupOldDownloads();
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


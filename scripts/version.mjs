#!/usr/bin/env node

import { execSync } from 'child_process';
import { readFileSync, writeFileSync, existsSync, mkdirSync, cpSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const projectRoot = join(__dirname, '..');

// Configuration
const VERSION_FOLDER = join(projectRoot, 'versions');
const EXCLUDE_PATTERNS = [
  'node_modules',
  '.git',
  'versions',
  'dist',
  '*.log',
  '.DS_Store',
  'data.db-shm',
  'data.db-wal',
  'cookies.txt',
  'teletoken'
];

function getCurrentVersion() {
  try {
    const packageJson = JSON.parse(readFileSync(join(projectRoot, 'package.json'), 'utf8'));
    return packageJson.version || '1.0.0';
  } catch (error) {
    console.error('Error reading package.json:', error.message);
    return '1.0.0';
  }
}

function getTimestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

function createVersionFolder() {
  if (!existsSync(VERSION_FOLDER)) {
    mkdirSync(VERSION_FOLDER, { recursive: true });
    console.log(`Created versions folder: ${VERSION_FOLDER}`);
  }
}

function buildProject() {
  console.log('🔨 Building project...');
  try {
    execSync('npm run build', { 
      cwd: projectRoot, 
      stdio: 'inherit' 
    });
    console.log('✅ Build completed successfully');
    return true;
  } catch (error) {
    console.error('❌ Build failed:', error.message);
    return false;
  }
}

function createVersion(versionName, description = '') {
  const timestamp = getTimestamp();
  const versionId = versionName || `v${getCurrentVersion()}-${timestamp}`;
  const versionPath = join(VERSION_FOLDER, versionId);
  
  console.log(`📦 Creating version: ${versionId}`);
  
  // Create version directory
  if (!existsSync(versionPath)) {
    mkdirSync(versionPath, { recursive: true });
  }
  
  // Copy project files
  console.log('📋 Copying project files...');
  copyProjectFiles(versionPath);
  
  // Create version info file
  const versionInfo = {
    id: versionId,
    timestamp: new Date().toISOString(),
    description: description,
    version: getCurrentVersion(),
    gitCommit: getGitCommit(),
    buildStatus: 'success'
  };
  
  writeFileSync(
    join(versionPath, 'version-info.json'), 
    JSON.stringify(versionInfo, null, 2)
  );
  
  console.log(`✅ Version created successfully: ${versionId}`);
  console.log(`📁 Location: ${versionPath}`);
  
  return versionId;
}

function copyProjectFiles(destination) {
  const items = execSync('ls -la', { cwd: projectRoot, encoding: 'utf8' })
    .split('\n')
    .filter(line => line.trim())
    .map(line => line.split(/\s+/).pop())
    .filter(item => item && !item.startsWith('.') && item !== 'versions');
  
  for (const item of items) {
    const sourcePath = join(projectRoot, item);
    const destPath = join(destination, item);
    
    // Skip excluded patterns
    if (EXCLUDE_PATTERNS.some(pattern => {
      if (pattern.includes('*')) {
        return item.match(pattern.replace('*', '.*'));
      }
      return item === pattern;
    })) {
      console.log(`⏭️  Skipping: ${item}`);
      continue;
    }
    
    try {
      cpSync(sourcePath, destPath, { recursive: true });
      console.log(`📄 Copied: ${item}`);
    } catch (error) {
      console.warn(`⚠️  Failed to copy ${item}:`, error.message);
    }
  }
}

function getGitCommit() {
  try {
    return execSync('git rev-parse HEAD', { 
      cwd: projectRoot, 
      encoding: 'utf8' 
    }).trim();
  } catch (error) {
    return 'no-git';
  }
}

function listVersions() {
  if (!existsSync(VERSION_FOLDER)) {
    console.log('No versions folder found. Run "npm run version:create" first.');
    return;
  }
  
  const versions = execSync('ls -la', { 
    cwd: VERSION_FOLDER, 
    encoding: 'utf8' 
  })
    .split('\n')
    .filter(line => line.trim() && !line.startsWith('total'))
    .map(line => {
      const parts = line.split(/\s+/);
      return {
        name: parts[parts.length - 1],
        date: parts.slice(5, 8).join(' '),
        size: parts[4]
      };
    })
    .filter(v => v.name !== '.' && v.name !== '..');
  
  if (versions.length === 0) {
    console.log('No versions found.');
    return;
  }
  
  console.log('\n📋 Available Versions:');
  console.log('─'.repeat(80));
  versions.forEach(version => {
    const versionPath = join(VERSION_FOLDER, version.name);
    let info = { description: 'No description' };
    
    try {
      const infoFile = join(versionPath, 'version-info.json');
      if (existsSync(infoFile)) {
        info = JSON.parse(readFileSync(infoFile, 'utf8'));
      }
    } catch (error) {
      // Ignore errors reading version info
    }
    
    console.log(`📦 ${version.name}`);
    console.log(`   📅 ${version.date} | 📏 ${version.size}`);
    console.log(`   📝 ${info.description}`);
    console.log(`   🔗 ${info.gitCommit?.slice(0, 8) || 'no-git'}`);
    console.log('');
  });
}

function restoreVersion(versionName) {
  const versionPath = join(VERSION_FOLDER, versionName);
  
  if (!existsSync(versionPath)) {
    console.error(`❌ Version not found: ${versionName}`);
    return false;
  }
  
  console.log(`🔄 Restoring version: ${versionName}`);
  
  // Backup current state first
  const backupName = `backup-${getTimestamp()}`;
  console.log(`💾 Creating backup: ${backupName}`);
  createVersion(backupName, 'Auto-backup before restore');
  
  // Copy version files back to project
  console.log('📋 Restoring files...');
  copyProjectFiles(projectRoot);
  
  console.log(`✅ Version restored: ${versionName}`);
  return true;
}

function deleteVersion(versionName) {
  const versionPath = join(VERSION_FOLDER, versionName);
  
  if (!existsSync(versionPath)) {
    console.error(`❌ Version not found: ${versionName}`);
    return false;
  }
  
  console.log(`🗑️  Deleting version: ${versionName}`);
  
  try {
    execSync(`rm -rf "${versionPath}"`, { cwd: projectRoot });
    console.log(`✅ Version deleted: ${versionName}`);
    return true;
  } catch (error) {
    console.error(`❌ Failed to delete version: ${error.message}`);
    return false;
  }
}

// CLI Interface
const command = process.argv[2];
const arg1 = process.argv[3];
const arg2 = process.argv[4];

switch (command) {
  case 'create':
    createVersionFolder();
    if (buildProject()) {
      createVersion(arg1, arg2 || '');
    }
    break;
    
  case 'list':
    listVersions();
    break;
    
  case 'restore':
    if (!arg1) {
      console.error('❌ Please specify a version name to restore');
      console.log('Usage: npm run version:restore <version-name>');
      break;
    }
    restoreVersion(arg1);
    break;
    
  case 'delete':
    if (!arg1) {
      console.error('❌ Please specify a version name to delete');
      console.log('Usage: npm run version:delete <version-name>');
      break;
    }
    deleteVersion(arg1);
    break;
    
  case 'build':
    buildProject();
    break;
    
  default:
    console.log(`
📦 WATCHER Version Manager

Usage:
  npm run version:create [name] [description]  - Create a new version
  npm run version:list                         - List all versions
  npm run version:restore <name>               - Restore a version
  npm run version:delete <name>                - Delete a version
  npm run version:build                        - Build project only

Examples:
  npm run version:create                        - Create version with timestamp
  npm run version:create "v1.2.3"              - Create named version
  npm run version:create "feature-x" "Added new feature" - Create with description
  npm run version:restore "v1.2.3"             - Restore specific version
  npm run version:delete "old-version"         - Delete version
    `);
}



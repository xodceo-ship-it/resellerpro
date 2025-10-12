// src/keywordEncryption.ts
import crypto from 'crypto';
// Encryption key from environment or default (CHANGE THIS IN PRODUCTION!)
const ENCRYPTION_KEY = process.env.KEYWORD_ENCRYPTION_KEY || 'watcher-default-encryption-key-change-me-32chars!!';
const ALGORITHM = 'aes-256-cbc';
// Ensure key is exactly 32 bytes
const KEY = crypto.createHash('sha256').update(ENCRYPTION_KEY).digest();
/**
 * Encrypt a security keyword
 */
export function encryptKeyword(keyword) {
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(ALGORITHM, KEY, iv);
    let encrypted = cipher.update(keyword.toLowerCase().trim(), 'utf8', 'hex');
    encrypted += cipher.final('hex');
    // Store IV with encrypted data (separated by :)
    return iv.toString('hex') + ':' + encrypted;
}
/**
 * Decrypt a security keyword
 */
export function decryptKeyword(encryptedData) {
    try {
        const parts = encryptedData.split(':');
        if (parts.length !== 2) {
            throw new Error('Invalid encrypted data format');
        }
        const iv = Buffer.from(parts[0], 'hex');
        const encrypted = parts[1];
        const decipher = crypto.createDecipheriv(ALGORITHM, KEY, iv);
        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    }
    catch (error) {
        console.error('Error decrypting keyword:', error);
        return '';
    }
}
/**
 * Verify if a provided keyword matches the encrypted keyword
 */
export function verifyKeyword(providedKeyword, encryptedKeyword) {
    try {
        const decrypted = decryptKeyword(encryptedKeyword);
        return providedKeyword.toLowerCase().trim() === decrypted.toLowerCase().trim();
    }
    catch (error) {
        return false;
    }
}

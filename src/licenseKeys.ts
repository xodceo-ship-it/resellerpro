// License Keys Module
// Manages license key generation, validation, and redemption

import db from './db.js';
import crypto from 'crypto';

export interface LicenseKey {
  id: number;
  key_code: string;
  duration_days: number;
  is_used: number;
  used_by_user_id?: number;
  used_at?: string;
  expires_at?: string;
  created_by_admin_id?: number;
  created_at: string;
  notes?: string;
}

export interface UserPremiumSubscription {
  id: number;
  user_id: number;
  license_key_id?: number;
  started_at: string;
  expires_at: string;
  is_active: number;
  created_at: string;
}

export interface RedemptionResult {
  success: boolean;
  message: string;
  expiresAt?: string;
  daysRemaining?: number;
}

// Generate a secure license key
export function generateLicenseKey(): string {
  // Generate a 16-character alphanumeric key with dashes for readability
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let key = '';
  
  for (let i = 0; i < 16; i++) {
    if (i > 0 && i % 4 === 0) {
      key += '-';
    }
    key += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  
  return key;
}

// Create a new license key
export function createLicenseKey(durationDays: number, createdByAdminId: number, notes?: string): LicenseKey {
  const keyCode = generateLicenseKey();
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + durationDays);
  
  const result = db.prepare(`
    INSERT INTO license_keys (key_code, duration_days, expires_at, created_by_admin_id, notes)
    VALUES (?, ?, ?, ?, ?)
  `).run(keyCode, durationDays, expiresAt.toISOString(), createdByAdminId, notes || null);
  
  return getLicenseKeyById(Number(result.lastInsertRowid))!;
}

// Get license key by ID
export function getLicenseKeyById(id: number): LicenseKey | null {
  return db.prepare('SELECT * FROM license_keys WHERE id = ?').get(id) as LicenseKey | null;
}

// Get license key by code
export function getLicenseKeyByCode(keyCode: string): LicenseKey | null {
  return db.prepare('SELECT * FROM license_keys WHERE key_code = ?').get(keyCode) as LicenseKey | null;
}

// Get all license keys with pagination
export function getAllLicenseKeys(limit = 50, offset = 0): LicenseKey[] {
  return db.prepare(`
    SELECT lk.*, u.username as created_by_username, u2.username as used_by_username
    FROM license_keys lk
    LEFT JOIN users u ON lk.created_by_admin_id = u.id
    LEFT JOIN users u2 ON lk.used_by_user_id = u2.id
    ORDER BY lk.created_at DESC
    LIMIT ? OFFSET ?
  `).all(limit, offset) as LicenseKey[];
}

// Get total count of license keys
export function getLicenseKeyCount(): number {
  const result = db.prepare('SELECT COUNT(*) as count FROM license_keys').get() as { count: number };
  return result.count;
}

// Get license key statistics
export function getLicenseKeyStats(): { total: number; used: number; unused: number; expired: number } {
  const stats = db.prepare(`
    SELECT 
      COUNT(*) as total,
      SUM(CASE WHEN is_used = 1 THEN 1 ELSE 0 END) as used,
      SUM(CASE WHEN is_used = 0 THEN 1 ELSE 0 END) as unused,
      SUM(CASE WHEN expires_at < datetime('now') THEN 1 ELSE 0 END) as expired
    FROM license_keys
  `).get() as any;
  
  return {
    total: stats.total || 0,
    used: stats.used || 0,
    unused: stats.unused || 0,
    expired: stats.expired || 0
  };
}

// Redeem a license key
export function redeemLicenseKey(keyCode: string, userId: number): RedemptionResult {
  try {
    // Start transaction
    const transaction = db.transaction(() => {
      // Check if key exists and is valid
      const licenseKey = getLicenseKeyByCode(keyCode);
      if (!licenseKey) {
        return { success: false, message: 'Invalid license key' };
      }
      
      if (licenseKey.is_used) {
        return { success: false, message: 'License key has already been used' };
      }
      
      if (licenseKey.expires_at && new Date(licenseKey.expires_at) < new Date()) {
        return { success: false, message: 'License key has expired' };
      }
      
      // Check if user already has an active premium subscription
      const existingSubscription = db.prepare(`
        SELECT * FROM user_premium_subscriptions 
        WHERE user_id = ? AND is_active = 1 AND expires_at > datetime('now')
        ORDER BY expires_at DESC
        LIMIT 1
      `).get(userId) as UserPremiumSubscription | null;
      
      let newExpiresAt: Date;
      if (existingSubscription) {
        // Extend existing subscription
        const currentExpiry = new Date(existingSubscription.expires_at);
        newExpiresAt = new Date(currentExpiry.getTime() + (licenseKey.duration_days * 24 * 60 * 60 * 1000));
      } else {
        // Create new subscription
        newExpiresAt = new Date();
        newExpiresAt.setDate(newExpiresAt.getDate() + licenseKey.duration_days);
      }
      
      // Mark license key as used
      db.prepare(`
        UPDATE license_keys 
        SET is_used = 1, used_by_user_id = ?, used_at = datetime('now')
        WHERE id = ?
      `).run(userId, licenseKey.id);
      
      // Create or update premium subscription
      if (existingSubscription) {
        // Extend existing subscription
        db.prepare(`
          UPDATE user_premium_subscriptions 
          SET expires_at = ?
          WHERE id = ?
        `).run(newExpiresAt.toISOString(), existingSubscription.id);
      } else {
        // Create new subscription
        db.prepare(`
          INSERT INTO user_premium_subscriptions (user_id, license_key_id, expires_at)
          VALUES (?, ?, ?)
        `).run(userId, licenseKey.id, newExpiresAt.toISOString());
      }
      
      // Update user role to premium if not already admin
      const user = db.prepare('SELECT role FROM users WHERE id = ?').get(userId) as any;
      if (user && user.role !== 'admin') {
        db.prepare('UPDATE users SET role = ? WHERE id = ?').run('premium', userId);
      }
      
      const daysRemaining = Math.ceil((newExpiresAt.getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24));
      
      return {
        success: true,
        message: `License key redeemed successfully! Premium access granted until ${newExpiresAt.toLocaleDateString()}`,
        expiresAt: newExpiresAt.toISOString(),
        daysRemaining
      };
    });
    
    return transaction();
  } catch (error) {
    console.error('Error redeeming license key:', error);
    return { success: false, message: 'An error occurred while redeeming the license key' };
  }
}

// Check if user has active premium subscription
export function hasActivePremiumSubscription(userId: number): boolean {
  const subscription = db.prepare(`
    SELECT 1 FROM user_premium_subscriptions 
    WHERE user_id = ? AND is_active = 1 AND expires_at > datetime('now')
    LIMIT 1
  `).get(userId);
  
  return !!subscription;
}

// Get user's premium subscription info
export function getUserPremiumSubscription(userId: number): UserPremiumSubscription | null {
  return db.prepare(`
    SELECT * FROM user_premium_subscriptions 
    WHERE user_id = ? AND is_active = 1 AND expires_at > datetime('now')
    ORDER BY expires_at DESC
    LIMIT 1
  `).get(userId) as UserPremiumSubscription | null;
}

// Get all user premium subscriptions
export function getUserPremiumSubscriptions(userId: number): UserPremiumSubscription[] {
  return db.prepare(`
    SELECT ups.*, lk.key_code, lk.duration_days
    FROM user_premium_subscriptions ups
    LEFT JOIN license_keys lk ON ups.license_key_id = lk.id
    WHERE ups.user_id = ?
    ORDER BY ups.created_at DESC
  `).all(userId) as UserPremiumSubscription[];
}

// Clean up expired subscriptions (should be run periodically)
export function cleanupExpiredSubscriptions(): number {
  const result = db.prepare(`
    UPDATE user_premium_subscriptions 
    SET is_active = 0 
    WHERE is_active = 1 AND expires_at <= datetime('now')
  `).run();
  
  return result.changes;
}

// Clean up expired license keys (deletes them permanently)
export function cleanupExpiredLicenseKeys(): number {
  const result = db.prepare(`
    DELETE FROM license_keys 
    WHERE expires_at <= datetime('now')
  `).run();
  
  return result.changes;
}

// Get premium subscription statistics
export function getPremiumSubscriptionStats(): { active: number; expired: number; total: number } {
  const stats = db.prepare(`
    SELECT 
      COUNT(*) as total,
      SUM(CASE WHEN is_active = 1 AND expires_at > datetime('now') THEN 1 ELSE 0 END) as active,
      SUM(CASE WHEN is_active = 0 OR expires_at <= datetime('now') THEN 1 ELSE 0 END) as expired
    FROM user_premium_subscriptions
  `).get() as any;
  
  return {
    total: stats.total || 0,
    active: stats.active || 0,
    expired: stats.expired || 0
  };
}

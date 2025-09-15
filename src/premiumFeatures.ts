// Premium Features Module
// Manages premium user restrictions and capabilities

import db from './db.js';
import { hasActivePremiumSubscription } from './licenseKeys.js';

interface CronOption {
  value: string;
  label: string;
  description: string;
  isAdminOnly?: boolean;
  isPremiumOnly?: boolean;
}

interface SniperCheckResult {
  allowed: boolean;
  reason?: string;
  currentCount?: number;
  maxAllowed?: number;
}

interface IntervalValidationResult {
  valid: boolean;
  reason?: string;
}

interface UsernameChangeInfo {
  canChange: boolean;
  reason?: string;
  changesUsed?: number;
  maxChanges?: number;
  lastChanged?: string;
}

// Check if user has premium access (either role or active subscription)
export function hasPremiumAccess(userId: number, role: string): boolean {
  // Admin always has premium access
  if (role === 'admin') return true;
  
  // Check if user has premium role
  if (role === 'premium') return true;
  
  // Check if user has active premium subscription
  return hasActivePremiumSubscription(userId);
}

// Get available cron schedule options based on user role and subscription
export function getCronOptionsForRole(role: string, userId?: number): CronOption[] {
  const baseOptions: CronOption[] = [
    { value: "*/5 * * * *", label: "Every 5 minutes", description: "High frequency monitoring" },
    { value: "*/10 * * * *", label: "Every 10 minutes", description: "Regular monitoring" },
    { value: "*/15 * * * *", label: "Every 15 minutes", description: "Standard monitoring" },
    { value: "*/30 * * * *", label: "Every 30 minutes", description: "Light monitoring" },
    { value: "0 * * * *", label: "Every hour", description: "Hourly checks" }
  ];

  const premiumOptions: CronOption[] = [
    { value: "*/1 * * * *", label: "Every minute", description: "Maximum frequency", isPremiumOnly: true },
    { value: "*/2 * * * *", label: "Every 2 minutes", description: "Very high frequency", isPremiumOnly: true },
    { value: "*/3 * * * *", label: "Every 3 minutes", description: "High frequency", isPremiumOnly: true }
  ];

  const adminOptions: CronOption[] = [
    { value: "*/30 * * * * *", label: "Every 30 seconds", description: "Ultra-high frequency", isAdminOnly: true }
  ];

  // Check if user has premium access
  const hasPremium = userId ? hasPremiumAccess(userId, role) : (role === 'premium' || role === 'admin');
  
  if (role === 'admin') {
    return [...adminOptions, ...premiumOptions, ...baseOptions];
  } else if (hasPremium) {
    return [...premiumOptions, ...baseOptions];
  } else {
    return baseOptions;
  }
}

// Check if user can start a sniper search (based on active search limits)
export function canStartSniperSearch(userId: number, role: string): SniperCheckResult {
  try {
    // Get current active sniper searches for this user
    const activeSearches = db.prepare(`
      SELECT COUNT(*) as count 
      FROM sniper_searches 
      WHERE user_id = ? AND is_active = 1
    `).get(userId) as any;

    const currentCount = activeSearches?.count || 0;
    
    // Set limits based on role and premium access
    let maxAllowed = 1; // Standard users: 1 active search
    if (hasPremiumAccess(userId, role)) maxAllowed = 5; // Premium users: 5 active searches
    if (role === 'admin') maxAllowed = 50; // Admin users: 50 active searches

    if (currentCount >= maxAllowed) {
      return {
        allowed: false,
        reason: `You have reached the maximum number of active sniper searches (${maxAllowed}) for your account type.`,
        currentCount,
        maxAllowed
      };
    }

    return {
      allowed: true,
      currentCount,
      maxAllowed
    };
  } catch (error) {
    console.error('Error checking sniper search limits:', error);
    return {
      allowed: false,
      reason: 'Error checking account limits'
    };
  }
}

// Validate sniper interval based on user role and premium access
export function validateSniperInterval(cronSchedule: string, role: string, userId?: number): IntervalValidationResult {
  // Check if user has premium access
  const hasPremium = userId ? hasPremiumAccess(userId, role) : (role === 'premium' || role === 'admin');
  
  // Standard users are limited to intervals >= 5 minutes
  if (!hasPremium) {
    const restrictedPatterns = [
      '*/1 * * * *',  // Every minute
      '*/2 * * * *',  // Every 2 minutes
      '*/3 * * * *',  // Every 3 minutes
      '*/4 * * * *',  // Every 4 minutes
      '*/30 * * * * *' // Every 30 seconds
    ];

    if (restrictedPatterns.includes(cronSchedule)) {
      return {
        valid: false,
        reason: 'High-frequency intervals require a premium account'
      };
    }
  }

  // Premium users are limited to intervals >= 1 minute
  if (hasPremium && role !== 'admin') {
    if (cronSchedule === '*/30 * * * * *') {
      return {
        valid: false,
        reason: 'Ultra-high frequency intervals require admin access'
      };
    }
  }

  return { valid: true };
}

// Check if user can change username (with limits)
export function canChangeUsername(user: any): UsernameChangeInfo {
  try {
    const hasPremium = hasPremiumAccess(user.id, user.role);
    const maxChanges = user.role === 'admin' ? 999 : (hasPremium ? 5 : 2);
    const changesUsed = user.username_change_count || 0;
    
    if (changesUsed >= maxChanges) {
      return {
        canChange: false,
        reason: `You have reached the maximum number of username changes (${maxChanges}) for your account type.`,
        changesUsed,
        maxChanges
      };
    }

    return {
      canChange: true,
      changesUsed,
      maxChanges,
      lastChanged: user.last_username_change
    };
  } catch (error) {
    console.error('Error checking username change limits:', error);
    return {
      canChange: false,
      reason: 'Error checking account limits'
    };
  }
}

// Enforce log limits for standard users (to prevent spam)
export function enforceLoglimits(userId: number, userRole: string): void {
  try {
    // Only enforce limits for standard users
    if (userRole === 'admin' || hasPremiumAccess(userId, userRole)) {
      return; // No limits for premium/admin users
    }

    // For standard users, keep only the last 100 log entries
    const logCount = db.prepare(`
      SELECT COUNT(*) as count 
      FROM logs 
      WHERE user_id = ?
    `).get(userId) as any;

    if (logCount?.count > 100) {
      // Delete oldest logs, keeping only the most recent 100
      db.prepare(`
        DELETE FROM logs 
        WHERE user_id = ? 
        AND id NOT IN (
          SELECT id FROM logs 
          WHERE user_id = ? 
          ORDER BY created_at DESC 
          LIMIT 100
        )
      `).run(userId, userId);
    }
  } catch (error) {
    console.error('Error enforcing log limits:', error);
  }
}

import webpush from 'web-push';
import db from './db.js';

// Configure web-push with VAPID keys
// You'll need to generate these keys using: npx web-push generate-vapid-keys
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || 'BC9U6Rra4V0BJW39OIxZA8b_ygcMFJpAMWiBGeNvwFFVNrgXeY9INgelPE9u7Nmq42S7243mfvaAuaTbnIqIOSY';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || 'WTcr_RzI1u-bDeJvZYT9iGQRN9Kh6-6AN6otrbPXQPA';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@watcher.com';

webpush.setVapidDetails(
  VAPID_SUBJECT,
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY
);

export interface PushSubscriptionData {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface NotificationPayload {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  tag?: string;
  requireInteraction?: boolean;
  actions?: Array<{
    action: string;
    title: string;
    icon?: string;
  }>;
  data?: any;
}

export class PushService {
  /**
   * Save a push subscription for a user
   */
  static async saveSubscription(userId: number, subscription: PushSubscriptionData, userAgent?: string): Promise<boolean> {
    try {
      const existing = db.prepare(`
        SELECT id FROM user_push_subscriptions 
        WHERE endpoint = ?
      `).get(subscription.endpoint);

      if (existing) {
        // Update existing subscription
        db.prepare(`
          UPDATE user_push_subscriptions 
          SET user_id = ?, p256dh_key = ?, auth_key = ?, user_agent = ?, 
              is_active = 1, updated_at = CURRENT_TIMESTAMP
          WHERE endpoint = ?
        `).run(
          userId,
          subscription.keys.p256dh,
          subscription.keys.auth,
          userAgent,
          subscription.endpoint
        );
      } else {
        // Insert new subscription
        db.prepare(`
          INSERT INTO user_push_subscriptions 
          (user_id, endpoint, p256dh_key, auth_key, user_agent, is_active)
          VALUES (?, ?, ?, ?, ?, 1)
        `).run(
          userId,
          subscription.endpoint,
          subscription.keys.p256dh,
          subscription.keys.auth,
          userAgent
        );
      }

      console.log(`✅ Push subscription saved for user ${userId}`);
      return true;
    } catch (error) {
      console.error('Failed to save push subscription:', error);
      return false;
    }
  }

  /**
   * Remove a push subscription
   */
  static async removeSubscription(endpoint: string): Promise<boolean> {
    try {
      const result = db.prepare(`
        UPDATE user_push_subscriptions 
        SET is_active = 0, updated_at = CURRENT_TIMESTAMP
        WHERE endpoint = ?
      `).run(endpoint);

      console.log(`✅ Push subscription removed for endpoint: ${endpoint.substring(0, 50)}...`);
      return result.changes > 0;
    } catch (error) {
      console.error('Failed to remove push subscription:', error);
      return false;
    }
  }

  /**
   * Get all active push subscriptions for a user
   */
  static getUserSubscriptions(userId: number): PushSubscriptionData[] {
    try {
      const subscriptions = db.prepare(`
        SELECT endpoint, p256dh_key, auth_key 
        FROM user_push_subscriptions 
        WHERE user_id = ? AND is_active = 1
      `).all(userId) as Array<{
        endpoint: string;
        p256dh_key: string;
        auth_key: string;
      }>;

      return subscriptions.map(sub => ({
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.p256dh_key,
          auth: sub.auth_key
        }
      }));
    } catch (error) {
      console.error('Failed to get user subscriptions:', error);
      return [];
    }
  }

  /**
   * Send push notification to a specific user
   */
  static async sendToUser(userId: number, payload: NotificationPayload): Promise<{ sent: number; failed: number }> {
    const subscriptions = this.getUserSubscriptions(userId);
    
    if (subscriptions.length === 0) {
      console.log(`No push subscriptions found for user ${userId}`);
      return { sent: 0, failed: 0 };
    }

    let sent = 0;
    let failed = 0;

    for (const subscription of subscriptions) {
      try {
        await this.sendNotification(subscription, payload);
        sent++;
        console.log(`✅ Push notification sent to user ${userId}`);
      } catch (error) {
        failed++;
        console.error(`❌ Failed to send push notification to user ${userId}:`, error);
        
        // If subscription is invalid, mark it as inactive
        if (error instanceof Error && (
          error.message.includes('410') || // Gone
          error.message.includes('404') || // Not Found
          error.message.includes('400')    // Bad Request
        )) {
          await this.removeSubscription(subscription.endpoint);
        }
      }
    }

    return { sent, failed };
  }

  /**
   * Send push notification to a specific subscription
   */
  static async sendNotification(subscription: PushSubscriptionData, payload: NotificationPayload): Promise<void> {
    const pushSubscription = {
      endpoint: subscription.endpoint,
      keys: {
        p256dh: subscription.keys.p256dh,
        auth: subscription.keys.auth
      }
    };

    const notificationPayload = JSON.stringify({
      title: payload.title,
      body: payload.body,
      icon: payload.icon || '/logo.svg',
      badge: payload.badge || '/favicon.svg',
      tag: payload.tag || 'watcher-alert',
      requireInteraction: payload.requireInteraction || true,
      actions: payload.actions || [
        {
          action: 'view',
          title: 'View Item',
          icon: '/logo.svg'
        },
        {
          action: 'dismiss',
          title: 'Dismiss',
          icon: '/favicon.svg'
        }
      ],
      data: {
        url: '/',
        timestamp: Date.now(),
        ...payload.data
      }
    });

    await webpush.sendNotification(pushSubscription, notificationPayload);
  }

  /**
   * Send test notification to a user
   */
  static async sendTestNotification(userId: number): Promise<boolean> {
    const payload: NotificationPayload = {
      title: 'WATCHER Test Notification',
      body: 'This is a test notification to verify your PWA notifications are working correctly.',
      tag: 'test-notification',
      data: {
        url: '/',
        test: true
      }
    };

    const result = await this.sendToUser(userId, payload);
    return result.sent > 0;
  }

  /**
   * Get VAPID public key for client-side subscription
   */
  static getVapidPublicKey(): string {
    return VAPID_PUBLIC_KEY;
  }

  /**
   * Clean up inactive subscriptions (call this periodically)
   */
  static async cleanupInactiveSubscriptions(): Promise<number> {
    try {
      // Remove subscriptions older than 30 days that are inactive
      const result = db.prepare(`
        DELETE FROM user_push_subscriptions 
        WHERE is_active = 0 
        AND updated_at < datetime('now', '-30 days')
      `).run();

      console.log(`🧹 Cleaned up ${result.changes} inactive push subscriptions`);
      return result.changes;
    } catch (error) {
      console.error('Failed to cleanup inactive subscriptions:', error);
      return 0;
    }
  }
}

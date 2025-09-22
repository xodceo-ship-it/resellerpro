// PWA Notification Manager for WATCHER
class PWANotificationManager {
  constructor() {
    // Check for PWA support with iOS Safari compatibility
    this.isSupported = this.checkPWASupport();
    this.registration = null;
    this.subscription = null;
    this.vapidPublicKey = 'BC9U6Rra4V0BJW39OIxZA8b_ygcMFJpAMWiBGeNvwFFVNrgXeY9INgelPE9u7Nmq42S7243mfvaAuaTbnIqIOSY';
  }

  checkPWASupport() {
    // Basic service worker and push manager support
    const hasServiceWorker = 'serviceWorker' in navigator;
    const hasPushManager = 'PushManager' in window;
    
    // Check if we're on iOS Safari
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
    const isSafari = /Safari/.test(navigator.userAgent) && !/Chrome/.test(navigator.userAgent);
    
    // iOS Safari has limited PWA notification support
    if (isIOS && isSafari) {
      // Check iOS version (16.4+ required for PWA notifications)
      const iosVersion = this.getIOSVersion();
      if (iosVersion && iosVersion < 16.4) {
        console.log('iOS version too old for PWA notifications:', iosVersion);
        return false;
      }
      
      // iOS Safari supports service workers but has limited push notification support
      return hasServiceWorker;
    }
    
    // For other browsers, require both service worker and push manager
    return hasServiceWorker && hasPushManager;
  }

  getIOSVersion() {
    const match = navigator.userAgent.match(/OS (\d+)_(\d+)_?(\d+)?/);
    if (match) {
      const major = parseInt(match[1], 10);
      const minor = parseInt(match[2], 10);
      return major + (minor / 10);
    }
    return null;
  }

  async init() {
    if (!this.isSupported) {
      console.log('PWA notifications not supported in this browser');
      return false;
    }

    try {
      // Register service worker
      this.registration = await navigator.serviceWorker.register('/sw.js');
      console.log('Service Worker registered successfully');

      // Wait for service worker to be ready
      await navigator.serviceWorker.ready;
      console.log('Service Worker is ready');

      // Check current subscription
      this.subscription = await this.registration.pushManager.getSubscription();
      
      return true;
    } catch (error) {
      console.error('Failed to initialize PWA notifications:', error);
      return false;
    }
  }

  async requestPermission() {
    if (!this.isSupported) {
      throw new Error('PWA notifications not supported');
    }

    const permission = await Notification.requestPermission();
    return permission === 'granted';
  }

  async subscribe() {
    if (!this.registration) {
      throw new Error('Service Worker not registered');
    }

    try {
      // Convert VAPID key to Uint8Array
      const applicationServerKey = this.urlBase64ToUint8Array(this.vapidPublicKey);

      // Subscribe to push notifications
      this.subscription = await this.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey
      });

      console.log('Push subscription created:', this.subscription);

      // Send subscription to server
      const response = await fetch('/api/push-subscribe', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          subscription: this.subscription,
          userAgent: navigator.userAgent
        })
      });

      if (!response.ok) {
        throw new Error('Failed to save subscription to server');
      }

      const result = await response.json();
      console.log('Subscription saved to server:', result);

      return this.subscription;
    } catch (error) {
      console.error('Failed to subscribe to push notifications:', error);
      throw error;
    }
  }

  async unsubscribe() {
    if (!this.subscription) {
      return true;
    }

    try {
      const success = await this.subscription.unsubscribe();
      
      if (success) {
        // Notify server to remove subscription
        await fetch('/api/push-unsubscribe', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            endpoint: this.subscription.endpoint
          })
        });

        this.subscription = null;
        console.log('Push subscription removed');
      }

      return success;
    } catch (error) {
      console.error('Failed to unsubscribe from push notifications:', error);
      throw error;
    }
  }

  async isSubscribed() {
    if (!this.registration) {
      return false;
    }

    this.subscription = await this.registration.pushManager.getSubscription();
    return !!this.subscription;
  }

  async getSubscriptionInfo() {
    if (!this.subscription) {
      return null;
    }

    return {
      endpoint: this.subscription.endpoint,
      keys: {
        p256dh: this.arrayBufferToBase64(this.subscription.getKey('p256dh')),
        auth: this.arrayBufferToBase64(this.subscription.getKey('auth'))
      }
    };
  }

  // Utility methods
  urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
      .replace(/-/g, '+')
      .replace(/_/g, '/');

    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  }

  // Test notification
  async testNotification() {
    if (!this.registration) {
      throw new Error('Service Worker not registered');
    }

    const permission = await this.requestPermission();
    if (!permission) {
      throw new Error('Notification permission denied');
    }

    await this.registration.showNotification('WATCHER Test', {
      body: 'This is a test notification from WATCHER',
      icon: '/logo.svg',
      badge: '/favicon.svg',
      tag: 'test-notification',
      requireInteraction: true,
      actions: [
        {
          action: 'view',
          title: 'View',
          icon: '/logo.svg'
        }
      ]
    });
  }
}

// Global instance
console.log('Creating PWA notification manager...');
window.pwaNotificationManager = new PWANotificationManager();
console.log('PWA notification manager created:', window.pwaNotificationManager);

// Auto-initialize when DOM is ready
document.addEventListener('DOMContentLoaded', async () => {
  console.log('PWA notification manager DOM loaded event');
  try {
    await window.pwaNotificationManager.init();
    console.log('PWA notification manager initialized successfully');
  } catch (error) {
    console.error('Failed to initialize PWA notifications:', error);
  }
});

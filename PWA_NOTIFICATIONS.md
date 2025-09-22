# PWA Notifications for WATCHER

This document describes the PWA (Progressive Web App) notification system implemented in WATCHER, which allows users to receive eBay alert notifications even when the website is closed.

## Features

- ✅ **Background Notifications**: Receive alerts even when the website is closed
- ✅ **Desktop Integration**: Notifications appear like a native app
- ✅ **Rich Content**: Includes item images, prices, and direct links
- ✅ **Cross-Device Sync**: Works across multiple devices
- ✅ **User Control**: Easy enable/disable toggle in Telegram configuration
- ✅ **Fallback Support**: Works alongside or instead of Telegram notifications

## How It Works

### 1. Service Worker
- `public/sw.js`: Handles background notifications and caching
- Automatically registers when users visit the site
- Manages push notification events and user interactions

### 2. Push Service
- `src/pushService.ts`: Server-side push notification management
- Handles subscription storage and notification sending
- Integrates with the sniper service for real-time alerts

### 3. Client-Side Manager
- `public/pwa-notifications.js`: Browser-side notification management
- Handles permission requests and subscription management
- Provides easy-to-use API for the UI

### 4. User Interface
- Added to Telegram configuration page (`src/views/telegram_config.ejs`)
- Shows current status and allows easy toggle
- Includes test functionality

## Setup Instructions

### 1. VAPID Keys
The system uses VAPID keys for secure push notifications. Keys have been generated and configured:

- **Public Key**: `BC9U6Rra4V0BJW39OIxZA8b_ygcMFJpAMWiBGeNvwFFVNrgXeY9INgelPE9u7Nmq42S7243mfvaAuaTbnIqIOSY`
- **Private Key**: `WTcr_RzI1u-bDeJvZYT9iGQRN9Kh6-6AN6otrbPXQPA`

### 2. Environment Variables (Optional)
You can override the VAPID keys using environment variables:

```bash
VAPID_PUBLIC_KEY=your_public_key_here
VAPID_PRIVATE_KEY=your_private_key_here
VAPID_SUBJECT=mailto:your-email@domain.com
```

### 3. Database Schema
The system automatically creates the required database table:

```sql
CREATE TABLE user_push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  endpoint TEXT NOT NULL,
  p256dh_key TEXT NOT NULL,
  auth_key TEXT NOT NULL,
  user_agent TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE(endpoint)
);
```

## User Experience

### Enabling PWA Notifications
1. Go to Telegram Configuration page
2. Scroll to "PWA Notifications" section
3. Click "Enable PWA Notifications"
4. Grant permission when prompted
5. Test with "Test Notification" button

### Notification Features
- **Title**: Shows "🚨 New eBay Listing: [Item Title]"
- **Body**: Displays price and keyword that matched
- **Icon**: Uses item image or WATCHER logo
- **Actions**: "View Item" and "Dismiss" buttons
- **Click**: Opens the eBay listing directly

### Browser Support
- ✅ Chrome/Chromium (Desktop & Mobile)
- ✅ Firefox (Desktop & Mobile)
- ✅ Safari (iOS 16.4+)
- ✅ Edge (Desktop & Mobile)
- ❌ Safari (Desktop) - Limited support

## Technical Details

### API Endpoints
- `GET /api/push-vapid-key`: Get VAPID public key
- `POST /api/push-subscribe`: Subscribe to push notifications
- `POST /api/push-unsubscribe`: Unsubscribe from push notifications
- `POST /api/push-test`: Send test notification
- `GET /api/push-status`: Get subscription status

### Integration with Sniper Service
The sniper service automatically sends PWA notifications alongside Telegram notifications when items are found. The system:

1. Checks for active push subscriptions
2. Sends rich notifications with item details
3. Handles failures gracefully
4. Logs all notification attempts

### Security
- Uses VAPID keys for secure push notifications
- Validates user permissions before sending
- Sanitizes notification content
- Handles subscription cleanup automatically

## Troubleshooting

### Common Issues

1. **"PWA notifications not supported"**
   - Ensure you're using a supported browser
   - Check that HTTPS is enabled (required for push notifications)

2. **"Permission denied"**
   - User needs to manually grant notification permission
   - Check browser notification settings

3. **"No active subscriptions"**
   - User needs to enable PWA notifications first
   - Check if subscription was properly saved

4. **Notifications not appearing**
   - Check browser notification settings
   - Ensure service worker is registered
   - Test with the test notification button

### Debug Information
- Check browser console for service worker logs
- Use browser DevTools > Application > Service Workers
- Monitor network requests to push endpoints

## Future Enhancements

- [ ] Notification scheduling and quiet hours
- [ ] Custom notification sounds
- [ ] Notification grouping by keyword
- [ ] Advanced filtering options
- [ ] Analytics and notification tracking
- [ ] Multi-language support

## Dependencies

- `web-push`: ^3.6.7 - Server-side push notification handling
- `@types/web-push`: TypeScript definitions

## Files Modified/Created

### New Files
- `public/manifest.json` - PWA manifest
- `public/sw.js` - Service worker
- `public/pwa-notifications.js` - Client-side notification manager
- `src/pushService.ts` - Server-side push service
- `PWA_NOTIFICATIONS.md` - This documentation

### Modified Files
- `src/db.ts` - Added push subscriptions table
- `src/server.ts` - Added push notification endpoints
- `src/sniperService.ts` - Integrated PWA notifications
- `src/views/layout.ejs` - Added PWA manifest and scripts
- `src/views/telegram_config.ejs` - Added PWA notification UI
- `package.json` - Added web-push dependency

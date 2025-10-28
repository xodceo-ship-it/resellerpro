import cron from 'node-cron';
import { searchNewlyListedWithRotation, getItemDetailsWithRotation } from './ebayClientWithRotation.js';
import { sendTelegram, sendTelegramPhoto } from './notifier.js';
import db from './db.js';
import * as premiumFeatures from './premiumFeatures.js';
// Helper function to insert logs with premium limits enforcement
function insertLogWithLimits(userId, title, error, keywordId) {
    // Get user info for role check
    const user = db.prepare("SELECT role FROM users WHERE id = ?").get(userId);
    const userRole = user?.role || 'standard';
    // Insert the log
    if (error) {
        db.prepare(`
      INSERT INTO logs (user_id, keyword_id, title, error, created_at) 
      VALUES (?, ?, ?, ?, datetime('now'))
    `).run(userId, keywordId || null, title, error);
    }
    else {
        db.prepare(`
      INSERT INTO logs (user_id, title, created_at) 
      VALUES (?, ?, datetime('now'))
    `).run(userId, title);
    }
    // Enforce log limits for standard users
    premiumFeatures.enforceLoglimits(userId, userRole);
}
// Configuration based on SNIPER_CONFIG.md
const getSniperConfig = (userRole = 'standard') => {
    const config = {
        maxApiCalls: parseInt(process.env[`SNIPER_${userRole.toUpperCase()}_MAX_API_CALLS`] || process.env.SNIPER_MAX_API_CALLS || '25'),
        keywordDelay: parseInt(process.env[`SNIPER_${userRole.toUpperCase()}_KEYWORD_DELAY_MS`] || process.env.SNIPER_KEYWORD_DELAY_MS || '2000'),
        alertDelay: parseInt(process.env[`SNIPER_${userRole.toUpperCase()}_ALERT_DELAY_MS`] || process.env.SNIPER_ALERT_DELAY_MS || '1000'),
        apiCallDelay: parseInt(process.env[`SNIPER_${userRole.toUpperCase()}_API_CALL_DELAY_MS`] || process.env.SNIPER_API_CALL_DELAY_MS || '1000'),
        telegramDelay: parseInt(process.env[`SNIPER_${userRole.toUpperCase()}_TELEGRAM_DELAY_MS`] || process.env.SNIPER_TELEGRAM_DELAY_MS || '500'),
    };
    // Apply role-specific defaults if env vars not set
    switch (userRole.toLowerCase()) {
        case 'admin':
            return {
                maxApiCalls: config.maxApiCalls || 100,
                keywordDelay: config.keywordDelay || 1000,
                alertDelay: config.alertDelay || 500,
                apiCallDelay: config.apiCallDelay || 500,
                telegramDelay: config.telegramDelay || 250,
            };
        case 'premium':
            return {
                maxApiCalls: config.maxApiCalls || 50,
                keywordDelay: config.keywordDelay || 1000,
                alertDelay: config.alertDelay || 500,
                apiCallDelay: config.apiCallDelay || 500,
                telegramDelay: config.telegramDelay || 250,
            };
        default: // standard
            return {
                maxApiCalls: config.maxApiCalls || 25,
                keywordDelay: config.keywordDelay || 2000,
                alertDelay: config.alertDelay || 1000,
                apiCallDelay: config.apiCallDelay || 1000,
                telegramDelay: config.telegramDelay || 500,
            };
    }
};
class SniperService {
    constructor() {
        this.activeSearches = new Map();
        this.globalDelay = parseInt(process.env.SNIPER_GLOBAL_DELAY_MS || '2000');
        this.maxConcurrent = parseInt(process.env.SNIPER_MAX_CONCURRENT || '3');
        this.runningCount = 0;
        this.lastGlobalRun = 0;
        console.log('🎯 SniperService initialized');
        console.log(`Global settings: delay=${this.globalDelay}ms, maxConcurrent=${this.maxConcurrent}`);
        // Restore active searches on startup
        this.restoreActiveSearches();
    }
    async restoreActiveSearches() {
        try {
            // Get all active sniper searches from database
            const activeSearches = db.prepare(`
        SELECT id, user_id, keyword_ids, cron_schedule 
        FROM sniper_searches 
        WHERE is_active = 1
      `).all();
            for (const searchRecord of activeSearches) {
                try {
                    const keywordIds = JSON.parse(searchRecord.keyword_ids || '[]');
                    // For each keyword in the search, create an individual search
                    for (const keywordId of keywordIds) {
                        const searchId = `user_${searchRecord.user_id}_kw_${keywordId}`;
                        // Skip if already restored
                        if (this.activeSearches.has(searchId)) {
                            continue;
                        }
                        console.log(`🔄 Restoring sniper search for user ${searchRecord.user_id}, keyword ${keywordId}`);
                        // Restore the search using existing database record instead of creating new one
                        await this.restoreSniperSearch(searchRecord.user_id, [keywordId], searchRecord.cron_schedule, searchRecord.id);
                    }
                }
                catch (parseError) {
                    console.error(`Error parsing keyword_ids for search ${searchRecord.id}:`, parseError);
                }
            }
        }
        catch (error) {
            console.error('Error restoring active searches:', error);
        }
    }
    async restoreSniperSearch(userId, keywordIds, cronSchedule, existingDbId) {
        try {
            // For individual keyword searches, we only handle one keyword at a time
            if (keywordIds.length !== 1) {
                return { success: false, error: 'Restoration only supports individual keyword searches' };
            }
            const keywordId = keywordIds[0];
            const searchId = `user_${userId}_kw_${keywordId}`;
            // Check if already running
            if (this.activeSearches.has(searchId)) {
                return { success: false, error: 'Sniper search already active for this keyword' };
            }
            // Validate cron schedule
            if (!cron.validate(cronSchedule)) {
                return { success: false, error: 'Invalid cron schedule' };
            }
            // Create the search object using existing database ID
            const sniperSearch = {
                id: searchId,
                userId,
                keywordIds,
                cronSchedule,
                isActive: true,
                totalRuns: 0,
                totalAlerts: 0,
                dbId: existingDbId // Use existing database record
            };
            // Create cron job
            const task = cron.schedule(cronSchedule, async () => {
                console.log(`🔄 Cron triggered for ${searchId} - starting execution`);
                try {
                    await this.executeSniperRun(searchId);
                }
                catch (error) {
                    console.error(`❌ Error in cron execution for ${searchId}:`, error);
                }
                console.log(`⏰ Cron execution finished for ${searchId} - next run scheduled`);
            }, {
                scheduled: false,
                timezone: 'Europe/London'
            });
            sniperSearch.task = task;
            this.activeSearches.set(searchId, sniperSearch);
            // Start the task
            task.start();
            console.log(`🎯 Restored sniper search ${searchId} (DB ID: ${existingDbId}) with schedule: ${cronSchedule}`);
            return { success: true };
        }
        catch (error) {
            console.error('Error restoring sniper search:', error);
            return { success: false, error: 'Failed to restore sniper search' };
        }
    }
    async startSniperSearch(userId, keywordIds, cronSchedule) {
        try {
            // For individual keyword searches, create unique search IDs
            const keywordId = keywordIds[0]; // Should only be one keyword now
            const searchId = `user_${userId}_kw_${keywordId}`;
            // Check if already running for this specific keyword
            if (this.activeSearches.has(searchId)) {
                return { success: false, error: 'Sniper search already active for this keyword' };
            }
            // Validate cron schedule
            if (!cron.validate(cronSchedule)) {
                return { success: false, error: 'Invalid cron schedule' };
            }
            // Get user info
            const user = db.prepare('SELECT role FROM users WHERE id = ? AND is_active = 1').get(userId);
            if (!user) {
                return { success: false, error: 'User not found or inactive' };
            }
            // Verify keywords belong to user
            const userKeywords = db.prepare(`
        SELECT id FROM keywords WHERE user_id = ? AND id IN (${keywordIds.map(() => '?').join(',')})
      `).all(userId, ...keywordIds);
            if (userKeywords.length !== keywordIds.length) {
                return { success: false, error: 'Invalid keyword selection' };
            }
            // Check Telegram config
            const telegramConfig = db.prepare(`
        SELECT user_id, bot_token, chat_id FROM user_telegram_config 
        WHERE user_id = ? AND is_active = 1
      `).get(userId);
            if (!telegramConfig) {
                return { success: false, error: 'Telegram configuration required' };
            }
            // Create database record first
            const dbResult = db.prepare(`
        INSERT INTO sniper_searches (
          user_id, keyword_ids, cron_schedule, is_active, 
          started_at, total_runs, total_alerts
        ) VALUES (?, ?, ?, 1, datetime('now'), 0, 0)
      `).run(userId, JSON.stringify(keywordIds), cronSchedule);
            const dbSearchId = Number(dbResult.lastInsertRowid);
            // Create sniper search with database ID
            const sniperSearch = {
                id: searchId, // Keep using user_X for in-memory tracking
                userId,
                keywordIds,
                cronSchedule,
                isActive: true,
                totalRuns: 0,
                totalAlerts: 0,
                dbId: dbSearchId // Store the database ID
            };
            // Create cron job
            const task = cron.schedule(cronSchedule, async () => {
                console.log(`🔄 Cron triggered for ${searchId} - starting execution`);
                try {
                    await this.executeSniperRun(searchId);
                }
                catch (error) {
                    console.error(`❌ Error in cron execution for ${searchId}:`, error);
                }
                console.log(`⏰ Cron execution finished for ${searchId} - next run scheduled`);
            }, {
                scheduled: false, // Don't start immediately
                timezone: 'Europe/London' // Adjust as needed
            });
            sniperSearch.task = task;
            this.activeSearches.set(searchId, sniperSearch);
            // Start the task
            task.start();
            console.log(`🎯 Started sniper search ${searchId} (DB ID: ${dbSearchId}) with schedule: ${cronSchedule}`);
            // Log the start
            insertLogWithLimits(userId, `Sniper search #${dbSearchId} started`);
            return { success: true, searchId: dbSearchId.toString() };
        }
        catch (error) {
            console.error('Error starting sniper search:', error);
            return { success: false, error: 'Failed to start sniper search' };
        }
    }
    async stopSniperSearch(userId) {
        try {
            // Stop all active searches for this user
            const userSearches = Array.from(this.activeSearches.keys()).filter(id => id.startsWith(`user_${userId}_`));
            if (userSearches.length === 0) {
                return { success: false, error: 'No active sniper searches found' };
            }
            let stoppedCount = 0;
            for (const searchId of userSearches) {
                const search = this.activeSearches.get(searchId);
                if (search) {
                    // Stop the cron task
                    if (search.task) {
                        search.task.stop();
                    }
                    // Remove from active searches
                    this.activeSearches.delete(searchId);
                    stoppedCount++;
                    console.log(`🛑 Stopped sniper search ${searchId}`);
                }
            }
            // Log the stop
            insertLogWithLimits(userId, `Stopped ${stoppedCount} sniper search${stoppedCount > 1 ? 'es' : ''}`);
            return { success: true };
        }
        catch (error) {
            console.error('Error stopping sniper search:', error);
            return { success: false, error: 'Failed to stop sniper search' };
        }
    }
    async stopSniperSearchById(searchId) {
        try {
            // Get the search from database
            const searchRecord = db.prepare(`
        SELECT id, user_id, keyword_ids, cron_schedule, is_active 
        FROM sniper_searches 
        WHERE id = ? AND is_active = 1
      `).get(searchId);
            if (!searchRecord) {
                return { success: false, error: 'Sniper search not found or already stopped' };
            }
            // Find the active search in memory by looking for the one with matching dbId
            let foundActiveSearch = null;
            let foundSearchKey = null;
            for (const [key, search] of this.activeSearches) {
                if (search.dbId === searchId) {
                    foundActiveSearch = search;
                    foundSearchKey = key;
                    break;
                }
            }
            if (foundActiveSearch && foundActiveSearch.task && foundSearchKey) {
                // Stop the cron task
                foundActiveSearch.task.stop();
                // Remove from active searches
                this.activeSearches.delete(foundSearchKey);
                console.log(`🛑 Stopped active sniper search ${foundSearchKey} (DB ID: ${searchId})`);
            }
            else {
                console.log(`⚠️ Sniper search ${searchId} not found in memory, but will mark as inactive in database`);
            }
            // Update database to mark as inactive
            const updateResult = db.prepare(`
        UPDATE sniper_searches 
        SET is_active = 0, stopped_at = datetime('now'), updated_at = datetime('now') 
        WHERE id = ?
      `).run(searchId);
            if (updateResult.changes === 0) {
                return { success: false, error: 'Failed to update sniper search in database' };
            }
            // Log the stop
            insertLogWithLimits(searchRecord.user_id, `Sniper search #${searchId} stopped`);
            console.log(`🛑 Stopped sniper search ID ${searchId} for user ${searchRecord.user_id}`);
            return { success: true };
        }
        catch (error) {
            console.error('Error stopping sniper search by ID:', error);
            return { success: false, error: 'Failed to stop sniper search' };
        }
    }
    async stopSniperSearchByKeyword(userId, keywordId) {
        try {
            const searchId = `user_${userId}_kw_${keywordId}`;
            const search = this.activeSearches.get(searchId);
            if (!search) {
                return { success: false, error: 'No active sniper search found for this keyword' };
            }
            // Stop the cron task
            if (search.task) {
                search.task.stop();
            }
            // Remove from active searches
            this.activeSearches.delete(searchId);
            console.log(`🛑 Stopped sniper search ${searchId} for keyword ${keywordId}`);
            // Update database to mark search as inactive
            if (search.dbId) {
                db.prepare(`
          UPDATE sniper_searches 
          SET is_active = 0, stopped_at = datetime('now'), updated_at = datetime('now') 
          WHERE id = ?
        `).run(search.dbId);
            }
            // Log the stop
            insertLogWithLimits(userId, `Stopped sniper search for keyword ID ${keywordId}`);
            return { success: true };
        }
        catch (error) {
            console.error('Error stopping sniper search by keyword:', error);
            return { success: false, error: 'Failed to stop sniper search' };
        }
    }
    async stopAllSniperSearches() {
        console.log('🛑 Stopping all sniper searches...');
        for (const [searchId, search] of this.activeSearches) {
            try {
                if (search.task) {
                    search.task.stop();
                    // Note: destroy() doesn't exist on ScheduledTask, stop() is sufficient
                }
                console.log(`🛑 Stopped sniper search ${searchId}`);
            }
            catch (error) {
                console.error(`Error stopping search ${searchId}:`, error);
            }
        }
        this.activeSearches.clear();
    }
    async executeSniperRun(searchId) {
        const search = this.activeSearches.get(searchId);
        if (!search || !search.isActive)
            return;
        // Check concurrent limit
        if (this.runningCount >= this.maxConcurrent) {
            console.log(`⏳ Sniper run ${searchId} delayed - concurrent limit reached`);
            return;
        }
        // Check global delay
        const now = Date.now();
        if (now - this.lastGlobalRun < this.globalDelay) {
            console.log(`⏳ Sniper run ${searchId} delayed - global rate limit`);
            return;
        }
        this.runningCount++;
        this.lastGlobalRun = now;
        search.lastRunAt = new Date();
        search.totalRuns++;
        try {
            console.log(`🎯 Executing sniper run for ${searchId}`);
            // Double-check that search is still active before proceeding
            if (!this.activeSearches.has(searchId)) {
                console.log(`🛑 Sniper run ${searchId} cancelled - search was stopped`);
                return;
            }
            // Get user role for configuration
            const user = db.prepare('SELECT role FROM users WHERE id = ?').get(search.userId);
            const config = getSniperConfig(user?.role || 'standard');
            // Get keywords
            const keywords = db.prepare(`
        SELECT * FROM keywords 
        WHERE user_id = ? AND id IN (${search.keywordIds.map(() => '?').join(',')})
      `).all(search.userId, ...search.keywordIds);
            // Get Telegram config
            const telegramConfig = db.prepare(`
        SELECT bot_token, chat_id FROM user_telegram_config 
        WHERE user_id = ? AND is_active = 1
      `).get(search.userId);
            let apiCallsUsed = 0;
            let alertsSent = 0;
            for (const keyword of keywords) {
                // Check if search was stopped during execution
                if (!this.activeSearches.has(searchId)) {
                    console.log(`🛑 Sniper run ${searchId} cancelled mid-execution - search was stopped`);
                    return;
                }
                if (apiCallsUsed >= config.maxApiCalls) {
                    console.log(`⚠️ API call limit reached for user ${search.userId} (${apiCallsUsed}/${config.maxApiCalls})`);
                    break;
                }
                try {
                    // Wait between keywords
                    if (keywords.indexOf(keyword) > 0) {
                        await this.sleep(config.keywordDelay);
                    }
                    // Check again after sleep
                    if (!this.activeSearches.has(searchId)) {
                        console.log(`🛑 Sniper run ${searchId} cancelled after keyword delay - search was stopped`);
                        return;
                    }
                    // Build enhanced search query with category context
                    const searchQuery = this.buildSearchQuery(keyword);
                    console.log(`🔍 Searching for keyword: "${keyword.term}" with enhanced query: "${searchQuery}"`);
                    // Calculate search window - look back from now to ensure we don't miss items
                    // Use a reasonable window based on cron frequency to avoid missing items
                    const now = new Date();
                    const windowMinutes = this.getSearchWindowMinutes(search.cronSchedule);
                    const fromTime = new Date(now.getTime() - windowMinutes * 60 * 1000);
                    console.log(`🔍 Searching "${searchQuery}" for items listed in last ${windowMinutes} minutes`);
                    // Search eBay using API key rotation
                    await this.sleep(config.apiCallDelay);
                    // Check again after API call delay
                    if (!this.activeSearches.has(searchId)) {
                        console.log(`🛑 Sniper run ${searchId} cancelled before API call - search was stopped`);
                        return;
                    }
                    // Parse exclude sellers from JSON
                    let excludeSellers = [];
                    if (keyword.exclude_sellers) {
                        try {
                            const parsed = JSON.parse(keyword.exclude_sellers);
                            if (Array.isArray(parsed)) {
                                excludeSellers = parsed.filter(s => s && typeof s === 'string');
                            }
                        }
                        catch (error) {
                            console.error('Error parsing exclude_sellers:', error);
                        }
                    }
                    const searchResults = await searchNewlyListedWithRotation(searchQuery, {
                        limit: 20,
                        minPrice: keyword.min_price || undefined,
                        maxPrice: keyword.max_price || undefined,
                        format: keyword.listing_format,
                        categoryId: keyword.category_id || undefined,
                        sellerUsername: keyword.seller_username || undefined,
                        sellerInclude: keyword.seller_include === 1,
                        excludeSellers: excludeSellers.length > 0 ? excludeSellers : undefined,
                        condition: keyword.condition_filter || undefined,
                        location: keyword.location_filter || undefined,
                        shipping: keyword.shipping_filter || undefined,
                        startFromISO: fromTime.toISOString(),
                        startToISO: now.toISOString(),
                        environment: process.env.EBAY_ENV || 'PROD',
                        user_id: search.userId,
                        keyword_term: keyword.term
                    });
                    apiCallsUsed++;
                    // Check again after API call
                    if (!this.activeSearches.has(searchId)) {
                        console.log(`🛑 Sniper run ${searchId} cancelled after API call - search was stopped`);
                        return;
                    }
                    // Handle both array response and object with itemSummaries
                    const items = Array.isArray(searchResults) ? searchResults : searchResults?.itemSummaries || [];
                    if (!items.length) {
                        console.log(`📭 No items found for keyword: "${keyword.term}"`);
                        continue;
                    }
                    console.log(`📦 Found ${items.length} items for keyword: "${keyword.term}"`);
                    // Process each item
                    for (const item of items) {
                        // Check if search was stopped during item processing
                        if (!this.activeSearches.has(searchId)) {
                            console.log(`🛑 Sniper run ${searchId} cancelled during item processing - search was stopped`);
                            return;
                        }
                        try {
                            if (!item.itemId)
                                continue;
                            // Check if we've seen this item before for this keyword
                            const seenBefore = db.prepare(`
                SELECT id FROM seen_items WHERE keyword_id = ? AND item_id = ?
              `).get(keyword.id, item.itemId);
                            if (seenBefore) {
                                continue; // Skip already seen items
                            }
                            // Check if item matches filters
                            if (!this.matchesFilters(item, keyword)) {
                                continue;
                            }
                            // Mark as seen
                            db.prepare(`
                INSERT OR IGNORE INTO seen_items (keyword_id, item_id, first_seen) 
                VALUES (?, ?, datetime('now'))
              `).run(keyword.id, item.itemId);
                            // Also mark in global seen to avoid duplicates across keywords
                            db.prepare(`
                INSERT OR IGNORE INTO user_seen_global (user_id, item_id, first_seen_at) 
                VALUES (?, ?, datetime('now'))
              `).run(search.userId, item.itemId);
                            console.log(`🚨 NEW LISTING FOUND: ${item.title} - ${item.price?.value} ${item.price?.currency}`);
                            // Debug: Log available image fields
                            console.log(`🔍 Image fields - imageUrl: ${item.imageUrl}, thumbnailUrl: ${item.thumbnailUrl}`);
                            console.log(`🔍 Full item object keys:`, Object.keys(item));
                            console.log(`🔍 Raw item data:`, JSON.stringify(item, null, 2));
                            // Try to get item details with images if not available in search results
                            let imageUrl = item.imageUrl || item.thumbnailUrl;
                            if (!imageUrl) {
                                try {
                                    console.log(`🔍 No image in search results, fetching item details for ${item.itemId}`);
                                    const itemDetails = await getItemDetailsWithRotation(item.itemId, {
                                        environment: process.env.EBAY_ENV || 'PROD',
                                        user_id: search.userId,
                                        keyword_term: keyword.term
                                    });
                                    // Check if item details has image information
                                    if (itemDetails.image?.imageUrl) {
                                        imageUrl = itemDetails.image.imageUrl;
                                        console.log(`✅ Found image in item details: ${imageUrl}`);
                                    }
                                    else if (itemDetails.thumbnailImages?.[0]?.imageUrl) {
                                        imageUrl = itemDetails.thumbnailImages[0].imageUrl;
                                        console.log(`✅ Found thumbnail in item details: ${imageUrl}`);
                                    }
                                    else {
                                        console.log(`❌ No image found in item details either`);
                                    }
                                }
                                catch (detailError) {
                                    console.log(`❌ Failed to fetch item details: ${detailError.message}`);
                                }
                            }
                            // Send Telegram alert with image if available
                            const alertMessage = this.formatAlertMessage(item, keyword);
                            await this.sleep(config.telegramDelay);
                            // Check again after telegram delay
                            if (!this.activeSearches.has(searchId)) {
                                console.log(`🛑 Sniper run ${searchId} cancelled before sending alert - search was stopped`);
                                return;
                            }
                            let telegramResult;
                            if (imageUrl) {
                                // Send photo with caption
                                console.log(`📸 Sending alert with image: ${imageUrl}`);
                                telegramResult = await sendTelegramPhoto(telegramConfig.bot_token, telegramConfig.chat_id, imageUrl, alertMessage);
                            }
                            else {
                                // Send text-only message
                                console.log(`📝 Sending text-only alert (no image available)`);
                                telegramResult = await sendTelegram(telegramConfig.bot_token, telegramConfig.chat_id, alertMessage);
                            }
                            if (telegramResult.ok) {
                                alertsSent++;
                                console.log(`✅ Alert sent for item: ${item.title}`);
                            }
                            else {
                                console.error(`❌ Failed to send alert: ${telegramResult.description}`);
                            }
                            // Log the alert with user_id and image_url
                            const alertResult = db.prepare(`
                INSERT INTO alerts_log (
                  keyword_id, item_id, title, description, price_value, 
                  price_currency, listing_format, url, sent_at, user_id, image_url
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?, ?)
              `).run(keyword.id, item.itemId, item.title, item.shortDescription || '', item.price?.value || '', item.price?.currency || '', item.buyingOptions?.[0]?.type || '', item.itemWebUrl || '', keyword.user_id, imageUrl || null);
                            // Broadcast new alert to live subscribers
                            try {
                                const newAlert = {
                                    id: Number(alertResult.lastInsertRowid),
                                    itemId: item.itemId,
                                    title: item.title,
                                    description: item.shortDescription || '',
                                    price: {
                                        value: item.price?.value || '',
                                        currency: item.price?.currency || ''
                                    },
                                    listingFormat: item.buyingOptions?.[0]?.type || '',
                                    url: item.itemWebUrl || '',
                                    sentAt: new Date().toISOString(),
                                    keyword: keyword.term,
                                    imageUrl: imageUrl || null
                                };
                                // Import the broadcast function dynamically to avoid circular imports
                                const { broadcastNewAlert } = await import('./server.js');
                                broadcastNewAlert(keyword.user_id, {
                                    type: 'new_alert',
                                    alert: newAlert
                                });
                            }
                            catch (broadcastError) {
                                console.log('Failed to broadcast alert:', broadcastError.message);
                            }
                            // Wait between alerts to avoid spam
                            if (alertsSent < items.length) {
                                await this.sleep(config.alertDelay);
                            }
                        }
                        catch (itemError) {
                            console.error('Error processing item:', itemError);
                        }
                    }
                }
                catch (keywordError) {
                    console.error(`Error searching keyword "${keyword.term}":`, keywordError);
                    // Log the error
                    insertLogWithLimits(search.userId, `Error searching "${keyword.term}"`, keywordError instanceof Error ? keywordError.message : String(keywordError), keyword.id);
                }
            }
            // Final check before logging completion
            if (this.activeSearches.has(searchId)) {
                search.totalAlerts += alertsSent;
                // Update the database with the new total alerts count
                if (search.dbId && alertsSent > 0) {
                    db.prepare(`
            UPDATE sniper_searches 
            SET total_alerts = total_alerts + ?, last_run_at = datetime('now')
            WHERE id = ?
          `).run(alertsSent, search.dbId);
                }
                console.log(`✅ Sniper run completed for ${searchId}: ${apiCallsUsed} API calls, ${alertsSent} alerts sent`);
                console.log(`🔄 Search ${searchId} remains active - next run: ${search.cronSchedule}`);
                // Log successful run with more details
                const windowMinutes = this.getSearchWindowMinutes(search.cronSchedule);
                insertLogWithLimits(search.userId, `Sniper scan completed: ${apiCallsUsed} API calls, ${alertsSent} new listings found (${windowMinutes}min window)`);
            }
            else {
                console.log(`🛑 Sniper run ${searchId} was stopped during execution`);
            }
        }
        catch (error) {
            console.error(`Error in sniper run ${searchId}:`, error);
            // Log the error only if search is still active
            if (this.activeSearches.has(searchId)) {
                insertLogWithLimits(search.userId, 'Sniper scan error', error instanceof Error ? error.message : String(error));
            }
        }
        finally {
            this.runningCount--;
        }
    }
    matchesFilters(item, keyword) {
        try {
            // Price filters
            if (keyword.min_price !== null || keyword.max_price !== null) {
                const itemPrice = parseFloat(item.price?.value || '0');
                if (keyword.min_price !== null && keyword.min_price !== undefined && itemPrice < keyword.min_price)
                    return false;
                if (keyword.max_price !== null && keyword.max_price !== undefined && itemPrice > keyword.max_price)
                    return false;
            }
            // Listing format filter
            if (keyword.listing_format) {
                const itemFormat = item.buyingOptions?.[0]?.type;
                if (keyword.listing_format === 'AUCTION' && itemFormat !== 'AUCTION')
                    return false;
                if (keyword.listing_format === 'FIXED_PRICE' && itemFormat !== 'FIXED_PRICE')
                    return false;
            }
            // Include terms filter
            if (keyword.include_terms) {
                try {
                    const includeTerms = JSON.parse(keyword.include_terms);
                    const itemText = `${item.title} ${item.shortDescription || ''}`.toLowerCase();
                    const matchMode = keyword.match_mode || 'ANY';
                    if (matchMode === 'ALL') {
                        if (!includeTerms.every(term => itemText.includes(term.toLowerCase())))
                            return false;
                    }
                    else if (matchMode === 'ANY') {
                        if (!includeTerms.some(term => itemText.includes(term.toLowerCase())))
                            return false;
                    }
                }
                catch (e) {
                    // Invalid JSON, skip filter
                }
            }
            // Exclude terms filter
            if (keyword.exclude_terms) {
                try {
                    const excludeTerms = JSON.parse(keyword.exclude_terms);
                    const itemText = `${item.title} ${item.shortDescription || ''}`.toLowerCase();
                    if (excludeTerms.some(term => itemText.includes(term.toLowerCase())))
                        return false;
                }
                catch (e) {
                    // Invalid JSON, skip filter
                }
            }
            // Seller filter
            if (keyword.seller_username) {
                const sellerName = item.seller?.username?.toLowerCase();
                const filterSeller = keyword.seller_username.toLowerCase();
                if (keyword.seller_include === 1) {
                    // Include only this seller
                    if (sellerName !== filterSeller)
                        return false;
                }
                else {
                    // Exclude this seller
                    if (sellerName === filterSeller)
                        return false;
                }
            }
            return true;
        }
        catch (error) {
            console.error('Error applying filters:', error);
            return true; // Default to include if filter error
        }
    }
    formatAlertMessage(item, keyword) {
        const title = item.title || 'No title';
        const price = item.price ? `${item.price.value} ${item.price.currency}` : 'Price not available';
        const url = item.itemWebUrl || '#';
        const condition = item.condition || 'Unknown condition';
        const format = item.buyingOptions?.[0]?.type || 'Unknown format';
        const timestamp = new Date().toLocaleString('en-GB');
        // Convert format to BIN or Auction
        const formatDisplay = format.toLowerCase().includes('fixed') ? 'BIN' :
            format.toLowerCase().includes('auction') ? 'Auction' :
                format;
        return `🎯 Sniper Alert for *${keyword.term}*

📝 ${title}

💰 Price: £${price.replace(/[^\d.,]/g, '').replace(',', '.')}
🏷️ Condition: ${condition}
🛒 Format: ${formatDisplay}

🔗 <a href="${url}">View Item</a>

⚡ Sniper Alert info: Found by the Sniper @ ${timestamp}`;
    }
    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
    buildSearchQuery(keyword) {
        let query = keyword.term;
        // If a category is specified, enhance the search query with category-specific terms
        if (keyword.category_name) {
            const categoryName = keyword.category_name.toLowerCase();
            // Add category-specific context to the search query
            if (categoryName.includes('number plate') || categoryName.includes('license plate')) {
                // For number plates, add relevant terms to narrow the search
                query = `${keyword.term} number plate registration`;
            }
            else if (categoryName.includes('car') || categoryName.includes('vehicle') || categoryName.includes('automotive')) {
                // For automotive, add vehicle context
                query = `${keyword.term} car vehicle automotive`;
            }
            else if (categoryName.includes('clothing') || categoryName.includes('fashion')) {
                // For clothing, add fashion context
                query = `${keyword.term} clothing fashion apparel`;
            }
            else if (categoryName.includes('electronics') || categoryName.includes('tech')) {
                // For electronics, add tech context
                query = `${keyword.term} electronics technology`;
            }
            else if (categoryName.includes('collectible') || categoryName.includes('antique')) {
                // For collectibles, add collectible context
                query = `${keyword.term} collectible vintage antique`;
            }
            else if (categoryName.includes('jewelry') || categoryName.includes('watch')) {
                // For jewelry, add jewelry context
                query = `${keyword.term} jewelry watch ring necklace`;
            }
            else if (categoryName.includes('book') || categoryName.includes('media')) {
                // For books/media, add media context
                query = `${keyword.term} book media cd dvd`;
            }
            else if (categoryName.includes('home') || categoryName.includes('garden')) {
                // For home/garden, add home context
                query = `${keyword.term} home garden furniture`;
            }
            else if (categoryName.includes('sport') || categoryName.includes('fitness')) {
                // For sports, add sports context
                query = `${keyword.term} sports fitness exercise`;
            }
            else if (categoryName.includes('toy') || categoryName.includes('game')) {
                // For toys/games, add toy context
                query = `${keyword.term} toy game children kids`;
            }
            else {
                // For other categories, add the category name to the query
                query = `${keyword.term} ${categoryName}`;
            }
        }
        // Add include terms if specified
        if (keyword.include_terms) {
            try {
                const includeTerms = JSON.parse(keyword.include_terms);
                if (includeTerms.length > 0) {
                    query += ` ${includeTerms.join(' ')}`;
                }
            }
            catch (e) {
                // Invalid JSON, skip
            }
        }
        return query.trim();
    }
    getSearchWindowMinutes(cronSchedule) {
        // Parse common cron patterns to determine appropriate search window
        // Add some buffer to ensure we don't miss items due to timing
        if (cronSchedule.startsWith('*/1 '))
            return 5; // Every minute -> 5min window
        if (cronSchedule.startsWith('*/2 '))
            return 8; // Every 2 minutes -> 8min window  
        if (cronSchedule.startsWith('*/5 '))
            return 15; // Every 5 minutes -> 15min window
        if (cronSchedule.startsWith('*/10 '))
            return 25; // Every 10 minutes -> 25min window
        if (cronSchedule.startsWith('*/15 '))
            return 35; // Every 15 minutes -> 35min window
        if (cronSchedule.startsWith('*/30 '))
            return 60; // Every 30 minutes -> 1hr window
        if (cronSchedule.startsWith('0 '))
            return 120; // Hourly -> 2hr window
        // For custom/complex cron schedules, use a conservative 30-minute window
        return 30;
    }
    // Public methods for monitoring
    getActiveSearches() {
        return Array.from(this.activeSearches.values());
    }
    getSearchById(searchId) {
        return this.activeSearches.get(searchId);
    }
    getUserSearch(userId) {
        return this.activeSearches.get(`user_${userId}`);
    }
    getStats() {
        const searches = Array.from(this.activeSearches.values());
        return {
            totalActiveSearches: searches.length,
            totalRuns: searches.reduce((sum, s) => sum + s.totalRuns, 0),
            totalAlerts: searches.reduce((sum, s) => sum + s.totalAlerts, 0),
            runningCount: this.runningCount,
            maxConcurrent: this.maxConcurrent,
            globalDelay: this.globalDelay,
        };
    }
}
// Export singleton instance
export const sniperService = new SniperService();
export default sniperService;

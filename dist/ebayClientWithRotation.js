// src/ebayClientWithRotation.ts
import axios from "axios";
import { getBestApiKey, logApiCall, updateApiKeyUsage } from "./apiKeyManager.js";
import { getAppToken } from "./ebay.js";
/* ---------- rate limit circuit breaker ---------- */
let rateLimitBlockedUntil = 0;
const RATE_LIMIT_BLOCK_DURATION = 60000; // 1 minute block after 429
function isRateLimitBlocked() {
    return Date.now() < rateLimitBlockedUntil;
}
function setRateLimitBlocked() {
    rateLimitBlockedUntil = Date.now() + RATE_LIMIT_BLOCK_DURATION;
    console.log(`Rate limit circuit breaker activated, blocking requests for ${RATE_LIMIT_BLOCK_DURATION / 1000}s`);
}
/* ---------- endpoints ---------- */
function tokenUrl(env) {
    return env === "PROD"
        ? "https://api.ebay.com/identity/v1/oauth2/token"
        : "https://api.sandbox.ebay.com/identity/v1/oauth2/token";
}
function browseBase(env) {
    return env === "PROD"
        ? "https://api.ebay.com/buy/browse/v1"
        : "https://api.sandbox.ebay.com/buy/browse/v1";
}
/* ---------- enhanced retry helper with API key rotation ---------- */
async function withRetryAndRotation(fn, tries = 3, baseDelayMs = 300, environment = 'PROD') {
    // Check if we're currently blocked due to rate limiting
    if (isRateLimitBlocked()) {
        const remainingBlock = Math.ceil((rateLimitBlockedUntil - Date.now()) / 1000);
        throw new Error(`Rate limit circuit breaker active, please wait ${remainingBlock}s before retrying`);
    }
    let lastError;
    let usedApiKeys = [];
    for (let i = 0; i < tries; i++) {
        // Get the best available API key (excluding ones we've already tried)
        const apiKey = getBestApiKey(environment);
        if (!apiKey) {
            throw new Error('No active API keys available');
        }
        // Skip if we've already tried this key
        if (usedApiKeys.includes(apiKey.id)) {
            continue;
        }
        usedApiKeys.push(apiKey.id);
        try {
            const result = await fn(apiKey);
            // Log successful call
            logApiCall({
                api_key_id: apiKey.id,
                endpoint: 'api_call',
                method: 'GET',
                status_code: 200,
                response_time_ms: 0 // Will be updated by caller if available
            });
            // Update usage
            updateApiKeyUsage(apiKey.id, {
                daily_calls_used: apiKey.daily_calls_used + 1,
                total_calls: apiKey.total_calls + 1,
                last_used_at: new Date().toISOString()
            });
            return result;
        }
        catch (e) {
            lastError = e;
            const status = e?.response?.status;
            // Log the failed call
            logApiCall({
                api_key_id: apiKey.id,
                endpoint: 'api_call',
                method: 'GET',
                status_code: status || 500,
                response_time_ms: 0,
                error_message: e.message
            });
            // Update error count
            updateApiKeyUsage(apiKey.id, {
                total_errors: apiKey.total_errors + 1,
                last_429_error_at: status === 429 ? new Date().toISOString() : undefined
            });
            // Don't retry on non-retryable errors
            if (status !== 429 && !(status >= 500 && status < 600)) {
                throw e;
            }
            // For 429 (rate limit) errors, use much longer delays and activate circuit breaker
            if (status === 429) {
                setRateLimitBlocked(); // Activate circuit breaker
                // eBay rate limits: use exponential backoff starting from 2 seconds
                const delay = Math.max(2000, baseDelayMs * Math.pow(3, i)) + Math.floor(Math.random() * 1000);
                console.log(`Rate limited (429) on API key ${apiKey.name}, retrying in ${Math.round(delay / 1000)}s (attempt ${i + 1}/${tries})`);
                await new Promise((r) => setTimeout(r, delay));
            }
            else {
                // For 5xx errors, use standard exponential backoff
                const delay = baseDelayMs * Math.pow(2, i) + Math.floor(Math.random() * 150);
                await new Promise((r) => setTimeout(r, delay));
            }
        }
    }
    throw lastError;
}
/* ---------- enhanced auth with rotation ---------- */
export async function getAppTokenWithRotation(environment = 'PROD') {
    const apiKey = getBestApiKey(environment);
    if (!apiKey) {
        throw new Error("No active API keys available");
    }
    const startTime = Date.now();
    try {
        const token = await getAppToken(apiKey.environment, apiKey.client_id, apiKey.client_secret);
        const responseTime = Date.now() - startTime;
        // Log successful token request
        logApiCall({
            api_key_id: apiKey.id,
            endpoint: '/identity/v1/oauth2/token',
            method: 'POST',
            status_code: 200,
            response_time_ms: responseTime
        });
        // Update usage
        updateApiKeyUsage(apiKey.id, {
            daily_calls_used: apiKey.daily_calls_used + 1,
            total_calls: apiKey.total_calls + 1,
            last_used_at: new Date().toISOString()
        });
        return { token, apiKey };
    }
    catch (error) {
        const responseTime = Date.now() - startTime;
        // Log failed token request
        logApiCall({
            api_key_id: apiKey.id,
            endpoint: '/identity/v1/oauth2/token',
            method: 'POST',
            status_code: error.response?.status || 500,
            response_time_ms: responseTime,
            error_message: error.message
        });
        // Update error count
        updateApiKeyUsage(apiKey.id, {
            total_errors: apiKey.total_errors + 1,
            last_429_error_at: error.response?.status === 429 ? new Date().toISOString() : undefined
        });
        throw error;
    }
}
/* ---------- enhanced search with rotation ---------- */
export async function searchNewlyListedWithRotation(q, options = {}) {
    const { limit = 200, minPrice, maxPrice, format, startFromISO, startToISO, categoryId, sellerUsername, sellerInclude, excludeSellers, condition, location, shipping, environment = 'PROD', user_id, keyword_term } = options;
    return withRetryAndRotation(async (apiKey) => {
        const { token } = await getAppTokenWithRotation(apiKey.environment);
        const params = new URLSearchParams();
        params.set("q", q);
        params.set("limit", String(limit));
        params.set("sort", "newlyListed");
        params.set("marketplace_id", "3"); // eBay UK marketplace
        if (minPrice !== undefined)
            params.set("filter", `price:[${minPrice}..]`);
        if (maxPrice !== undefined) {
            const existingFilter = params.get("filter");
            params.set("filter", existingFilter ? `${existingFilter},price:[..${maxPrice}]` : `price:[..${maxPrice}]`);
        }
        if (format)
            params.set("filter", `${params.get("filter") || ""},buyingOptions:{${format}}`);
        if (startFromISO)
            params.set("filter", `${params.get("filter") || ""},listingStartDate:[${startFromISO}..]`);
        if (startToISO)
            params.set("filter", `${params.get("filter") || ""},listingStartDate:[..${startToISO}]`);
        if (categoryId) {
            const existingFilter = params.get("filter");
            params.set("filter", existingFilter ? `${existingFilter},categoryIds:{${categoryId}}` : `categoryIds:{${categoryId}}`);
        }
        if (sellerUsername) {
            const sellerFilter = sellerInclude ? `sellerName:{${sellerUsername}}` : `-sellerName:{${sellerUsername}}`;
            params.set("filter", `${params.get("filter") || ""},${sellerFilter}`);
        }
        // Handle multiple excluded sellers
        if (excludeSellers && Array.isArray(excludeSellers) && excludeSellers.length > 0) {
            const excludeFilters = excludeSellers.map(seller => `-sellerName:{${seller}}`).join(',');
            params.set("filter", `${params.get("filter") || ""},${excludeFilters}`);
        }
        if (condition)
            params.set("filter", `${params.get("filter") || ""},conditionIds:{${condition}}`);
        if (location)
            params.set("filter", `${params.get("filter") || ""},itemLocationCountry:{${location}}`);
        if (shipping)
            params.set("filter", `${params.get("filter") || ""},shippingOptions:{${shipping}}`);
        const startTime = Date.now();
        const { data } = await axios.get(`${browseBase(apiKey.environment)}/item_summary/search?${params}`, {
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                "X-EBAY-C-MARKETPLACE-ID": "EBAY_GB",
            },
            timeout: 30000,
        });
        const responseTime = Date.now() - startTime;
        // Log the search request
        logApiCall({
            api_key_id: apiKey.id,
            endpoint: '/buy/browse/v1/item_summary/search',
            method: 'GET',
            status_code: 200,
            response_time_ms: responseTime,
            user_id,
            keyword_term
        });
        return data?.itemSummaries || [];
    }, 3, 300, environment);
}
/* ---------- enhanced item details with rotation ---------- */
export async function getItemDetailsWithRotation(itemId, options = {}) {
    const { environment = 'PROD', user_id, keyword_term } = options;
    return withRetryAndRotation(async (apiKey) => {
        const { token } = await getAppTokenWithRotation(apiKey.environment);
        const startTime = Date.now();
        const { data } = await axios.get(`${browseBase(apiKey.environment)}/item/${itemId}?marketplace_id=3`, {
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                "X-EBAY-C-MARKETPLACE-ID": "EBAY_GB",
            },
            timeout: 30000,
        });
        const responseTime = Date.now() - startTime;
        // Log the item details request
        logApiCall({
            api_key_id: apiKey.id,
            endpoint: `/buy/browse/v1/item/${itemId}`,
            method: 'GET',
            status_code: 200,
            response_time_ms: responseTime,
            user_id,
            keyword_term
        });
        return data;
    }, 3, 300, environment);
}
/* ---------- utility functions ---------- */
function buyingOptionsToFormat(buyingOptions) {
    if (!buyingOptions || buyingOptions.length === 0)
        return null;
    const hasAuction = buyingOptions.some(opt => opt.buyingOptionType === "AUCTION");
    const hasFixed = buyingOptions.some(opt => opt.buyingOptionType === "FIXED_PRICE");
    if (hasAuction && hasFixed)
        return null; // Mixed
    if (hasAuction)
        return "AUCTION";
    if (hasFixed)
        return "FIXED_PRICE";
    return null;
}
/* ---------- export the enhanced functions ---------- */
export { getAppTokenWithRotation as getAppToken, searchNewlyListedWithRotation as searchNewlyListed, getItemDetailsWithRotation as getItemDetails, buyingOptionsToFormat };

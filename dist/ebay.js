import axios from "axios";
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
/* ---------- enhanced retry helper with better rate limit handling (429/5xx) ---------- */
async function withRetry(fn, tries = 3, baseDelayMs = 300) {
    // Check if we're currently blocked due to rate limiting
    if (isRateLimitBlocked()) {
        const remainingBlock = Math.ceil((rateLimitBlockedUntil - Date.now()) / 1000);
        throw new Error(`Rate limit circuit breaker active, please wait ${remainingBlock}s before retrying`);
    }
    let last;
    for (let i = 0; i < tries; i++) {
        try {
            return await fn();
        }
        catch (e) {
            last = e;
            const s = e?.response?.status;
            // Don't retry on non-retryable errors
            if (s !== 429 && !(s >= 500 && s < 600))
                throw e;
            // For 429 (rate limit) errors, use much longer delays and activate circuit breaker
            if (s === 429) {
                setRateLimitBlocked(); // Activate circuit breaker
                // eBay rate limits: use exponential backoff starting from 2 seconds
                const delay = Math.max(2000, baseDelayMs * Math.pow(3, i)) + Math.floor(Math.random() * 1000);
                console.log(`Rate limited (429), retrying in ${Math.round(delay / 1000)}s (attempt ${i + 1}/${tries})`);
                await new Promise((r) => setTimeout(r, delay));
            }
            else {
                // For 5xx errors, use standard exponential backoff
                const delay = baseDelayMs * Math.pow(2, i) + Math.floor(Math.random() * 150);
                await new Promise((r) => setTimeout(r, delay));
            }
        }
    }
    throw last;
}
/* ---------- auth ---------- */
export async function getAppToken(env, clientId, clientSecret, scope) {
    if (!clientId || !clientSecret)
        throw new Error("Missing EBAY_CLIENT_ID or EBAY_CLIENT_SECRET");
    const basic = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
    const params = new URLSearchParams();
    params.set("grant_type", "client_credentials");
    params.set("scope", scope || "https://api.ebay.com/oauth/api_scope");
    const { data } = await withRetry(() => axios.post(tokenUrl(env), params.toString(), {
        headers: {
            Authorization: `Basic ${basic}`,
            "Content-Type": "application/x-www-form-urlencoded",
        },
        timeout: 15000,
    }));
    if (!data?.access_token || typeof data.access_token !== "string") {
        throw new Error("Failed to obtain eBay access_token");
    }
    return data.access_token;
}
/* ---------- search (NEW + time-window + optional filters) ---------- */
/**
 * @typedef {Object} SearchOptions
 * @property {number=} limit
 * @property {number=} minPrice   // GBP
 * @property {number=} maxPrice   // GBP
 * @property {"AUCTION"|"FIXED_PRICE"=} format
 * @property {string=} startFromISO  // ISO 8601 (UTC)
 * @property {string=} startToISO    // ISO 8601 (UTC)
 * @property {string=} categoryId    // eBay category ID
 * @property {string=} sellerUsername // Seller username (include/exclude)
 * @property {boolean=} sellerInclude // true to include seller, false to exclude
 * @property {string=} condition     // NEW, USED, FOR_PARTS, etc.
 * @property {string=} location      // Item location filter
 * @property {string=} shipping      // Shipping filter
 */
function buildFilter(opts) {
    if (!opts)
        return undefined;
    const parts = [];
    // price range
    if (opts.minPrice != null || opts.maxPrice != null) {
        const min = opts.minPrice != null ? opts.minPrice : "";
        const max = opts.maxPrice != null ? opts.maxPrice : "";
        parts.push(`price:[${min}..${max}]`);
    }
    // listing format
    if (opts.format)
        parts.push(`buyingOptions:{${opts.format}}`);
    // category filter
    if (opts.categoryId)
        parts.push(`categoryIds:{${opts.categoryId}}`);
    // seller filter
    if (opts.sellerUsername) {
        const sellerFilter = opts.sellerInclude ?
            `sellerUsernames:{${opts.sellerUsername}}` :
            `-sellerUsernames:{${opts.sellerUsername}}`;
        parts.push(sellerFilter);
    }
    // condition filter
    if (opts.condition)
        parts.push(`conditions:{${opts.condition}}`);
    // location filter (if supported by eBay API)
    if (opts.location)
        parts.push(`itemLocationCountry:{${opts.location}}`);
    // shipping filter (if supported by eBay API)
    if (opts.shipping)
        parts.push(`shippingOptions:{${opts.shipping}}`);
    // Limit results by when the item record was created in eBay (works with Browse)
    // NOTE: itemStartDate is not a valid Browse search filter. Use itemCreationDate.
    if (opts.startFromISO || opts.startToISO) {
        const from = opts.startFromISO ?? "";
        const to = opts.startToISO ?? "";
        parts.push(`itemCreationDate:[${from}..${to}]`);
    }
    return parts.length ? parts.join(",") : undefined;
}
/**
 * Search newly listed items (Browse API).
 * Returns item summaries including itemCreationDate & itemOriginDate.
 */
export async function searchNewlyListed(env, bearerToken, query, opts, logCallback) {
    const base = browseBase(env);
    const params = {
        q: query,
        // Browse accepts "newlyListed" as the sort key for newest-first
        sort: "newlyListed",
        limit: (opts && opts.limit) || 20,
        marketplace_id: "3", // eBay UK marketplace
        fieldgroups: "EXTENDED", // Include additional fields like images
    };
    const filter = buildFilter(opts);
    if (filter)
        params.filter = filter;
    const startTime = Date.now();
    let statusCode = 200;
    let errorMessage;
    let data;
    try {
        const response = await withRetry(() => axios.get(`${base}/item_summary/search`, {
            params,
            headers: {
                Authorization: `Bearer ${bearerToken}`,
                "X-EBAY-C-MARKETPLACE-ID": "EBAY_GB", // UK site
            },
            timeout: 15000,
        }));
        data = response.data;
        const responseTime = Date.now() - startTime;
        if (logCallback) {
            logCallback('/item_summary/search', 'GET', statusCode, responseTime);
        }
    }
    catch (error) {
        const responseTime = Date.now() - startTime;
        statusCode = error?.response?.status || 500;
        errorMessage = error?.message || 'Unknown error';
        if (logCallback) {
            logCallback('/item_summary/search', 'GET', statusCode, responseTime, errorMessage);
        }
        throw error;
    }
    const itemSummaries = data?.itemSummaries || [];
    const items = itemSummaries.map((s, index) => {
        // Debug: Log the raw item structure for first item
        if (index === 0) {
            console.log('🔍 Raw eBay API item structure:', JSON.stringify(s, null, 2));
        }
        return {
            itemId: s.itemId,
            title: s.title,
            price: s.price ? { value: s.price.value, currency: s.price.currency } : null,
            buyingOptions: s.buyingOptions || [],
            itemWebUrl: s.itemWebUrl || (s.legacyItemId ? `https://www.ebay.co.uk/itm/${s.legacyItemId}` : ""),
            // Include image URLs for Telegram alerts - try multiple possible fields
            imageUrl: s.image?.imageUrl || s.thumbnailImages?.[0]?.imageUrl || s.pictureDetails?.pictureURL?.[0] || null,
            thumbnailUrl: s.thumbnailImages?.[0]?.imageUrl || s.image?.imageUrl || s.pictureDetails?.pictureURL?.[0] || null,
            condition: s.condition || null,
            seller: s.seller || null,
            itemLocation: s.itemLocation || null,
            // IMPORTANT: keep the date fields so server.ts can log/display them
            itemCreationDate: s.itemCreationDate || null,
            itemOriginDate: s.itemOriginDate || null,
            // optional raw for debugging
            // _raw: s,
        };
    });
    return items;
}
/* ---------- details (description + pass-through dates if present) ---------- */
export async function getItemDetails(env, bearerToken, itemId, logCallback) {
    const base = browseBase(env);
    const startTime = Date.now();
    let statusCode = 200;
    let errorMessage;
    try {
        const { data } = await withRetry(() => axios.get(`${base}/item/${encodeURIComponent(itemId)}?fieldgroups=EXTENDED&marketplace_id=3`, {
            headers: {
                Authorization: `Bearer ${bearerToken}`,
                "X-EBAY-C-MARKETPLACE-ID": "EBAY_GB",
            },
            timeout: 15000,
        }));
        const responseTime = Date.now() - startTime;
        if (logCallback) {
            logCallback(`/item/${itemId}`, 'GET', statusCode, responseTime);
        }
        return {
            title: data?.title || "",
            shortDescription: data?.shortDescription || "",
            description: data?.description || "",
            price: data?.price || null,
            itemWebUrl: data?.itemWebUrl || null,
            // pass through dates if present (not all accounts return origin here)
            itemCreationDate: data?.itemCreationDate || null,
            itemOriginDate: data?.itemOriginDate || null,
            // _raw: data,
        };
    }
    catch (error) {
        const responseTime = Date.now() - startTime;
        statusCode = error?.response?.status || 500;
        errorMessage = error?.message || 'Unknown error';
        if (logCallback) {
            logCallback(`/item/${itemId}`, 'GET', statusCode, responseTime, errorMessage);
        }
        return {
            title: "",
            shortDescription: "",
            description: "",
            price: null,
            itemWebUrl: null,
            itemCreationDate: null,
            itemOriginDate: null,
        };
    }
}
/* ---------- format label ---------- */
export function buyingOptionsToFormat(buyingOptions = []) {
    const hasAuction = buyingOptions.includes("AUCTION");
    const hasBin = buyingOptions.includes("FIXED_PRICE");
    const hasBest = buyingOptions.includes("BEST_OFFER");
    let fmt = hasAuction ? "Auction" : hasBin ? "Buy It Now" : "—";
    if (hasBest)
        fmt += " (+ Best Offer)";
    return fmt;
}

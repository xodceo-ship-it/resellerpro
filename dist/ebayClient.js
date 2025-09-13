import axios from "axios";
import { getAppToken } from "./ebayAuth";
const { EBAY_ENV = "SANDBOX" } = process.env;
const BASE = EBAY_ENV === "PROD"
    ? "https://api.ebay.com/buy/browse/v1"
    : "https://api.sandbox.ebay.com/buy/browse/v1";
let cached = null;
async function ensureToken() {
    const now = Math.floor(Date.now() / 1000);
    if (cached && now < cached.expAt - 60)
        return cached.token;
    const token = await getAppToken();
    // No expires_in returned here since we didn’t keep it — cache for 50 mins
    cached = { token, expAt: now + 3000 };
    return token;
}
export async function searchNewlyListed(q, limit = 5) {
    const token = await ensureToken();
    try {
        const { data } = await axios.get(`${BASE}/item_summary/search`, {
            params: { q, limit, sort: "NEWLY_LISTED" },
            headers: {
                Authorization: `Bearer ${token}`,
                "X-EBAY-C-MARKETPLACE-ID": "EBAY_GB",
            },
            timeout: 15000,
        });
        return data; // expect { itemSummaries: [...] }
    }
    catch (e) {
        const status = e?.response?.status;
        const body = e?.response?.data;
        console.error("eBay Browse error:", status, body || e.message);
        throw e;
    }
}

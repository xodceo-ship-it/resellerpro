import axios from "axios";
export async function sendTelegram(token, chatId, text) {
    if (!token || !chatId)
        return { ok: false, description: "Missing token or chat ID" };
    // Try multiple times with different approaches
    const maxRetries = 3;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            console.log(`Telegram attempt ${attempt}/${maxRetries}...`);
            // First, test if the bot token is valid
            if (attempt === 1) {
                const testUrl = `https://api.telegram.org/bot${token}/getMe`;
                console.log('Testing bot token validity...');
                const testResponse = await axios.get(testUrl, {
                    timeout: 3000,
                    headers: {
                        'User-Agent': 'WATCHER/1.0'
                    }
                });
                if (!testResponse.data.ok) {
                    return { ok: false, description: "Bot token is invalid or expired" };
                }
                console.log('✅ Bot token is valid');
            }
            // Now send the message
            const url = `https://api.telegram.org/bot${token}/sendMessage`;
            const response = await axios.post(url, {
                chat_id: chatId,
                text,
                parse_mode: "HTML",
                disable_web_page_preview: false
            }, {
                timeout: 3000, // 3 second timeout
                headers: {
                    'Content-Type': 'application/json',
                    'User-Agent': 'WATCHER/1.0'
                },
                maxRedirects: 2
            });
            console.log('✅ Telegram message sent successfully');
            return response.data;
        }
        catch (error) {
            console.error(`Telegram attempt ${attempt} failed:`, error.message);
            // If this is the last attempt, return the error
            if (attempt === maxRetries) {
                // Handle specific error types
                if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
                    return { ok: false, description: "Request timeout - Telegram API is not responding. Please check your internet connection." };
                }
                if (error.response?.status === 429) {
                    return { ok: false, description: "Rate limited - Too many requests to Telegram API" };
                }
                if (error.response?.status === 400) {
                    return { ok: false, description: `Bad request: ${error.response?.data?.description || 'Invalid bot token or chat ID'}` };
                }
                if (error.response?.status === 401) {
                    return { ok: false, description: "Unauthorized - Bot token is invalid or expired" };
                }
                if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
                    return { ok: false, description: "Cannot connect to Telegram servers. Please check your internet connection." };
                }
                return {
                    ok: false,
                    description: error.response?.data?.description || error.message || "Unknown error"
                };
            }
            // Wait before retry
            await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        }
    }
    return { ok: false, description: "All retry attempts failed" };
}
export async function sendTelegramPhoto(token, chatId, photoUrl, caption) {
    if (!token || !chatId || !photoUrl)
        return { ok: false, description: "Missing token, chat ID, or photo URL" };
    // Try multiple times with different approaches
    const maxRetries = 3;
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            console.log(`Telegram photo attempt ${attempt}/${maxRetries}...`);
            // First, test if the bot token is valid
            if (attempt === 1) {
                const testUrl = `https://api.telegram.org/bot${token}/getMe`;
                console.log('Testing bot token validity...');
                const testResponse = await axios.get(testUrl, {
                    timeout: 3000,
                    headers: {
                        'User-Agent': 'WATCHER/1.0'
                    }
                });
                if (!testResponse.data.ok) {
                    return { ok: false, description: "Bot token is invalid or expired" };
                }
                console.log('✅ Bot token is valid');
            }
            // Now send the photo with caption
            const url = `https://api.telegram.org/bot${token}/sendPhoto`;
            const response = await axios.post(url, {
                chat_id: chatId,
                photo: photoUrl,
                caption: caption,
                parse_mode: "HTML"
            }, {
                timeout: 10000, // 10 second timeout for photos
                headers: {
                    'Content-Type': 'application/json',
                    'User-Agent': 'WATCHER/1.0'
                },
                maxRedirects: 2
            });
            console.log('✅ Telegram photo sent successfully');
            return response.data;
        }
        catch (error) {
            console.error(`Telegram photo attempt ${attempt} failed:`, error.message);
            // If this is the last attempt, return the error
            if (attempt === maxRetries) {
                // Handle specific error types
                if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
                    return { ok: false, description: "Request timeout - Telegram API is not responding. Please check your internet connection." };
                }
                if (error.response?.status === 429) {
                    return { ok: false, description: "Rate limited - Too many requests to Telegram API" };
                }
                if (error.response?.status === 400) {
                    return { ok: false, description: `Bad request: ${error.response?.data?.description || 'Invalid bot token, chat ID, or photo URL'}` };
                }
                if (error.response?.status === 401) {
                    return { ok: false, description: "Unauthorized - Bot token is invalid or expired" };
                }
                if (error.code === 'ENOTFOUND' || error.code === 'ECONNREFUSED') {
                    return { ok: false, description: "Cannot connect to Telegram servers. Please check your internet connection." };
                }
                return {
                    ok: false,
                    description: error.response?.data?.description || error.message || "Unknown error"
                };
            }
            // Wait before retry
            await new Promise(resolve => setTimeout(resolve, 1000 * attempt));
        }
    }
    return { ok: false, description: "All retry attempts failed" };
}

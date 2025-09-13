// eBay Categories Management
// This module handles eBay category data and suggestions
// Comprehensive eBay UK categories based on actual eBay category tree
const EBAY_UK_CATEGORIES = [
    // Electronics & Technology
    { id: "293", name: "Mobile Phones & Communication", level: 1, leafCategory: false },
    { id: "9355", name: "Mobile & Smart Phones", level: 2, parentId: "293", leafCategory: true },
    { id: "20349", name: "Mobile Phone Accessories", level: 2, parentId: "293", leafCategory: true },
    { id: "146", name: "Tablets & eBook Readers", level: 2, parentId: "293", leafCategory: true },
    { id: "58058", name: "Computers/Tablets & Networking", level: 1, leafCategory: false },
    { id: "177", name: "Laptops & Netbooks", level: 2, parentId: "58058", leafCategory: true },
    { id: "171", name: "Desktop & All-In-One PCs", level: 2, parentId: "58058", leafCategory: true },
    { id: "31530", name: "Computer Components & Parts", level: 2, parentId: "58058", leafCategory: true },
    { id: "175673", name: "Monitors, Projectors & Accs", level: 2, parentId: "58058", leafCategory: true },
    { id: "32852", name: "Consumer Electronics", level: 1, leafCategory: false },
    { id: "32852", name: "TV, Video & Home Audio", level: 2, parentId: "32852", leafCategory: true },
    { id: "48446", name: "Cameras & Photography", level: 2, parentId: "32852", leafCategory: true },
    { id: "139973", name: "Video Games & Consoles", level: 2, parentId: "32852", leafCategory: true },
    // Fashion & Accessories
    { id: "11450", name: "Clothes, Shoes & Accessories", level: 1, leafCategory: false },
    { id: "1059", name: "Women's Clothing", level: 2, parentId: "11450", leafCategory: true },
    { id: "1059", name: "Men's Clothing", level: 2, parentId: "11450", leafCategory: true },
    { id: "147", name: "Women's Shoes", level: 2, parentId: "11450", leafCategory: true },
    { id: "53120", name: "Men's Shoes", level: 2, parentId: "11450", leafCategory: true },
    { id: "169291", name: "Women's Bags & Handbags", level: 2, parentId: "11450", leafCategory: true },
    { id: "4250", name: "Jewellery & Watches", level: 2, parentId: "11450", leafCategory: true },
    // Automotive
    { id: "9800", name: "Vehicle Parts & Accessories", level: 1, leafCategory: false },
    { id: "33743", name: "Car Parts", level: 2, parentId: "9800", leafCategory: true },
    { id: "10398", name: "Motorcycle Parts", level: 2, parentId: "9800", leafCategory: true },
    { id: "72200", name: "Number Plates", level: 2, parentId: "9800", leafCategory: true },
    { id: "131090", name: "Car Care & Cleaning", level: 2, parentId: "9800", leafCategory: true },
    // Home & Garden
    { id: "11700", name: "Home, Furniture & DIY", level: 1, leafCategory: false },
    { id: "20081", name: "Furniture", level: 2, parentId: "11700", leafCategory: true },
    { id: "159889", name: "Garden & Patio", level: 2, parentId: "11700", leafCategory: true },
    { id: "20710", name: "Home Decor", level: 2, parentId: "11700", leafCategory: true },
    { id: "631", name: "Cookware, Dining & Bar", level: 2, parentId: "11700", leafCategory: true },
    // Health & Beauty
    { id: "26395", name: "Health & Beauty", level: 1, leafCategory: false },
    { id: "31765", name: "Skin Care", level: 2, parentId: "26395", leafCategory: true },
    { id: "180", name: "Make-Up", level: 2, parentId: "26395", leafCategory: true },
    { id: "169", name: "Hair Care & Styling", level: 2, parentId: "26395", leafCategory: true },
    { id: "26404", name: "Vitamins & Lifestyle Supplements", level: 2, parentId: "26395", leafCategory: true },
    // Sports & Leisure
    { id: "888", name: "Sporting Goods", level: 1, leafCategory: false },
    { id: "159043", name: "Fitness, Running & Yoga", level: 2, parentId: "888", leafCategory: true },
    { id: "159049", name: "Golf", level: 2, parentId: "888", leafCategory: true },
    { id: "159052", name: "Football", level: 2, parentId: "888", leafCategory: true },
    { id: "36266", name: "Outdoor Sports", level: 2, parentId: "888", leafCategory: true },
    // Collectibles & Art
    { id: "1", name: "Collectables", level: 1, leafCategory: false },
    { id: "13877", name: "Postcards", level: 2, parentId: "1", leafCategory: true },
    { id: "4", name: "Coins", level: 2, parentId: "1", leafCategory: true },
    { id: "260", name: "Stamps", level: 2, parentId: "1", leafCategory: true },
    { id: "64482", name: "Model Railways", level: 2, parentId: "1", leafCategory: true },
    // Business & Industrial
    { id: "12576", name: "Business, Office & Industrial", level: 1, leafCategory: false },
    { id: "25719", name: "Office Equipment & Supplies", level: 2, parentId: "12576", leafCategory: true },
    { id: "92074", name: "Industrial Supply/MRO", level: 2, parentId: "12576", leafCategory: true },
    // Baby & Kids
    { id: "2984", name: "Baby", level: 1, leafCategory: false },
    { id: "100223", name: "Baby Clothing", level: 2, parentId: "2984", leafCategory: true },
    { id: "20400", name: "Baby Equipment", level: 2, parentId: "2984", leafCategory: true },
    { id: "116", name: "Toys & Games", level: 2, parentId: "2984", leafCategory: true },
    // Pet Supplies
    { id: "1281", name: "Pet Supplies", level: 1, leafCategory: false },
    { id: "1285", name: "Dogs", level: 2, parentId: "1281", leafCategory: true },
    { id: "1287", name: "Cats", level: 2, parentId: "1281", leafCategory: true },
    { id: "20740", name: "Fish & Aquariums", level: 2, parentId: "1281", leafCategory: true },
    // Books, Music & Movies
    { id: "267", name: "Books, Comics & Magazines", level: 1, leafCategory: false },
    { id: "377", name: "Fiction Books", level: 2, parentId: "267", leafCategory: true },
    { id: "171228", name: "Non-Fiction Books", level: 2, parentId: "267", leafCategory: true },
    { id: "280", name: "Comics", level: 2, parentId: "267", leafCategory: true },
    { id: "11233", name: "Music", level: 1, leafCategory: false },
    { id: "176985", name: "CDs", level: 2, parentId: "11233", leafCategory: true },
    { id: "176983", name: "Vinyl Records", level: 2, parentId: "11233", leafCategory: true },
    { id: "11232", name: "DVDs, Films & TV", level: 1, leafCategory: false },
    { id: "617", name: "DVDs & Blu-rays", level: 2, parentId: "11232", leafCategory: true },
];
// Category keyword mappings for intelligent suggestions
const CATEGORY_KEYWORDS = {
    // Electronics - Mobile & Communication
    "9355": ["iphone", "samsung", "galaxy", "pixel", "android", "smartphone", "mobile", "phone", "cell", "oneplus", "huawei", "xiaomi", "nokia", "motorola"],
    "20349": ["phone case", "mobile case", "phone charger", "screen protector", "mobile accessories", "phone holder", "wireless charger"],
    "146": ["ipad", "tablet", "kindle", "surface", "android tablet", "e-reader", "ebook reader"],
    // Electronics - Computers
    "177": ["laptop", "macbook", "notebook", "ultrabook", "chromebook", "gaming laptop", "business laptop"],
    "171": ["desktop", "pc", "imac", "computer", "workstation", "gaming pc", "all in one"],
    "31530": ["cpu", "gpu", "ram", "ssd", "motherboard", "graphics card", "processor", "hard drive", "memory", "cooling"],
    "175673": ["monitor", "display", "screen", "projector", "4k monitor", "gaming monitor"],
    // Electronics - Consumer Electronics
    "32852": ["tv", "television", "soundbar", "speaker", "audio", "home cinema", "stereo", "amplifier"],
    "48446": ["camera", "lens", "dslr", "mirrorless", "photography", "canon", "nikon", "sony", "fujifilm", "olympus"],
    // Gaming - THIS WAS MISSING!
    "139973": ["playstation", "xbox", "nintendo", "ps5", "ps4", "xbox series", "switch", "gaming", "console", "video games", "controller", "gaming chair", "headset", "gaming keyboard", "gaming mouse", "steam deck", "retro gaming", "arcade"],
    // Fashion - Women's
    "1059": ["dress", "shirt", "blouse", "top", "jeans", "trousers", "skirt", "jacket", "coat", "hoodie", "sweater", "cardigan", "blazer", "jumpsuit", "women's clothing"],
    "147": ["women's shoes", "heels", "boots", "trainers", "sneakers", "sandals", "flats", "pumps", "ankle boots"],
    "169291": ["handbag", "purse", "shoulder bag", "clutch", "backpack", "tote bag", "crossbody bag"],
    // Fashion - Men's & General
    "53120": ["men's shoes", "dress shoes", "casual shoes", "work boots", "running shoes", "football boots"],
    "4250": ["watch", "necklace", "ring", "bracelet", "earrings", "jewellery", "jewelry", "rolex", "omega", "seiko"],
    // Automotive
    "33743": ["car parts", "car", "auto", "vehicle", "brake", "clutch", "exhaust", "engine", "transmission", "suspension", "bmw", "mercedes", "audi", "ford", "toyota"],
    "72200": ["number plate", "registration", "private plate", "personalised plate", "cherished plate"],
    "10398": ["motorcycle", "bike", "motorbike", "scooter", "helmet", "riding gear", "harley", "yamaha", "honda"],
    "131090": ["car wax", "car polish", "car cleaning", "detailing", "car care"],
    // Home & Garden
    "20081": ["sofa", "table", "chair", "bed", "wardrobe", "furniture", "cabinet", "dining table", "coffee table", "armchair"],
    "159889": ["garden", "plants", "seeds", "tools", "outdoor", "patio", "lawn", "greenhouse", "garden furniture", "lawnmower"],
    "20710": ["home decor", "wall art", "cushions", "curtains", "lighting", "candles", "vase", "mirror"],
    "631": ["kitchen", "cookware", "pots", "pans", "utensils", "dining", "plates", "cutlery", "glassware"],
    // Health & Beauty
    "31765": ["skincare", "moisturizer", "cleanser", "serum", "anti-aging", "face cream", "toner"],
    "180": ["makeup", "lipstick", "foundation", "mascara", "eyeshadow", "concealer", "bronzer"],
    "169": ["shampoo", "conditioner", "hair", "styling", "hair care", "hair dryer", "straightener"],
    "26404": ["vitamins", "supplements", "protein", "health", "wellness", "nutrition"],
    // Sports & Leisure
    "159043": ["fitness", "gym", "running", "yoga", "exercise", "workout", "weights", "treadmill", "dumbbells"],
    "159049": ["golf", "clubs", "balls", "tees", "golf bag", "putter", "driver", "iron"],
    "159052": ["football", "soccer", "boots", "kit", "ball", "premier league", "champions league"],
    "36266": ["camping", "hiking", "outdoor", "tent", "sleeping bag", "backpack", "climbing"],
    // Collectibles & Art
    "4": ["coins", "coin", "currency", "numismatic", "penny", "pound", "rare coins"],
    "260": ["stamps", "stamp", "philatelic", "first day cover", "postmark", "rare stamps"],
    "280": ["comic", "comics", "marvel", "dc", "graphic novel", "manga", "batman", "superman", "spiderman"],
    "13877": ["postcards", "vintage postcards", "postcard collection"],
    "64482": ["model railway", "train set", "hornby", "bachmann", "model trains"],
    // Business & Industrial
    "25719": ["office", "printer", "desk", "chair", "stationery", "office supplies", "filing cabinet"],
    "92074": ["industrial", "tools", "equipment", "machinery", "workshop"],
    // Baby & Kids
    "100223": ["baby clothes", "onesie", "romper", "baby outfit", "infant clothing", "baby grow"],
    "20400": ["pram", "pushchair", "car seat", "high chair", "cot", "baby gear", "stroller"],
    "116": ["toy", "toys", "lego", "doll", "action figure", "game", "puzzle", "teddy bear", "playmobil"],
    // Pet Supplies
    "1285": ["dog", "puppy", "dog food", "dog toy", "collar", "lead", "kennel", "dog bed", "dog treats"],
    "1287": ["cat", "kitten", "cat food", "litter", "scratching post", "cat toy", "cat bed"],
    "20740": ["fish", "aquarium", "fish tank", "tropical fish", "goldfish", "fish food"],
    // Books, Music & Movies
    "377": ["novel", "fiction", "book", "paperback", "hardback", "literature", "bestseller"],
    "171228": ["non-fiction", "biography", "history", "science", "self-help", "cookbook"],
    "176985": ["cd", "album", "music", "soundtrack", "pop", "rock", "classical", "jazz"],
    "176983": ["vinyl", "record", "lp", "single", "album", "rare records", "vintage vinyl"],
    "617": ["dvd", "blu-ray", "movie", "film", "tv series", "box set", "disney", "marvel"]
};
/**
 * Get all available eBay categories
 */
export function getAllCategories() {
    return EBAY_UK_CATEGORIES;
}
/**
 * Get categories by level (1 = top level, 2 = subcategories)
 */
export function getCategoriesByLevel(level) {
    return EBAY_UK_CATEGORIES.filter(cat => cat.level === level);
}
/**
 * Get top-level categories only
 */
export function getTopLevelCategories() {
    return getCategoriesByLevel(1);
}
/**
 * Get subcategories for a parent category
 */
export function getSubCategories(parentId) {
    return EBAY_UK_CATEGORIES.filter(cat => cat.parentId === parentId);
}
/**
 * Find category by ID
 */
export function findCategoryById(id) {
    return EBAY_UK_CATEGORIES.find(cat => cat.id === id);
}
/**
 * Search categories by name
 */
export function searchCategoriesByName(searchTerm) {
    const term = searchTerm.toLowerCase();
    return EBAY_UK_CATEGORIES.filter(cat => cat.name.toLowerCase().includes(term)).slice(0, 10); // Limit results
}
/**
 * Suggest categories based on keyword input
 * This is the main function for intelligent category suggestions
 */
export function suggestCategoriesForKeyword(keyword) {
    const searchTerm = keyword.toLowerCase().trim();
    const suggestions = [];
    const suggestionIds = new Set();
    // 1. Exact keyword matching first (highest priority)
    for (const [categoryId, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
        if (keywords.some(kw => kw.toLowerCase() === searchTerm)) {
            const category = findCategoryById(categoryId);
            if (category && !suggestionIds.has(categoryId)) {
                suggestions.push(category);
                suggestionIds.add(categoryId);
            }
        }
    }
    // 2. Fuzzy matching for common terms (if no exact matches)
    if (suggestions.length === 0) {
        const fuzzyMatches = getFuzzyMatches(searchTerm);
        fuzzyMatches.forEach(cat => {
            if (!suggestionIds.has(cat.id) && suggestions.length < 5) {
                suggestions.push(cat);
                suggestionIds.add(cat.id);
            }
        });
    }
    // 3. Partial keyword matching
    for (const [categoryId, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
        if (suggestions.length >= 5)
            break;
        if (keywords.some(kw => {
            const keywordLower = kw.toLowerCase();
            // Keyword starts with search term, or search term starts with keyword
            return keywordLower.startsWith(searchTerm) ||
                searchTerm.startsWith(keywordLower) ||
                // Word boundary matching for better precision (only for longer terms)
                (searchTerm.length >= 4 && keywordLower.includes(` ${searchTerm}`) || keywordLower.includes(`${searchTerm} `));
        })) {
            const category = findCategoryById(categoryId);
            if (category && !suggestionIds.has(categoryId)) {
                suggestions.push(category);
                suggestionIds.add(categoryId);
            }
        }
    }
    // 4. Category name matching (lowest priority)
    if (suggestions.length < 5) {
        const nameMatches = searchCategoriesByName(searchTerm);
        nameMatches.forEach(cat => {
            if (!suggestionIds.has(cat.id) && suggestions.length < 5) {
                suggestions.push(cat);
                suggestionIds.add(cat.id);
            }
        });
    }
    return suggestions.slice(0, 5); // Return top 5 suggestions
}
/**
 * Get fuzzy matches for common search patterns
 */
function getFuzzyMatches(searchTerm) {
    const matches = [];
    // Common patterns and their likely categories
    const patterns = [
        { pattern: /apple|iphone|ipad|macbook|mac/i, categories: ["9355", "146", "177"] },
        { pattern: /samsung|galaxy|android/i, categories: ["9355", "146"] },
        { pattern: /car|auto|vehicle/i, categories: ["33743", "72200"] },
        { pattern: /phone|mobile|smartphone/i, categories: ["9355", "20349"] },
        { pattern: /laptop|computer|pc/i, categories: ["177", "171"] },
        { pattern: /watch|time/i, categories: ["4250"] },
        { pattern: /book|novel|read/i, categories: ["377", "171228"] },
        { pattern: /playstation|ps5|ps4|ps3|xbox|nintendo|switch|gaming|console|controller|video games|steam|retro gaming|arcade/i, categories: ["139973", "116"] },
        { pattern: /clothes|clothing|fashion/i, categories: ["1059"] },
        { pattern: /shoes|boot|trainer/i, categories: ["147", "53120"] },
        { pattern: /baby|infant|child/i, categories: ["100223", "20400", "116"] },
        { pattern: /dog|puppy|pet/i, categories: ["1285"] },
        { pattern: /cat|kitten/i, categories: ["1287"] },
        { pattern: /music|cd|album/i, categories: ["176985", "176983"] },
        { pattern: /movie|film|dvd/i, categories: ["617"] },
    ];
    for (const { pattern, categories } of patterns) {
        if (pattern.test(searchTerm)) {
            categories.forEach(catId => {
                const category = findCategoryById(catId);
                if (category)
                    matches.push(category);
            });
        }
    }
    return matches;
}
/**
 * Get category breadcrumb (parent hierarchy)
 */
export function getCategoryBreadcrumb(categoryId) {
    const breadcrumb = [];
    let currentCategory = findCategoryById(categoryId);
    while (currentCategory) {
        breadcrumb.unshift(currentCategory.name);
        if (currentCategory.parentId) {
            currentCategory = findCategoryById(currentCategory.parentId);
        }
        else {
            break;
        }
    }
    return breadcrumb;
}
/**
 * Check if category is leaf (can be used for searches)
 */
export function isLeafCategory(categoryId) {
    const category = findCategoryById(categoryId);
    return category?.leafCategory || false;
}
/**
 * Get recommended categories for new users
 */
export function getPopularCategories() {
    const popularIds = ["9355", "177", "33743", "1059", "147", "4250", "116", "377"];
    return popularIds.map(id => findCategoryById(id)).filter(Boolean);
}

// AI-powered keyword suggestions for eBay alerts

interface KeywordSuggestion {
  keyword: string;
  category: string;
  suggestions: {
    filters: string[];
    relatedKeywords: string[];
    conditions?: string[];
    sizes?: string[];
    brands?: string[];
  };
}

// Category detection patterns
const CATEGORY_PATTERNS = {
  clothing: {
    patterns: [
      /\b(shirt|t-shirt|tshirt|hoodie|sweater|jumper|jacket|coat|dress|skirt|pants|jeans|trousers|shorts|suit|blazer|cardigan|vest|tank|top|blouse|polo|sweatshirt|jersey|uniform|costume)\b/i,
      /\b(nike|adidas|puma|reebok|under armour|lululemon|uniqlo|zara|h&m|gap|levi's|levis|calvin klein|tommy hilfiger|ralph lauren|north face|patagonia)\b/i
    ],
    sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'UK 6', 'UK 8', 'UK 10', 'UK 12', 'UK 14', 'UK 16', 'UK 18', 'UK 20'],
    conditions: ['New with tags', 'New without tags', 'Used - Excellent', 'Used - Very Good', 'Used - Good', 'Used - Fair'],
    filters: ['Size', 'Brand', 'Condition', 'Color', 'Material']
  },
  tech: {
    patterns: [
      /\b(iphone|ipad|macbook|mac|imac|apple|samsung|galaxy|android|google|pixel|sony|lg|nokia|motorola|oneplus|huawei|xiaomi)\b/i,
      /\b(laptop|computer|pc|desktop|tablet|phone|smartphone|mobile|console|ps4|ps5|xbox|nintendo|switch|gaming|gpu|graphics card|cpu|processor|ram|ssd|hard drive|monitor|keyboard|mouse|headphones|earbuds)\b/i
    ],
    brands: ['Apple', 'Samsung', 'Google', 'Sony', 'LG', 'Nokia', 'Motorola', 'OnePlus', 'Huawei', 'Xiaomi', 'Dell', 'HP', 'Lenovo', 'ASUS', 'Acer', 'MSI', 'NVIDIA', 'AMD', 'Intel'],
    conditions: ['New', 'Used - Excellent', 'Used - Very Good', 'Used - Good', 'Used - Fair', 'For parts or not working'],
    filters: ['Brand', 'Condition', 'Storage', 'RAM', 'Screen Size', 'Color']
  },
  automotive: {
    patterns: [
      /\b(car|vehicle|auto|automotive|number plate|license plate|registration|bmw|mercedes|audi|volkswagen|vw|ford|toyota|honda|nissan|volvo|jaguar|land rover|range rover)\b/i,
      /\b(tyre|tire|wheel|rim|exhaust|brake|clutch|gearbox|transmission|engine|battery|alternator|starter|radiator|headlight|taillight|mirror|seat|steering wheel)\b/i
    ],
    conditions: ['New', 'Used - Excellent', 'Used - Very Good', 'Used - Good', 'Used - Fair', 'For parts or not working'],
    filters: ['Brand', 'Condition', 'Year', 'Model', 'Part Type']
  },
  collectibles: {
    patterns: [
      /\b(collectible|collector|vintage|antique|rare|limited edition|signed|autograph|trading card|pokemon|magic|yugioh|comic|stamp|coin|action figure|model|diecast)\b/i
    ],
    conditions: ['Mint', 'Near Mint', 'Excellent', 'Very Good', 'Good', 'Fair', 'Poor'],
    filters: ['Condition', 'Year', 'Edition', 'Series', 'Brand']
  }
};

// Generate suggestions based on keyword analysis
export function generateKeywordSuggestions(input: string): KeywordSuggestion {
  const keyword = input.trim().toLowerCase();
  let detectedCategory = 'general';
  let suggestions: any = {
    filters: [],
    relatedKeywords: [],
    conditions: [],
    sizes: [],
    brands: []
  };

  // Detect category
  for (const [category, config] of Object.entries(CATEGORY_PATTERNS)) {
    if (config.patterns.some(pattern => pattern.test(keyword))) {
      detectedCategory = category;
      suggestions = {
        filters: config.filters || [],
        relatedKeywords: generateRelatedKeywords(keyword, category),
        conditions: config.conditions || [],
        sizes: (config as any).sizes || [],
        brands: (config as any).brands || []
      };
      break;
    }
  }

  // Generate related keywords for any category
  if (detectedCategory === 'general') {
    suggestions.relatedKeywords = generateRelatedKeywords(keyword, 'general');
  }

  return {
    keyword: input,
    category: detectedCategory,
    suggestions
  };
}

// Generate related keywords based on input and category
function generateRelatedKeywords(keyword: string, category: string): string[] {
  const suggestions: string[] = [];
  
  // Common variations
  suggestions.push(keyword);
  suggestions.push(keyword.replace(/\s+/g, ' ').trim()); // Normalize spaces
  
  // Add common modifiers
  const modifiers = ['new', 'used', 'vintage', 'rare', 'original', 'authentic', 'genuine'];
  modifiers.forEach(mod => {
    if (!keyword.includes(mod)) {
      suggestions.push(`${mod} ${keyword}`);
      suggestions.push(`${keyword} ${mod}`);
    }
  });

  // Category-specific suggestions
  switch (category) {
    case 'clothing':
      suggestions.push(`${keyword} men`);
      suggestions.push(`${keyword} women`);
      suggestions.push(`${keyword} kids`);
      suggestions.push(`${keyword} boys`);
      suggestions.push(`${keyword} girls`);
      break;
      
    case 'tech':
      suggestions.push(`${keyword} 2024`);
      suggestions.push(`${keyword} 2023`);
      suggestions.push(`${keyword} unlocked`);
      suggestions.push(`${keyword} refurbished`);
      break;
      
    case 'automotive':
      suggestions.push(`${keyword} genuine`);
      suggestions.push(`${keyword} oem`);
      suggestions.push(`${keyword} aftermarket`);
      break;
      
    case 'collectibles':
      suggestions.push(`${keyword} mint`);
      suggestions.push(`${keyword} graded`);
      suggestions.push(`${keyword} sealed`);
      break;
  }

  return [...new Set(suggestions)].slice(0, 10); // Remove duplicates and limit
}

// Get category-specific filters
export function getCategoryFilters(category: string): string[] {
  return CATEGORY_PATTERNS[category as keyof typeof CATEGORY_PATTERNS]?.filters || [];
}

// Get category-specific conditions
export function getCategoryConditions(category: string): string[] {
  return CATEGORY_PATTERNS[category as keyof typeof CATEGORY_PATTERNS]?.conditions || [];
}

// Get category-specific sizes (for clothing)
export function getCategorySizes(category: string): string[] {
  return (CATEGORY_PATTERNS[category as keyof typeof CATEGORY_PATTERNS] as any)?.sizes || [];
}

// Get category-specific brands
export function getCategoryBrands(category: string): string[] {
  return (CATEGORY_PATTERNS[category as keyof typeof CATEGORY_PATTERNS] as any)?.brands || [];
}

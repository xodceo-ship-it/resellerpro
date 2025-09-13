// Enhanced AI Keyword Helper with ChatGPT Integration
import axios from 'axios';

interface AIKeywordAnalysis {
  keyword: string;
  category: string;
  confidence: number;
  suggestions: {
    related: string[];
    longTail: string[];
    negative: string[];
    trending: string[];
  };
  optimization: {
    priceRange: { min: number; max: number; currency: string };
    conditions: string[];
    brands: string[];
    locations: string[];
  };
  market: {
    searchVolume: 'low' | 'medium' | 'high';
    competition: 'low' | 'medium' | 'high';
    seasonality: string[];
    bestTimeToSearch: string;
  };
  insights: {
    description: string;
    tips: string[];
    warnings: string[];
  };
}

interface ChatGPTResponse {
  choices: Array<{
    message: {
      content: string;
    };
  }>;
}

class AIKeywordHelper {
  private apiKey: string;
  private baseUrl: string = 'https://api.openai.com/v1/chat/completions';

  constructor() {
    this.apiKey = process.env.OPENAI_API_KEY || '';
    if (!this.apiKey) {
      console.warn('OpenAI API key not found. AI features will be limited.');
    }
  }

  /**
   * Generate comprehensive AI-powered keyword analysis
   */
  async analyzeKeyword(keyword: string): Promise<AIKeywordAnalysis> {
    if (!this.apiKey) {
      return this.getFallbackAnalysis(keyword);
    }

    try {
      const prompt = this.buildAnalysisPrompt(keyword);
      const response = await this.callChatGPT(prompt);
      return this.parseAnalysisResponse(keyword, response);
    } catch (error) {
      console.error('AI analysis failed:', error);
      return this.getFallbackAnalysis(keyword);
    }
  }

  /**
   * Generate smart keyword suggestions based on context
   */
  async generateSmartSuggestions(keyword: string, context?: {
    category?: string;
    priceRange?: { min: number; max: number };
    userHistory?: string[];
  }): Promise<string[]> {
    if (!this.apiKey) {
      return this.getFallbackSuggestions(keyword);
    }

    try {
      const prompt = this.buildSuggestionsPrompt(keyword, context);
      const response = await this.callChatGPT(prompt);
      return this.parseSuggestionsResponse(response);
    } catch (error) {
      console.error('AI suggestions failed:', error);
      return this.getFallbackSuggestions(keyword);
    }
  }

  /**
   * Analyze keyword performance and provide optimization tips
   */
  async optimizeKeyword(keyword: string, currentSettings?: {
    priceRange?: { min: number; max: number };
    conditions?: string[];
    listingFormat?: string;
  }): Promise<{
    score: number;
    improvements: string[];
    recommendations: {
      priceRange?: { min: number; max: number };
      conditions?: string[];
      additionalKeywords?: string[];
    };
  }> {
    if (!this.apiKey) {
      return this.getFallbackOptimization(keyword);
    }

    try {
      const prompt = this.buildOptimizationPrompt(keyword, currentSettings);
      const response = await this.callChatGPT(prompt);
      return this.parseOptimizationResponse(response);
    } catch (error) {
      console.error('AI optimization failed:', error);
      return this.getFallbackOptimization(keyword);
    }
  }

  /**
   * Get trending keywords for a category
   */
  async getTrendingKeywords(category: string): Promise<{
    trending: string[];
    seasonal: string[];
    emerging: string[];
  }> {
    if (!this.apiKey) {
      return this.getFallbackTrending(category);
    }

    try {
      const prompt = this.buildTrendingPrompt(category);
      const response = await this.callChatGPT(prompt);
      return this.parseTrendingResponse(response);
    } catch (error) {
      console.error('AI trending analysis failed:', error);
      return this.getFallbackTrending(category);
    }
  }

  /**
   * Call ChatGPT API
   */
  private async callChatGPT(prompt: string): Promise<ChatGPTResponse> {
    const response = await axios.post(this.baseUrl, {
      model: 'gpt-3.5-turbo',
      messages: [
        {
          role: 'system',
          content: 'You are an expert eBay keyword analyst and market researcher. Provide detailed, actionable insights for eBay sellers and buyers.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      max_tokens: 2000,
      temperature: 0.7
    }, {
      headers: {
        'Authorization': `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json'
      },
      timeout: 30000
    });

    return response.data;
  }

  /**
   * Build analysis prompt for ChatGPT
   */
  private buildAnalysisPrompt(keyword: string): string {
    return `
Analyze this eBay keyword for optimal search and buying strategy: "${keyword}"

Please provide a comprehensive analysis in JSON format with the following structure:

{
  "category": "detected category (electronics, clothing, automotive, etc.)",
  "confidence": 0.95,
  "suggestions": {
    "related": ["related keyword 1", "related keyword 2", "related keyword 3"],
    "longTail": ["long-tail keyword 1", "long-tail keyword 2"],
    "negative": ["keyword to exclude 1", "keyword to exclude 2"],
    "trending": ["trending related keyword 1", "trending related keyword 2"]
  },
  "optimization": {
    "priceRange": {"min": 10, "max": 100, "currency": "GBP"},
    "conditions": ["New", "Used - Excellent", "Used - Very Good"],
    "brands": ["relevant brand 1", "relevant brand 2"],
    "locations": ["UK", "US", "EU"]
  },
  "market": {
    "searchVolume": "medium",
    "competition": "medium",
    "seasonality": ["Christmas", "Summer"],
    "bestTimeToSearch": "Evening (6-9 PM)"
  },
  "insights": {
    "description": "Brief description of what this keyword typically finds",
    "tips": ["tip 1", "tip 2", "tip 3"],
    "warnings": ["warning 1", "warning 2"]
  }
}

Focus on UK eBay market and provide practical, actionable advice.
`;
  }

  /**
   * Build suggestions prompt for ChatGPT
   */
  private buildSuggestionsPrompt(keyword: string, context?: any): string {
    let contextStr = '';
    if (context) {
      contextStr = `\nContext: Category: ${context.category || 'any'}, Price range: ${context.priceRange ? `£${context.priceRange.min}-${context.priceRange.max}` : 'any'}`;
    }

    return `
Generate 10 smart keyword suggestions for eBay searching based on: "${keyword}"${contextStr}

Return as a JSON array of strings:
["suggestion 1", "suggestion 2", "suggestion 3", ...]

Include:
- Synonyms and variations
- Brand names (if applicable)
- Model numbers (if applicable)
- Condition-specific terms
- Size/color variations
- Long-tail keywords

Focus on UK eBay market and common search patterns.
`;
  }

  /**
   * Build optimization prompt for ChatGPT
   */
  private buildOptimizationPrompt(keyword: string, currentSettings?: any): string {
    let settingsStr = '';
    if (currentSettings) {
      settingsStr = `\nCurrent settings: ${JSON.stringify(currentSettings)}`;
    }

    return `
Optimize this eBay keyword search: "${keyword}"${settingsStr}

Provide optimization analysis in JSON format:

{
  "score": 85,
  "improvements": ["improvement 1", "improvement 2"],
  "recommendations": {
    "priceRange": {"min": 20, "max": 150, "currency": "GBP"},
    "conditions": ["New", "Used - Excellent"],
    "additionalKeywords": ["keyword 1", "keyword 2"]
  }
}

Score should be 0-100 based on search effectiveness.
`;
  }

  /**
   * Build trending keywords prompt for ChatGPT
   */
  private buildTrendingPrompt(category: string): string {
    return `
Provide trending eBay keywords for the "${category}" category in the UK market.

Return in JSON format:

{
  "trending": ["trending keyword 1", "trending keyword 2"],
  "seasonal": ["seasonal keyword 1", "seasonal keyword 2"],
  "emerging": ["emerging keyword 1", "emerging keyword 2"]
}

Focus on current trends, seasonal patterns, and emerging opportunities.
`;
  }

  /**
   * Parse ChatGPT response for analysis
   */
  private parseAnalysisResponse(keyword: string, response: ChatGPTResponse): AIKeywordAnalysis {
    try {
      const content = response.choices[0]?.message?.content || '{}';
      const parsed = JSON.parse(content);
      
      return {
        keyword,
        category: parsed.category || 'general',
        confidence: parsed.confidence || 0.8,
        suggestions: {
          related: parsed.suggestions?.related || [],
          longTail: parsed.suggestions?.longTail || [],
          negative: parsed.suggestions?.negative || [],
          trending: parsed.suggestions?.trending || []
        },
        optimization: {
          priceRange: parsed.optimization?.priceRange || { min: 0, max: 1000, currency: 'GBP' },
          conditions: parsed.optimization?.conditions || ['New', 'Used - Excellent'],
          brands: parsed.optimization?.brands || [],
          locations: parsed.optimization?.locations || ['UK']
        },
        market: {
          searchVolume: parsed.market?.searchVolume || 'medium',
          competition: parsed.market?.competition || 'medium',
          seasonality: parsed.market?.seasonality || [],
          bestTimeToSearch: parsed.market?.bestTimeToSearch || 'Anytime'
        },
        insights: {
          description: parsed.insights?.description || 'General keyword for eBay searching',
          tips: parsed.insights?.tips || [],
          warnings: parsed.insights?.warnings || []
        }
      };
    } catch (error) {
      console.error('Failed to parse AI analysis response:', error);
      return this.getFallbackAnalysis(keyword);
    }
  }

  /**
   * Parse ChatGPT response for suggestions
   */
  private parseSuggestionsResponse(response: ChatGPTResponse): string[] {
    try {
      const content = response.choices[0]?.message?.content || '[]';
      return JSON.parse(content);
    } catch (error) {
      console.error('Failed to parse AI suggestions response:', error);
      return this.getFallbackSuggestions('');
    }
  }

  /**
   * Parse ChatGPT response for optimization
   */
  private parseOptimizationResponse(response: ChatGPTResponse): any {
    try {
      const content = response.choices[0]?.message?.content || '{}';
      return JSON.parse(content);
    } catch (error) {
      console.error('Failed to parse AI optimization response:', error);
      return this.getFallbackOptimization('');
    }
  }

  /**
   * Parse ChatGPT response for trending keywords
   */
  private parseTrendingResponse(response: ChatGPTResponse): any {
    try {
      const content = response.choices[0]?.message?.content || '{}';
      return JSON.parse(content);
    } catch (error) {
      console.error('Failed to parse AI trending response:', error);
      return this.getFallbackTrending('');
    }
  }

  /**
   * Fallback analysis when AI is not available
   */
  private getFallbackAnalysis(keyword: string): AIKeywordAnalysis {
    return {
      keyword,
      category: 'general',
      confidence: 0.5,
      suggestions: {
        related: [keyword + ' new', keyword + ' used', keyword + ' cheap'],
        longTail: [keyword + ' in excellent condition', keyword + ' free shipping'],
        negative: ['broken', 'damaged', 'not working'],
        trending: []
      },
      optimization: {
        priceRange: { min: 0, max: 500, currency: 'GBP' },
        conditions: ['New', 'Used - Excellent', 'Used - Very Good'],
        brands: [],
        locations: ['UK']
      },
      market: {
        searchVolume: 'medium',
        competition: 'medium',
        seasonality: [],
        bestTimeToSearch: 'Anytime'
      },
      insights: {
        description: `Search results for "${keyword}" on eBay`,
        tips: ['Check multiple listings', 'Compare prices', 'Read descriptions carefully'],
        warnings: ['Be aware of shipping costs', 'Check seller ratings']
      }
    };
  }

  /**
   * Fallback suggestions when AI is not available
   */
  private getFallbackSuggestions(keyword: string): string[] {
    return [
      keyword + ' new',
      keyword + ' used',
      keyword + ' cheap',
      keyword + ' free shipping',
      keyword + ' excellent condition'
    ];
  }

  /**
   * Fallback optimization when AI is not available
   */
  private getFallbackOptimization(keyword: string): any {
    return {
      score: 70,
      improvements: ['Consider adding brand names', 'Try different condition filters'],
      recommendations: {
        priceRange: { min: 0, max: 500, currency: 'GBP' },
        conditions: ['New', 'Used - Excellent'],
        additionalKeywords: [keyword + ' new', keyword + ' used']
      }
    };
  }

  /**
   * Fallback trending when AI is not available
   */
  private getFallbackTrending(category: string): any {
    return {
      trending: ['trending item 1', 'trending item 2'],
      seasonal: ['seasonal item 1', 'seasonal item 2'],
      emerging: ['emerging item 1', 'emerging item 2']
    };
  }
}

export const aiKeywordHelper = new AIKeywordHelper();
export type { AIKeywordAnalysis };

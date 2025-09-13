// src/apiKeyManager.ts
import db from "./db.js";
import { getAppToken } from "./ebay.js";
import axios from "axios";

export interface ApiKey {
  id: number;
  name: string;
  client_id: string;
  client_secret: string;
  environment: 'PROD' | 'SANDBOX';
  is_active: number;
  priority: number;
  daily_calls_used: number;
  daily_calls_limit: number;
  last_used_at: string | null;
  last_429_error_at: string | null;
  total_calls: number;
  total_errors: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface ApiCallLog {
  id: number;
  api_key_id: number;
  endpoint: string;
  method: string;
  status_code: number | null;
  response_time_ms: number | null;
  user_id: number | null;
  keyword_term: string | null;
  error_message: string | null;
  created_at: string;
}

/**
 * Get the best available API key for making requests
 * Prioritizes by: active status, priority (higher first), usage (lower first)
 */
export function getBestApiKey(environment: string = 'PROD'): ApiKey | null {
  const stmt = db.prepare(`
    SELECT * FROM api_keys 
    WHERE is_active = 1 
      AND environment = ? 
      AND (daily_calls_used < daily_calls_limit OR daily_calls_limit = 0)
    ORDER BY priority DESC, daily_calls_used ASC, last_429_error_at ASC
    LIMIT 1
  `);
  
  return stmt.get(environment) as ApiKey | null;
}

/**
 * Get all API keys for management
 */
export function getAllApiKeys(): ApiKey[] {
  const stmt = db.prepare(`
    SELECT * FROM api_keys 
    ORDER BY priority DESC, created_at ASC
  `);
  
  return stmt.all() as ApiKey[];
}

/**
 * Get API key by ID
 */
export function getApiKeyById(id: number): ApiKey | null {
  const stmt = db.prepare('SELECT * FROM api_keys WHERE id = ?');
  return stmt.get(id) as ApiKey | null;
}

/**
 * Create a new API key
 */
export function createApiKey(data: {
  name: string;
  client_id: string;
  client_secret: string;
  environment: 'PROD' | 'SANDBOX';
  priority?: number;
  daily_calls_limit?: number;
  notes?: string;
  is_active?: boolean;
}): ApiKey {
  const stmt = db.prepare(`
    INSERT INTO api_keys (
      name, client_id, client_secret, environment, 
      priority, daily_calls_limit, notes, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  
  const result = stmt.run(
    data.name,
    data.client_id,
    data.client_secret,
    data.environment,
    data.priority || 0,
    data.daily_calls_limit || 5000,
    data.notes || null,
    data.is_active !== false ? 1 : 0
  );
  
  return getApiKeyById(result.lastInsertRowid as number)!;
}

/**
 * Update an API key
 */
export function updateApiKey(id: number, data: Partial<{
  name: string;
  client_id: string;
  client_secret: string;
  environment: 'PROD' | 'SANDBOX';
  priority: number;
  daily_calls_limit: number;
  notes: string;
  is_active: boolean;
}>): ApiKey | null {
  const updates: string[] = [];
  const values: any[] = [];
  
  if (data.name !== undefined) {
    updates.push('name = ?');
    values.push(data.name);
  }
  if (data.client_id !== undefined) {
    updates.push('client_id = ?');
    values.push(data.client_id);
  }
  if (data.client_secret !== undefined) {
    updates.push('client_secret = ?');
    values.push(data.client_secret);
  }
  if (data.environment !== undefined) {
    updates.push('environment = ?');
    values.push(data.environment);
  }
  if (data.priority !== undefined) {
    updates.push('priority = ?');
    values.push(data.priority);
  }
  if (data.daily_calls_limit !== undefined) {
    updates.push('daily_calls_limit = ?');
    values.push(data.daily_calls_limit);
  }
  if (data.notes !== undefined) {
    updates.push('notes = ?');
    values.push(data.notes);
  }
  if (data.is_active !== undefined) {
    updates.push('is_active = ?');
    values.push(data.is_active ? 1 : 0);
  }
  
  if (updates.length === 0) {
    return getApiKeyById(id);
  }
  
  updates.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);
  
  const stmt = db.prepare(`
    UPDATE api_keys 
    SET ${updates.join(', ')} 
    WHERE id = ?
  `);
  
  stmt.run(...values);
  return getApiKeyById(id);
}

/**
 * Delete an API key
 */
export function deleteApiKey(id: number): boolean {
  const stmt = db.prepare('DELETE FROM api_keys WHERE id = ?');
  const result = stmt.run(id);
  return result.changes > 0;
}

/**
 * Log an API call
 */
export function logApiCall(data: {
  api_key_id: number;
  endpoint: string;
  method?: string;
  status_code?: number;
  response_time_ms?: number;
  user_id?: number;
  keyword_term?: string;
  error_message?: string;
}): void {
  const stmt = db.prepare(`
    INSERT INTO api_call_logs (
      api_key_id, endpoint, method, status_code, 
      response_time_ms, user_id, keyword_term, error_message
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  
  stmt.run(
    data.api_key_id,
    data.endpoint,
    data.method || 'GET',
    data.status_code || null,
    data.response_time_ms || null,
    data.user_id || null,
    data.keyword_term || null,
    data.error_message || null
  );
}

/**
 * Update API key usage statistics
 */
export function updateApiKeyUsage(id: number, data: {
  daily_calls_used?: number;
  total_calls?: number;
  total_errors?: number;
  last_used_at?: string;
  last_429_error_at?: string;
}): void {
  const updates: string[] = [];
  const values: any[] = [];
  
  if (data.daily_calls_used !== undefined) {
    updates.push('daily_calls_used = ?');
    values.push(data.daily_calls_used);
  }
  if (data.total_calls !== undefined) {
    updates.push('total_calls = ?');
    values.push(data.total_calls);
  }
  if (data.total_errors !== undefined) {
    updates.push('total_errors = ?');
    values.push(data.total_errors);
  }
  if (data.last_used_at !== undefined) {
    updates.push('last_used_at = ?');
    values.push(data.last_used_at);
  }
  if (data.last_429_error_at !== undefined) {
    updates.push('last_429_error_at = ?');
    values.push(data.last_429_error_at);
  }
  
  if (updates.length === 0) return;
  
  updates.push('updated_at = CURRENT_TIMESTAMP');
  values.push(id);
  
  const stmt = db.prepare(`
    UPDATE api_keys 
    SET ${updates.join(', ')} 
    WHERE id = ?
  `);
  
  stmt.run(...values);
}

/**
 * Reset daily usage counters (should be called daily)
 */
export function resetDailyUsage(): void {
  const stmt = db.prepare('UPDATE api_keys SET daily_calls_used = 0');
  stmt.run();
}

/**
 * Get API key statistics
 */
export function getApiKeyStats(): {
  total_keys: number;
  active_keys: number;
  total_calls_today: number;
  total_errors_today: number;
  keys_near_limit: number;
} {
  const totalKeys = db.prepare('SELECT COUNT(*) as count FROM api_keys').get() as { count: number };
  const activeKeys = db.prepare('SELECT COUNT(*) as count FROM api_keys WHERE is_active = 1').get() as { count: number };
  const totalCalls = db.prepare('SELECT SUM(daily_calls_used) as total FROM api_keys').get() as { total: number };
  const totalErrors = db.prepare('SELECT SUM(total_errors) as total FROM api_keys').get() as { total: number };
  const nearLimit = db.prepare(`
    SELECT COUNT(*) as count FROM api_keys 
    WHERE is_active = 1 AND daily_calls_used > (daily_calls_limit * 0.8)
  `).get() as { count: number };
  
  return {
    total_keys: totalKeys.count,
    active_keys: activeKeys.count,
    total_calls_today: totalCalls.total || 0,
    total_errors_today: totalErrors.total || 0,
    keys_near_limit: nearLimit.count
  };
}

/**
 * Test an API key by making a simple request
 */
export async function testApiKey(id: number): Promise<{ success: boolean; error?: string; token?: string }> {
  const apiKey = getApiKeyById(id);
  if (!apiKey) {
    return { success: false, error: 'API key not found' };
  }
  
  try {
    const startTime = Date.now();
    const token = await getAppToken(apiKey.environment, apiKey.client_id, apiKey.client_secret);
    const responseTime = Date.now() - startTime;
    
    // Log the successful test
    logApiCall({
      api_key_id: id,
      endpoint: '/identity/v1/oauth2/token',
      method: 'POST',
      status_code: 200,
      response_time_ms: responseTime
    });
    
    // Update usage
    updateApiKeyUsage(id, {
      daily_calls_used: apiKey.daily_calls_used + 1,
      total_calls: apiKey.total_calls + 1,
      last_used_at: new Date().toISOString()
    });
    
    return { success: true, token };
  } catch (error: any) {
    const responseTime = Date.now() - Date.now();
    
    // Log the failed test
    logApiCall({
      api_key_id: id,
      endpoint: '/identity/v1/oauth2/token',
      method: 'POST',
      status_code: error.response?.status || 500,
      response_time_ms: responseTime,
      error_message: error.message
    });
    
    // Update error count
    updateApiKeyUsage(id, {
      total_errors: apiKey.total_errors + 1,
      last_429_error_at: error.response?.status === 429 ? new Date().toISOString() : undefined
    });
    
    return { success: false, error: error.message };
  }
}

/**
 * Get API call logs for a specific key
 */
export function getApiCallLogs(apiKeyId: number, limit: number = 100): ApiCallLog[] {
  const stmt = db.prepare(`
    SELECT * FROM api_call_logs 
    WHERE api_key_id = ? 
    ORDER BY created_at DESC 
    LIMIT ?
  `);
  
  return stmt.all(apiKeyId, limit) as ApiCallLog[];
}

/**
 * Get recent API call logs across all keys
 */
export function getRecentApiCallLogs(limit: number = 50): (ApiCallLog & { api_key_name: string })[] {
  const stmt = db.prepare(`
    SELECT acl.*, ak.name as api_key_name
    FROM api_call_logs acl
    JOIN api_keys ak ON acl.api_key_id = ak.id
    ORDER BY acl.created_at DESC 
    LIMIT ?
  `);
  
  return stmt.all(limit) as (ApiCallLog & { api_key_name: string })[];
}


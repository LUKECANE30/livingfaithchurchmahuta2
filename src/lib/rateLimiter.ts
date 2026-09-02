/**
 * Rate Limiter Engine for Church Management Portal
 * Supports Sliding Window, Token Bucket, and Progressive Lockout for security-critical actions.
 */

export interface RateLimitConfig {
  maxRequests: number; // Max requests allowed in the time window
  windowMs: number; // Time window in milliseconds
  lockoutMs?: number; // Optional progressive lockout duration if exceeded
  name?: string; // Human-friendly name for error messages
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  totalLimit: number;
  resetTimeMs: number;
  retryAfterSeconds: number;
  message?: string;
}

export interface AuthLockoutState {
  isLocked: boolean;
  failedAttempts: number;
  maxAttempts: number;
  attemptsLeft: number;
  lockoutExpiresAt: number;
  remainingSeconds: number;
}

// Standard predefined rate limit configurations
export const RATE_LIMIT_CONFIGS: Record<string, RateLimitConfig> = {
  AUTH_LOGIN: {
    maxRequests: 5,
    windowMs: 15 * 60 * 1000, // 15 minutes window
    lockoutMs: 60 * 1000, // 1 minute initial lockout, progressive
    name: 'Administrator Sign-In'
  },
  AUTH_PASSWORD_RESET: {
    maxRequests: 2,
    windowMs: 60 * 1000, // 1 minute window
    lockoutMs: 60 * 1000,
    name: 'Password Reset'
  },
  CALENDAR_SYNC_BATCH: {
    maxRequests: 4,
    windowMs: 60 * 1000, // 4 batch syncs per minute
    lockoutMs: 30 * 1000,
    name: 'Google Calendar Sync'
  },
  CSV_SYNC_IMPORT: {
    maxRequests: 4,
    windowMs: 60 * 1000, // 4 roster imports per minute
    lockoutMs: 30 * 1000,
    name: 'Roster CSV Import'
  },
  PDF_REPORT_EXPORT: {
    maxRequests: 8,
    windowMs: 60 * 1000, // 8 PDF generation runs per minute
    lockoutMs: 15 * 1000,
    name: 'PDF Export'
  },
  MEMBER_MUTATION: {
    maxRequests: 40,
    windowMs: 60 * 1000, // 40 member creations/edits per minute
    lockoutMs: 20 * 1000,
    name: 'Member Record Updates'
  }
};

const STORAGE_PREFIX = 'lfc_ratelimit_';
const AUTH_LOCKOUT_PREFIX = 'lfc_auth_lockout_';

/**
 * Get stored timestamps for a specific rate limit key
 */
function getTimestamps(key: string): number[] {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Save timestamps for a rate limit key
 */
function saveTimestamps(key: string, timestamps: number[]): void {
  try {
    localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(timestamps));
  } catch {
    // Storage full or unavailable
  }
}

/**
 * Check if an action is currently allowed without consuming a token
 */
export function checkRateLimit(
  key: string,
  customConfig?: Partial<RateLimitConfig>
): RateLimitResult {
  const baseConfig = RATE_LIMIT_CONFIGS[key] || {
    maxRequests: 10,
    windowMs: 60 * 1000,
    name: key
  };
  const config: RateLimitConfig = { ...baseConfig, ...customConfig };

  const now = Date.now();
  const windowStart = now - config.windowMs;

  // Filter timestamps within current window
  const timestamps = getTimestamps(key).filter((t) => t > windowStart);
  const remaining = Math.max(0, config.maxRequests - timestamps.length);
  const allowed = timestamps.length < config.maxRequests;

  let resetTimeMs = now;
  let retryAfterSeconds = 0;

  if (!allowed && timestamps.length > 0) {
    const oldest = timestamps[0];
    resetTimeMs = oldest + config.windowMs;
    retryAfterSeconds = Math.max(1, Math.ceil((resetTimeMs - now) / 1000));
  }

  return {
    allowed,
    remaining,
    totalLimit: config.maxRequests,
    resetTimeMs,
    retryAfterSeconds,
    message: allowed
      ? undefined
      : `Rate limit exceeded for ${config.name || 'action'}. Please wait ${retryAfterSeconds} second${retryAfterSeconds === 1 ? '' : 's'} before trying again.`
  };
}

/**
 * Check and consume a token for a rate limited action
 */
export function consumeRateLimit(
  key: string,
  customConfig?: Partial<RateLimitConfig>
): RateLimitResult {
  const result = checkRateLimit(key, customConfig);
  if (result.allowed) {
    const now = Date.now();
    const baseConfig = RATE_LIMIT_CONFIGS[key] || {
      maxRequests: 10,
      windowMs: 60 * 1000
    };
    const windowStart = now - (customConfig?.windowMs || baseConfig.windowMs);
    const validTimestamps = getTimestamps(key).filter((t) => t > windowStart);
    validTimestamps.push(now);
    saveTimestamps(key, validTimestamps);
    return {
      ...result,
      remaining: Math.max(0, result.remaining - 1)
    };
  }
  return result;
}

/**
 * Reset a specific rate limit key
 */
export function resetRateLimit(key: string): void {
  try {
    localStorage.removeItem(`${STORAGE_PREFIX}${key}`);
  } catch {
    // Ignore
  }
}

// -------------------------------------------------------------
// Authentication Security Lockout (Brute Force Protection)
// -------------------------------------------------------------

interface StoredAuthLockout {
  failedAttempts: number;
  lockoutCount: number;
  lockoutExpiresAt: number;
  lastAttemptAt: number;
}

function getStoredAuthLockout(identifier: string): StoredAuthLockout {
  try {
    const raw = localStorage.getItem(`${AUTH_LOCKOUT_PREFIX}${identifier.toLowerCase()}`);
    if (!raw) {
      return { failedAttempts: 0, lockoutCount: 0, lockoutExpiresAt: 0, lastAttemptAt: 0 };
    }
    return JSON.parse(raw);
  } catch {
    return { failedAttempts: 0, lockoutCount: 0, lockoutExpiresAt: 0, lastAttemptAt: 0 };
  }
}

function saveStoredAuthLockout(identifier: string, state: StoredAuthLockout): void {
  try {
    localStorage.setItem(`${AUTH_LOCKOUT_PREFIX}${identifier.toLowerCase()}`, JSON.stringify(state));
  } catch {
    // Ignore
  }
}

/**
 * Check the authentication lockout status for an email or administrator ID
 */
export function getAuthLockoutStatus(identifier: string = 'global'): AuthLockoutState {
  const maxAttempts = RATE_LIMIT_CONFIGS.AUTH_LOGIN.maxRequests;
  const state = getStoredAuthLockout(identifier);
  const now = Date.now();

  // If lockout expired, reset failed attempts if window passed
  if (state.lockoutExpiresAt > 0 && now >= state.lockoutExpiresAt) {
    state.lockoutExpiresAt = 0;
    state.failedAttempts = 0;
    saveStoredAuthLockout(identifier, state);
  }

  // Clear attempts if last attempt was longer than window
  const windowMs = RATE_LIMIT_CONFIGS.AUTH_LOGIN.windowMs;
  if (state.lastAttemptAt > 0 && now - state.lastAttemptAt > windowMs && state.lockoutExpiresAt === 0) {
    state.failedAttempts = 0;
    saveStoredAuthLockout(identifier, state);
  }

  const isLocked = state.lockoutExpiresAt > now;
  const remainingSeconds = isLocked ? Math.ceil((state.lockoutExpiresAt - now) / 1000) : 0;
  const attemptsLeft = Math.max(0, maxAttempts - state.failedAttempts);

  return {
    isLocked,
    failedAttempts: state.failedAttempts,
    maxAttempts,
    attemptsLeft,
    lockoutExpiresAt: state.lockoutExpiresAt,
    remainingSeconds
  };
}

/**
 * Record a failed authentication attempt with progressive backoff lockout
 */
export function recordAuthFailure(identifier: string = 'global'): AuthLockoutState {
  const now = Date.now();
  const state = getStoredAuthLockout(identifier);
  const maxAttempts = RATE_LIMIT_CONFIGS.AUTH_LOGIN.maxRequests;

  state.failedAttempts = (state.failedAttempts || 0) + 1;
  state.lastAttemptAt = now;

  if (state.failedAttempts >= maxAttempts) {
    state.lockoutCount = (state.lockoutCount || 0) + 1;
    // Progressive lockout duration: 1st lockout = 60s, 2nd = 300s, 3rd+ = 900s
    let durationSeconds = 60;
    if (state.lockoutCount === 2) durationSeconds = 300;
    else if (state.lockoutCount >= 3) durationSeconds = 900;

    state.lockoutExpiresAt = now + durationSeconds * 1000;
  }

  saveStoredAuthLockout(identifier, state);
  return getAuthLockoutStatus(identifier);
}

/**
 * Clear authentication failures and lockout on successful sign-in
 */
export function recordAuthSuccess(identifier: string = 'global'): void {
  try {
    localStorage.removeItem(`${AUTH_LOCKOUT_PREFIX}${identifier.toLowerCase()}`);
  } catch {
    // Ignore
  }
}

/**
 * Reset all rate limits and lockouts across the system (for Super Admin use)
 */
export function clearAllRateLimits(): void {
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith(STORAGE_PREFIX) || key.startsWith(AUTH_LOCKOUT_PREFIX))) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

/**
 * Helper to throttle sequential async operations (e.g. creating 100 Google Calendar events)
 * Ensures delay between individual calls to avoid hitting 429 TPS quota limits.
 */
export async function executeThrottledBatch<T, R>(
  items: T[],
  handler: (item: T, index: number) => Promise<R>,
  delayBetweenMs: number = 150,
  onProgress?: (completed: number, total: number) => void
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i++) {
    const res = await handler(items[i], i);
    results.push(res);
    if (onProgress) {
      onProgress(i + 1, items.length);
    }
    if (i < items.length - 1 && delayBetweenMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayBetweenMs));
    }
  }
  return results;
}

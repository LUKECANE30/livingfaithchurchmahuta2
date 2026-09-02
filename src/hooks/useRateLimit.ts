import { useState, useEffect, useCallback } from 'react';
import {
  checkRateLimit,
  consumeRateLimit,
  resetRateLimit,
  getAuthLockoutStatus,
  recordAuthFailure,
  recordAuthSuccess,
  RateLimitConfig,
  RateLimitResult,
  AuthLockoutState
} from '../lib/rateLimiter';

/**
 * Hook for action-based rate limiting with countdown
 */
export function useRateLimit(key: string, customConfig?: Partial<RateLimitConfig>) {
  const [status, setStatus] = useState<RateLimitResult>(() => checkRateLimit(key, customConfig));
  const [remainingSeconds, setRemainingSeconds] = useState<number>(status.retryAfterSeconds);

  // Update check
  const refresh = useCallback(() => {
    const res = checkRateLimit(key, customConfig);
    setStatus(res);
    setRemainingSeconds(res.retryAfterSeconds);
    return res;
  }, [key, customConfig]);

  // Execute and consume rate limit token
  const consume = useCallback(() => {
    const res = consumeRateLimit(key, customConfig);
    setStatus(res);
    setRemainingSeconds(res.retryAfterSeconds);
    return res;
  }, [key, customConfig]);

  // Reset limit
  const reset = useCallback(() => {
    resetRateLimit(key);
    refresh();
  }, [key, refresh]);

  // Countdown timer if currently rate limited
  useEffect(() => {
    if (status.allowed || remainingSeconds <= 0) return;

    const interval = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          refresh();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [status.allowed, remainingSeconds, refresh]);

  return {
    allowed: status.allowed,
    remaining: status.remaining,
    totalLimit: status.totalLimit,
    remainingSeconds,
    message: status.message,
    consume,
    refresh,
    reset
  };
}

/**
 * Hook specifically for Authentication Brute Force Protection and lockout countdown
 */
export function useAuthLockout(identifier: string = 'global') {
  const [lockout, setLockout] = useState<AuthLockoutState>(() => getAuthLockoutStatus(identifier));
  const [countdown, setCountdown] = useState<number>(lockout.remainingSeconds);

  const refresh = useCallback(() => {
    const current = getAuthLockoutStatus(identifier);
    setLockout(current);
    setCountdown(current.remainingSeconds);
    return current;
  }, [identifier]);

  const onFailedAttempt = useCallback(() => {
    const next = recordAuthFailure(identifier);
    setLockout(next);
    setCountdown(next.remainingSeconds);
    return next;
  }, [identifier]);

  const onSuccess = useCallback(() => {
    recordAuthSuccess(identifier);
    refresh();
  }, [identifier, refresh]);

  // Live countdown ticker during lockout
  useEffect(() => {
    if (!lockout.isLocked || countdown <= 0) return;

    const timer = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          refresh();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [lockout.isLocked, countdown, refresh]);

  return {
    isLocked: lockout.isLocked,
    countdown,
    failedAttempts: lockout.failedAttempts,
    maxAttempts: lockout.maxAttempts,
    attemptsLeft: lockout.attemptsLeft,
    onFailedAttempt,
    onSuccess,
    refresh
  };
}

import { config } from './config';

// Small in-memory fixed-window limiter. Good enough for a free single-instance
// deployment; on serverless it limits per warm instance.

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export interface RateResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function rateLimit(key: string, limit: number, windowMs = 60_000): RateResult {
  if (!config.rateLimitEnabled) return { allowed: true, remaining: limit, retryAfterSeconds: 0 };
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  return { allowed: true, remaining: limit - bucket.count, retryAfterSeconds: 0 };
}

export function resetRateLimits(): void {
  buckets.clear();
}

// Occasional cleanup so the map does not grow without bound.
if (typeof setInterval === 'function') {
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, 5 * 60_000);
  // Do not keep the Node process alive just for cleanup.
  if (typeof timer === 'object' && 'unref' in timer) timer.unref();
}

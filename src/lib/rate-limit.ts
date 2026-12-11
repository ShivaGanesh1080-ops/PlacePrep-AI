import { NextResponse } from "next/server";

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

const globalForRateLimit = globalThis as unknown as {
  rateLimitBuckets?: Map<string, number[]>;
};

const buckets =
  globalForRateLimit.rateLimitBuckets ?? new Map<string, number[]>();

if (!globalForRateLimit.rateLimitBuckets) {
  globalForRateLimit.rateLimitBuckets = buckets;
}

function pruneStaleBuckets(now: number, maxWindowMs: number) {
  if (buckets.size < 1000) return;
  for (const [key, timestamps] of buckets.entries()) {
    const active = timestamps.filter((ts) => now - ts < maxWindowMs);
    if (active.length === 0) {
      buckets.delete(key);
    } else {
      buckets.set(key, active);
    }
  }
}

/**
 * Sliding-window in-memory rate limiter keyed by scope + user/IP identifier.
 */
export function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const recent = (buckets.get(bucketKey) || []).filter((ts) => ts > windowStart);

  if (recent.length >= maxRequests) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    buckets.set(bucketKey, recent);
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  recent.push(now);
  buckets.set(bucketKey, recent);
  pruneStaleBuckets(now, windowMs);

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - recent.length),
    retryAfterSec: 0,
  };
}

export function clearRateLimitBuckets() {
  buckets.clear();
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export function rateLimitErrorResponse(
  retryAfterSec: number,
  message = `Rate limit exceeded. Please retry in ${retryAfterSec}s.`
) {
  return NextResponse.json(
    { error: message, retryAfterSec },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSec) },
    }
  );
}

import { afterEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, clearRateLimitBuckets } from "@/lib/rate-limit";

describe("checkRateLimit", () => {
  afterEach(() => {
    clearRateLimitBuckets();
    vi.useRealTimers();
  });

  it("allows up to maxRequests and blocks the next call within the window", () => {
    expect(checkRateLimit("user:1", 3, 60_000).allowed).toBe(true);
    expect(checkRateLimit("user:1", 3, 60_000).allowed).toBe(true);
    expect(checkRateLimit("user:1", 3, 60_000).allowed).toBe(true);

    const blocked = checkRateLimit("user:1", 3, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it("isolates buckets per key", () => {
    checkRateLimit("copilot:u1", 1, 60_000);
    expect(checkRateLimit("copilot:u1", 1, 60_000).allowed).toBe(false);
    expect(checkRateLimit("copilot:u2", 1, 60_000).allowed).toBe(true);
    expect(checkRateLimit("resume:u1", 1, 60_000).allowed).toBe(true);
  });

  it("resets once the sliding window expires", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));

    expect(checkRateLimit("code:u1", 1, 10_000).allowed).toBe(true);
    expect(checkRateLimit("code:u1", 1, 10_000).allowed).toBe(false);

    vi.advanceTimersByTime(10_001);
    expect(checkRateLimit("code:u1", 1, 10_000).allowed).toBe(true);
  });
});

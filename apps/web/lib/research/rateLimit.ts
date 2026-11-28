/**
 * In-memory sliding-window rate limit for the public market check. Per server
 * process only: a restart or a second instance starts from zero, which is fine
 * for slowing down casual scraping of the RPC-backed check.
 */

export type RateLimitOptions = { max: number; windowMs: number };

const DEFAULTS: RateLimitOptions = { max: 5, windowMs: 600_000 };
/** Above this many keys, drop the ones with no call left in the window. */
const SWEEP_AT = 10_000;

const hits = new Map<string, number[]>();

function recent(key: string, now: number, windowMs: number): number[] {
  return (hits.get(key) ?? []).filter((t) => now - t < windowMs);
}

function sweep(now: number, windowMs: number): void {
  for (const [key, times] of hits) {
    if (!times.some((t) => now - t < windowMs)) hits.delete(key);
  }
}

/**
 * True when every key has room in its window; the call is then counted against
 * every key. A refused call counts against none of them.
 */
export function allowAll(keys: string[], now: number, opts: RateLimitOptions = DEFAULTS): boolean {
  const windows = keys.map((key) => [key, recent(key, now, opts.windowMs)] as const);
  if (windows.some(([, times]) => times.length >= opts.max)) return false;
  for (const [key, times] of windows) hits.set(key, [...times, now]);
  if (hits.size > SWEEP_AT) sweep(now, opts.windowMs);
  return true;
}

/** True (and counted) when `key` made fewer than `max` calls in the last `windowMs`. */
export function allow(key: string, now: number, opts: RateLimitOptions = DEFAULTS): boolean {
  return allowAll([key], now, opts);
}

/** Forget every key (tests). */
export function resetRateLimits(): void {
  hits.clear();
}

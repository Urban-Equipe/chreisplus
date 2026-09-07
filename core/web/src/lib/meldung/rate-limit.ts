import { createHash } from "node:crypto";

export type RateLimitStore = {
  hit(key: string, nowMs: number): boolean;
};

const DEFAULT_MAX_KEYS = 10_000;

export function createMemoryRateLimit(opts: {
  limit: number;
  windowMs: number;
  maxKeys?: number;
}): RateLimitStore & { size(): number } {
  const { limit, windowMs } = opts;
  const maxKeys = opts.maxKeys ?? DEFAULT_MAX_KEYS;
  const hits = new Map<string, number[]>();

  function prune(nowMs: number): void {
    const cutoff = nowMs - windowMs;
    for (const [key, timestamps] of hits) {
      const kept = timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) {
        hits.delete(key);
      } else if (kept.length !== timestamps.length) {
        hits.set(key, kept);
      }
    }
  }

  return {
    hit(key: string, nowMs: number): boolean {
      prune(nowMs);

      const timestamps = hits.get(key) ?? [];
      if (timestamps.length >= limit) {
        return false;
      }

      // A flood of distinct keys must not grow the map without bound; the
      // oldest insertion is dropped once the cap is reached.
      if (!hits.has(key) && hits.size >= maxKeys) {
        const oldest = hits.keys().next();
        if (!oldest.done) hits.delete(oldest.value);
      }

      timestamps.push(nowMs);
      hits.set(key, timestamps);
      return true;
    },

    size(): number {
      return hits.size;
    },
  };
}

export function hashIp(ip: string, salt: string): string {
  return createHash("sha256")
    .update(salt + "\0" + ip)
    .digest("hex");
}

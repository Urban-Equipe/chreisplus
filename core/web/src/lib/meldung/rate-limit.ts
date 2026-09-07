import { createHash } from "node:crypto";

export type RateLimitStore = {
  hit(key: string, nowMs: number): boolean;
};

export function createMemoryRateLimit(opts: {
  limit: number;
  windowMs: number;
}): RateLimitStore {
  const { limit, windowMs } = opts;
  const hits = new Map<string, number[]>();

  return {
    hit(key: string, nowMs: number): boolean {
      const cutoff = nowMs - windowMs;
      const timestamps = (hits.get(key) ?? []).filter((t) => t > cutoff);

      if (timestamps.length >= limit) {
        hits.set(key, timestamps);
        return false;
      }

      timestamps.push(nowMs);
      hits.set(key, timestamps);
      return true;
    },
  };
}

export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(salt + "\0" + ip).digest("hex");
}

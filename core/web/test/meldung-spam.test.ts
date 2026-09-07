import { describe, expect, it } from "vitest";

import { HONEYPOT_FIELD, isHoneypotFilled } from "../src/lib/meldung/honeypot";
import { createMemoryRateLimit, hashIp } from "../src/lib/meldung/rate-limit";

describe("honeypot", () => {
  it("detects filled firma", () => {
    expect(isHoneypotFilled({ [HONEYPOT_FIELD]: "bot" })).toBe(true);
    expect(isHoneypotFilled({ [HONEYPOT_FIELD]: "" })).toBe(false);
    expect(isHoneypotFilled({})).toBe(false);
  });
});

describe("rate limit", () => {
  it("allows 5 then blocks within window", () => {
    const store = createMemoryRateLimit({ limit: 5, windowMs: 600_000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) {
      expect(store.hit("abc", t0 + i)).toBe(true);
    }
    expect(store.hit("abc", t0 + 10)).toBe(false);
    expect(store.hit("other", t0 + 10)).toBe(true);
  });

  it("evicts keys once their window has passed", () => {
    const store = createMemoryRateLimit({ limit: 5, windowMs: 600_000 });
    const t0 = 1_000_000;
    for (let i = 0; i < 5; i++) {
      expect(store.hit("abc", t0 + i)).toBe(true);
    }
    expect(store.hit("abc", t0 + 10)).toBe(false);
    expect(store.size()).toBe(1);

    expect(store.hit("abc", t0 + 600_001)).toBe(true);
    expect(store.size()).toBe(1);

    // Nothing left inside the window: the key must not linger in the map.
    store.hit("other", t0 + 1_300_000);
    expect(store.size()).toBe(1);
  });

  it("caps the number of tracked keys", () => {
    const store = createMemoryRateLimit({
      limit: 5,
      windowMs: 600_000,
      maxKeys: 3,
    });
    for (let i = 0; i < 10; i++) {
      expect(store.hit(`key-${i}`, 1_000_000 + i)).toBe(true);
    }
    expect(store.size()).toBe(3);
  });

  it("hashes IP with salt stably", () => {
    expect(hashIp("1.2.3.4", "salt")).toBe(hashIp("1.2.3.4", "salt"));
    expect(hashIp("1.2.3.4", "salt")).not.toBe(hashIp("1.2.3.4", "other"));
  });
});

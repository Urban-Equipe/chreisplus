import { describe, expect, it } from "vitest";
import {
  BOUNCE_TAG_ISSUED_AT_MAX_SECONDS,
  bounceTagFromHeaderValue,
  bounceTagHeaderValue,
  compactDeliveryKey,
  signBounceTag,
  verifyBounceTag,
} from "../src/lib/abo/bounce-tag";
import { ABO_BOUNCE_TTL_DAYS, ABO_BOUNCE_TTL_MS } from "../src/lib/abo/token";

const KEYS = {
  current: { id: "k2", secret: "b".repeat(64) },
  previous: { id: "k1", secret: "a".repeat(64) },
};
const NOW = new Date("2026-09-08T10:00:00.000Z");
const AFTER = new Date("2026-09-01T10:00:00.000Z");
const BUILD = new Date("2026-09-08T07:00:00.000Z");
const ABO_ID = "abcdefghijklmno";

function expiry(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + ABO_BOUNCE_TTL_MS);
}

describe("compact bounce tag", () => {
  it("round-trips a signed tag with compact delivery correlation", () => {
    const deliveryKey = compactDeliveryKey(ABO_ID, AFTER, BUILD);
    const tag = signBounceTag(
      {
        aboId: ABO_ID,
        issuedAt: NOW,
        expiresAt: expiry(NOW),
        deliveryKey,
      },
      KEYS,
    );
    const verified = verifyBounceTag(tag, KEYS, NOW);
    expect(verified).toEqual({
      ok: true,
      payload: {
        aboId: ABO_ID,
        issuedAt: NOW,
        expiresAt: expiry(NOW),
        deliveryKey,
      },
    });
  });

  it("verifies tags signed with the previous key during rotation", () => {
    const deliveryKey = compactDeliveryKey(ABO_ID, AFTER, BUILD);
    const tag = signBounceTag(
      {
        aboId: ABO_ID,
        issuedAt: NOW,
        expiresAt: expiry(NOW),
        deliveryKey,
      },
      { current: KEYS.previous },
    );
    expect(verifyBounceTag(tag, KEYS, NOW).ok).toBe(true);
  });

  it("rejects tampered, malformed, expired, and future tags without throwing", () => {
    const deliveryKey = compactDeliveryKey(ABO_ID, AFTER, BUILD);
    const tag = signBounceTag(
      {
        aboId: ABO_ID,
        issuedAt: NOW,
        expiresAt: expiry(NOW),
        deliveryKey,
      },
      KEYS,
    );
    const encoded = tag.slice("b1.".length);
    const tampered = `b1.${encoded.slice(0, -3)}AAA`;
    expect(() => verifyBounceTag(tampered, KEYS, NOW)).not.toThrow();
    const tamperedResult = verifyBounceTag(tampered, KEYS, NOW);
    expect(tamperedResult.ok).toBe(false);
    if (!tamperedResult.ok) {
      expect(["signature", "format"]).toContain(tamperedResult.reason);
    }
    expect(verifyBounceTag("not-a-tag", KEYS, NOW)).toEqual({
      ok: false,
      reason: "format",
    });
    const expiredAt = new Date(expiry(NOW).getTime() + 1);
    const expired = verifyBounceTag(tag, KEYS, expiredAt);
    expect(expired.ok).toBe(false);
    if (!expired.ok) {
      expect(expired.reason).toBe("expired");
    }
    const future = verifyBounceTag(tag, KEYS, new Date(NOW.getTime() - 1000));
    expect(future.ok).toBe(false);
    if (!future.ok) {
      expect(future.reason).toBe("future");
    }
    expect(
      verifyBounceTag(
        tag,
        { current: { id: "x", secret: "z".repeat(64) } },
        NOW,
      ),
    ).toEqual({
      ok: false,
      reason: "signature",
    });
  });

  it("round-trips the tag through the bounce tag header", () => {
    const deliveryKey = compactDeliveryKey(ABO_ID, AFTER, BUILD);
    const tag = signBounceTag(
      {
        aboId: ABO_ID,
        issuedAt: NOW,
        expiresAt: expiry(NOW),
        deliveryKey,
      },
      KEYS,
    );
    expect(bounceTagHeaderValue(tag)).toBe(tag);
    expect(bounceTagFromHeaderValue(` ${tag}\t`)).toBe(tag);
  });

  it("fail-closes header values that cannot be a bounce tag", () => {
    expect(bounceTagHeaderValue("")).toBeNull();
    expect(bounceTagHeaderValue("x1.abc")).toBeNull();
    expect(bounceTagHeaderValue("b1.a b")).toBeNull();
    expect(bounceTagHeaderValue("b1.abc\r\nBcc: x@example.org")).toBeNull();
    expect(bounceTagHeaderValue(`b1.${"a".repeat(200)}`)).toBeNull();
    expect(bounceTagFromHeaderValue("<abo-digest@example.org>")).toBeNull();
  });

  it("uses deterministic compact delivery keys with >=60 bits", () => {
    const first = compactDeliveryKey(ABO_ID, AFTER, BUILD);
    const second = compactDeliveryKey(ABO_ID, AFTER, BUILD);
    const other = compactDeliveryKey(
      ABO_ID,
      AFTER,
      new Date("2026-09-08T08:00:00.000Z"),
    );
    expect(first).toBe(second);
    expect(first).not.toBe(other);
    expect(first.length).toBeGreaterThanOrEqual(11);
  });
});

describe("compactDeliveryKey contract", () => {
  it("preserves the 14-day bounce TTL constant used by batch delivery", () => {
    expect(ABO_BOUNCE_TTL_DAYS).toBe(14);
  });
});

describe("bounce tag signing", () => {
  it("requires exact 14-day expiry when signing bounce tags", () => {
    const deliveryKey = compactDeliveryKey(ABO_ID, AFTER, BUILD);
    expect(() =>
      signBounceTag(
        {
          aboId: ABO_ID,
          issuedAt: NOW,
          expiresAt: new Date(NOW.getTime() + ABO_BOUNCE_TTL_MS + 1000),
          deliveryKey,
        },
        KEYS,
      ),
    ).toThrow(/14 days/i);
  });

  it("rejects issue times outside the uint32 upper bound", () => {
    const deliveryKey = compactDeliveryKey(ABO_ID, AFTER, BUILD);
    const tooLate = new Date((BOUNCE_TAG_ISSUED_AT_MAX_SECONDS + 1) * 1000);
    expect(() =>
      signBounceTag(
        {
          aboId: ABO_ID,
          issuedAt: tooLate,
          expiresAt: new Date(tooLate.getTime() + ABO_BOUNCE_TTL_MS),
          deliveryKey,
        },
        KEYS,
      ),
    ).toThrow(/issuedAt/i);
  });

  it("binds MAC input to the bounce domain label without changing wire length", () => {
    const deliveryKey = compactDeliveryKey(ABO_ID, AFTER, BUILD);
    const tag = signBounceTag(
      {
        aboId: ABO_ID,
        issuedAt: NOW,
        expiresAt: expiry(NOW),
        deliveryKey,
      },
      KEYS,
    );
    expect(tag.startsWith("b1.")).toBe(true);
    expect(Buffer.byteLength(tag, "utf8")).toBeLessThanOrEqual(60);
    expect(verifyBounceTag(tag, KEYS, NOW).ok).toBe(true);
    expect(
      verifyBounceTag(
        tag,
        { current: { id: "k9", secret: "z".repeat(64) } },
        NOW,
      ),
    ).toEqual({ ok: false, reason: "signature" });
  });
});

import { describe, expect, it } from "vitest";
import {
  assertBounceEnvelopeCapacity,
  BOUNCE_TAG_ISSUED_AT_MAX_SECONDS,
  BOUNCE_TAG_MAX_ADDRESS_OCTETS,
  BOUNCE_TAG_MAX_LOCAL_OCTETS,
  compactDeliveryKey,
  composeBounceEnvelopeAddress,
  describeBounceEnvelopeRejection,
  maxBounceLocalOctets,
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

  it("keeps composed envelope addresses within RFC 5321 limits", () => {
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
    const address = composeBounceEnvelopeAddress(
      "bounce",
      "bounce.example.org",
      tag,
    );
    expect(address).not.toBeNull();
    expect(Buffer.byteLength(address ?? "", "utf8")).toBeLessThanOrEqual(
      BOUNCE_TAG_MAX_ADDRESS_OCTETS,
    );
    expect(
      Buffer.byteLength(address?.split("@")[0] ?? "", "utf8"),
    ).toBeLessThanOrEqual(BOUNCE_TAG_MAX_LOCAL_OCTETS);
  });

  it("validates worst-case bounce envelope capacity at startup", () => {
    expect(() =>
      assertBounceEnvelopeCapacity("bounce", "bounce.example.org", KEYS),
    ).not.toThrow();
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

describe("bounce envelope capacity", () => {
  it("allows exactly six ASCII bytes for ABO_BOUNCE_LOCAL with the current tag", () => {
    expect(maxBounceLocalOctets(KEYS)).toBe(6);
    expect(() =>
      assertBounceEnvelopeCapacity("bounce", "bounce.example.org", KEYS),
    ).not.toThrow();
    expect(() =>
      assertBounceEnvelopeCapacity("bounce1", "bounce.example.org", KEYS),
    ).toThrow(/RFC 5321/);
  });

  it("fail-closes composeBounceEnvelopeAddress on unsafe or oversized input", () => {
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
    expect(composeBounceEnvelopeAddress("", "example.org", tag)).toBeNull();
    expect(composeBounceEnvelopeAddress("local", "", tag)).toBeNull();
    expect(composeBounceEnvelopeAddress("local", "example.org", "")).toBeNull();
    expect(
      composeBounceEnvelopeAddress("has space", "example.org", tag),
    ).toBeNull();
    expect(
      composeBounceEnvelopeAddress("toolonglocalpart", "example.org", tag),
    ).toBeNull();
    expect(
      composeBounceEnvelopeAddress(
        "x".repeat(BOUNCE_TAG_MAX_LOCAL_OCTETS),
        "example.org",
        tag,
      ),
    ).toBeNull();
    const longDomain = `${"a".repeat(BOUNCE_TAG_MAX_ADDRESS_OCTETS)}.org`;
    expect(composeBounceEnvelopeAddress("b", longDomain, tag)).toBeNull();
  });

  it("describes why a bounce envelope address was rejected", () => {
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
    expect(describeBounceEnvelopeRejection("bounce", "example.org", tag)).toBe(
      null,
    );
    expect(describeBounceEnvelopeRejection("", "example.org", tag)).toBe(
      "empty bounce local part",
    );
  });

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

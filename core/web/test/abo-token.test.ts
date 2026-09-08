import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  ABO_BOUNCE_TTL_MS,
  ABO_CONFIRM_TTL_MS,
  signAboToken,
  verifyAboToken,
} from "../src/lib/abo/token";

const keys = {
  current: { id: "k2", secret: "b".repeat(64) },
  previous: { id: "k1", secret: "a".repeat(64) },
};
const now = new Date("2026-09-08T10:00:00Z");

function confirmExpiry(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + ABO_CONFIRM_TTL_MS);
}

function bounceExpiry(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + ABO_BOUNCE_TTL_MS);
}

describe("Abo tokens", () => {
  it("separates purposes and accepts the previous key", () => {
    const token = signAboToken(
      {
        aboId: "abc123",
        purpose: "confirm",
        issuedAt: now,
        expiresAt: confirmExpiry(now),
      },
      { current: keys.previous },
    );
    expect(verifyAboToken(token, "confirm", keys, now).ok).toBe(true);
    expect(verifyAboToken(token, "manage", keys, now)).toEqual({
      ok: false,
      reason: "purpose",
    });
  });

  it("rejects tampering and expiration", () => {
    const issuedAt = new Date("2026-09-01T10:00:00Z");
    const expiresAt = confirmExpiry(issuedAt);
    const token = signAboToken(
      {
        aboId: "abc123",
        purpose: "confirm",
        issuedAt,
        expiresAt,
      },
      keys,
    );
    expect(verifyAboToken(`${token}x`, "confirm", keys, issuedAt).ok).toBe(
      false,
    );
    expect(
      verifyAboToken(token, "confirm", keys, new Date("2026-09-09T10:00:00Z")),
    ).toEqual({ ok: false, reason: "expired" });
  });

  it("invalidates a token after its key is fully retired", () => {
    const token = signAboToken(
      {
        aboId: "abc123",
        purpose: "manage",
        issuedAt: now,
      },
      { current: keys.previous },
    );
    expect(
      verifyAboToken(token, "manage", { current: keys.current }, now),
    ).toEqual({
      ok: false,
      reason: "key",
    });
  });

  it("round-trips a 14-day bounce delivery key", () => {
    const token = signAboToken(
      {
        aboId: "abc123",
        purpose: "bounce",
        issuedAt: now,
        expiresAt: bounceExpiry(now),
        deliveryKey: "2026-09-08T10:00:00.000Z",
      },
      keys,
    );
    const result = verifyAboToken(token, "bounce", keys, now);
    expect(result.ok && result.payload.deliveryKey).toBe(
      "2026-09-08T10:00:00.000Z",
    );
  });

  it("exports exact confirm and bounce TTL constants", () => {
    expect(ABO_CONFIRM_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(ABO_BOUNCE_TTL_MS).toBe(14 * 24 * 60 * 60 * 1000);
  });

  it("requires exact confirm TTL at signing and rejects drift", () => {
    expect(() =>
      signAboToken(
        {
          aboId: "abc123",
          purpose: "confirm",
          issuedAt: now,
          expiresAt: new Date(now.getTime() + ABO_CONFIRM_TTL_MS + 1000),
        },
        keys,
      ),
    ).toThrow(/confirm.*exp/i);

    const token = signAboToken(
      {
        aboId: "abc123",
        purpose: "confirm",
        issuedAt: now,
        expiresAt: confirmExpiry(now),
      },
      keys,
    );
    expect(verifyAboToken(token, "confirm", keys, now).ok).toBe(true);
  });

  it("requires bounce deliveryKey and exact 14-day TTL", () => {
    expect(() =>
      signAboToken(
        {
          aboId: "abc123",
          purpose: "bounce",
          issuedAt: now,
          expiresAt: bounceExpiry(now),
        },
        keys,
      ),
    ).toThrow(/deliveryKey/i);

    expect(() =>
      signAboToken(
        {
          aboId: "abc123",
          purpose: "bounce",
          issuedAt: now,
          expiresAt: confirmExpiry(now),
          deliveryKey: "2026-09-08T10:00:00.000Z",
        },
        keys,
      ),
    ).toThrow(/bounce.*exp/i);
  });

  it("forbids expiry and deliveryKey on manage and unsubscribe tokens", () => {
    expect(() =>
      signAboToken(
        {
          aboId: "abc123",
          purpose: "manage",
          issuedAt: now,
          expiresAt: confirmExpiry(now),
        },
        keys,
      ),
    ).toThrow(/manage/i);

    expect(() =>
      signAboToken(
        {
          aboId: "abc123",
          purpose: "unsubscribe",
          issuedAt: now,
          deliveryKey: "2026-09-08T10:00:00.000Z",
        },
        keys,
      ),
    ).toThrow(/unsubscribe/i);
  });

  it("rejects signed payloads that violate purpose invariants", () => {
    const payloadPart = Buffer.from(
      JSON.stringify({
        v: 1,
        kid: keys.current.id,
        sub: "abc123",
        p: "m",
        iat: Math.floor(now.getTime() / 1000),
        exp: Math.floor(now.getTime() / 1000) + 3600,
      }),
    ).toString("base64url");
    const signature = createHmac("sha256", keys.current.secret)
      .update(`v1.${payloadPart}`)
      .digest("base64url")
      .replace(/=+$/, "");
    const tampered = `v1.${payloadPart}.${signature}`;

    expect(verifyAboToken(tampered, "manage", keys, now)).toEqual({
      ok: false,
      reason: "format",
    });
  });

  it("treats the expiry instant as still valid", () => {
    const expiresAt = confirmExpiry(now);
    const token = signAboToken(
      {
        aboId: "abc123",
        purpose: "confirm",
        issuedAt: now,
        expiresAt,
      },
      keys,
    );
    expect(verifyAboToken(token, "confirm", keys, expiresAt)).toEqual({
      ok: true,
      payload: expect.objectContaining({ aboId: "abc123", purpose: "confirm" }),
    });
    expect(
      verifyAboToken(token, "confirm", keys, new Date(expiresAt.getTime() + 1)),
    ).toEqual({ ok: false, reason: "expired" });
  });

  it("throws before signing when Date inputs are invalid", () => {
    expect(() =>
      signAboToken(
        {
          aboId: "abc123",
          purpose: "manage",
          issuedAt: new Date(Number.NaN),
        },
        keys,
      ),
    ).toThrow(/issuedAt/i);
  });

  it("never throws on malformed attacker-controlled input", () => {
    const malformed = [
      "",
      "v1",
      "v1.payload",
      "v2.a.b",
      "v1.!!!.abc",
      `v1.${"A".repeat(5000)}.abc`,
      null,
      undefined,
      123,
      { token: "nope" },
    ] as unknown[];

    for (const token of malformed) {
      expect(() => verifyAboToken(token, "confirm", keys, now)).not.toThrow();
      expect(verifyAboToken(token, "confirm", keys, now).ok).toBe(false);
    }

    expect(verifyAboToken("v1.e30.abc", "confirm", keys, now)).toEqual({
      ok: false,
      reason: "format",
    });
    expect(verifyAboToken("v1.[1,2,3].abc", "confirm", keys, now)).toEqual({
      ok: false,
      reason: "format",
    });
  });

  it("rejects non-canonical base64url encodings", () => {
    const token = signAboToken(
      {
        aboId: "abc123",
        purpose: "manage",
        issuedAt: now,
      },
      keys,
    );
    const [, payloadPart, signaturePart] = token.split(".");
    const paddedPayload = `${payloadPart}=`;
    expect(
      verifyAboToken(
        `v1.${paddedPayload}.${signaturePart}`,
        "manage",
        keys,
        now,
      ).ok,
    ).toBe(false);
  });
});

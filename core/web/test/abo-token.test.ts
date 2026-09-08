import { describe, expect, it } from "vitest";
import { signAboToken, verifyAboToken } from "../src/lib/abo/token";

const keys = {
  current: { id: "k2", secret: "b".repeat(64) },
  previous: { id: "k1", secret: "a".repeat(64) },
};
const now = new Date("2026-09-08T10:00:00Z");

describe("Abo tokens", () => {
  it("separates purposes and accepts the previous key", () => {
    const token = signAboToken(
      {
        aboId: "abc123",
        purpose: "confirm",
        issuedAt: now,
        expiresAt: new Date("2026-09-15T10:00:00Z"),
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
    const token = signAboToken(
      {
        aboId: "abc123",
        purpose: "confirm",
        issuedAt: now,
        expiresAt: new Date("2026-09-09T10:00:00Z"),
      },
      keys,
    );
    expect(verifyAboToken(`${token}x`, "confirm", keys, now).ok).toBe(false);
    expect(
      verifyAboToken(token, "confirm", keys, new Date("2026-09-10T10:00:00Z")),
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
        expiresAt: new Date("2026-09-22T10:00:00Z"),
        deliveryKey: "2026-09-08T10:00:00.000Z",
      },
      keys,
    );
    const result = verifyAboToken(token, "bounce", keys, now);
    expect(result.ok && result.payload.deliveryKey).toBe(
      "2026-09-08T10:00:00.000Z",
    );
  });
});

import { describe, expect, it } from "vitest";
import { ABO_CONFIRM_TTL_MS, verifyAboToken } from "../src/lib/abo/token";
import { ABO_SSR_TEST_KEYS, signAboSsrToken } from "./helpers/abo-ssr-fixture";

describe("abo SSR fixture tokens", () => {
  it("signs confirmation tokens valid against the runtime verification clock", () => {
    const signedAt = new Date();
    const token = signAboSsrToken("confirm", signedAt);
    expect(
      verifyAboToken(token, "confirm", ABO_SSR_TEST_KEYS, new Date()),
    ).toMatchObject({ ok: true });
  });

  it("does not reuse a stale fixed issuedAt that expires before verification", () => {
    const staleIssuedAt = new Date("2026-09-08T10:00:00+02:00");
    const token = signAboSsrToken("confirm", staleIssuedAt);
    const afterTtl = new Date(staleIssuedAt.getTime() + ABO_CONFIRM_TTL_MS + 1);
    expect(
      verifyAboToken(token, "confirm", ABO_SSR_TEST_KEYS, afterTtl),
    ).toEqual({ ok: false, reason: "expired" });
  });
});

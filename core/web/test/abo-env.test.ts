import { describe, expect, it } from "vitest";

import { readAboEnv } from "../src/lib/abo/env";

const VALID_SECRET = "x".repeat(32);

function completeEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    PB_API_TOKEN: "pb-token",
    SMTP_HOST: "mail.example.org",
    SMTP_PORT: "587",
    SMTP_USER: "smtp-user",
    SMTP_PASS: "smtp-pass",
    SMTP_FROM: "noreply@example.org",
    CHREISPLUS_SITE: "https://stadt.example.org",
    ABO_HMAC_CURRENT_KID: "k2",
    ABO_HMAC_CURRENT_SECRET: VALID_SECRET,
    ABO_RATE_LIMIT_SALT: "rate-limit-salt",
    ABO_BOUNCE_LOCAL: "bounce",
    ABO_BOUNCE_DOMAIN: "bounce.example.org",
    IMAP_HOST: "imap.example.org",
    IMAP_PORT: "993",
    IMAP_USER: "imap-user",
    IMAP_PASS: "imap-pass",
    IMAP_TLS: "true",
    ...overrides,
  };
}

describe("readAboEnv", () => {
  it("reads a complete configuration with PocketBase and SMTP defaults", () => {
    const env = readAboEnv(completeEnv(), { isProd: true });

    expect(env.pb).toEqual({
      baseUrl: "http://127.0.0.1:8090",
      createToken: "pb-token",
    });
    expect(env.smtp.port).toBe(587);
    expect(env.publicOrigin).toBe("https://stadt.example.org");
    expect(env.keys.current).toEqual({ id: "k2", secret: VALID_SECRET });
    expect(env.keys.previous).toBeUndefined();
    expect(env.bounce).toEqual({
      local: "bounce",
      domain: "bounce.example.org",
      address: "bounce@bounce.example.org",
    });
    expect(env.imap).toEqual({
      host: "imap.example.org",
      port: 993,
      user: "imap-user",
      pass: "imap-pass",
      tls: true,
    });
    expect(env.rateLimitSalt).toBe("rate-limit-salt");
    expect(env.base).toBe("/");
  });

  it("reads CHREISPLUS_BASE with trailing slash normalization", () => {
    const env = readAboEnv(completeEnv({ CHREISPLUS_BASE: "portal" }), {
      isProd: false,
    });
    expect(env.base).toBe("/portal/");
  });

  it("accepts an optional previous key pair", () => {
    const env = readAboEnv(
      completeEnv({
        ABO_HMAC_PREVIOUS_KID: "k1",
        ABO_HMAC_PREVIOUS_SECRET: "y".repeat(32),
      }),
      { isProd: true },
    );

    expect(env.keys.previous).toEqual({
      id: "k1",
      secret: "y".repeat(32),
    });
  });

  it("names every missing required variable", () => {
    expect(() =>
      readAboEnv(completeEnv({ SMTP_PASS: "", IMAP_USER: undefined }), {
        isProd: false,
      }),
    ).toThrow(/SMTP_PASS, IMAP_USER/);
  });

  it("rejects a partial previous-key pair", () => {
    expect(() =>
      readAboEnv(completeEnv({ ABO_HMAC_PREVIOUS_KID: "k1" }), {
        isProd: false,
      }),
    ).toThrow(/ABO_HMAC_PREVIOUS_SECRET/);
    expect(() =>
      readAboEnv(completeEnv({ ABO_HMAC_PREVIOUS_SECRET: VALID_SECRET }), {
        isProd: false,
      }),
    ).toThrow(/ABO_HMAC_PREVIOUS_KID/);
  });

  it("rejects reused current and previous key IDs", () => {
    expect(() =>
      readAboEnv(
        completeEnv({
          ABO_HMAC_PREVIOUS_KID: "k2",
          ABO_HMAC_PREVIOUS_SECRET: "y".repeat(32),
        }),
        { isProd: false },
      ),
    ).toThrow(/ABO_HMAC_PREVIOUS_KID/);
  });

  it("rejects HMAC secrets shorter than 32 bytes", () => {
    expect(() =>
      readAboEnv(completeEnv({ ABO_HMAC_CURRENT_SECRET: "short" }), {
        isProd: false,
      }),
    ).toThrow(/ABO_HMAC_CURRENT_SECRET/);
  });

  it("rejects invalid SMTP and IMAP ports", () => {
    for (const port of [
      "",
      "0",
      "-1",
      "58a7",
      "587.5",
      "99999",
      " 587",
      "+587",
    ]) {
      expect(() =>
        readAboEnv(completeEnv({ SMTP_PORT: port }), { isProd: false }),
      ).toThrow(/SMTP_PORT/);
      expect(() =>
        readAboEnv(completeEnv({ IMAP_PORT: port }), { isProd: false }),
      ).toThrow(/IMAP_PORT/);
    }
  });

  it("requires IMAP TLS in production", () => {
    expect(() =>
      readAboEnv(completeEnv({ IMAP_TLS: "false" }), { isProd: true }),
    ).toThrow(/IMAP_TLS/);
  });

  it("requires the rate limit salt only in production", () => {
    const env = completeEnv({ ABO_RATE_LIMIT_SALT: undefined });
    expect(() => readAboEnv(env, { isProd: true })).toThrow(
      /ABO_RATE_LIMIT_SALT/,
    );
    expect(readAboEnv(env, { isProd: false }).rateLimitSalt).toBe(
      "chreisplus-development-only",
    );
  });

  it("does not read configuration from PUBLIC_ variables", () => {
    expect(() =>
      readAboEnv(
        completeEnv({
          ABO_HMAC_CURRENT_SECRET: undefined,
          PUBLIC_ABO_HMAC_CURRENT_SECRET: VALID_SECRET,
        }),
        { isProd: false },
      ),
    ).toThrow(/ABO_HMAC_CURRENT_SECRET/);
  });

  it("rejects unsafe bounce local parts", () => {
    for (const local of [
      "has space",
      "comma,part",
      "angle>part",
      "<angle",
      "at@sign",
      "cr\rpart",
      "lf\npart",
    ]) {
      expect(() =>
        readAboEnv(completeEnv({ ABO_BOUNCE_LOCAL: local }), { isProd: false }),
      ).toThrow(/ABO_BOUNCE_LOCAL/);
    }
  });

  it("validates bounce domain as a plain hostname and lowercases it", () => {
    const env = readAboEnv(
      completeEnv({ ABO_BOUNCE_DOMAIN: "Bounce.Example.ORG" }),
      { isProd: false },
    );
    expect(env.bounce.domain).toBe("bounce.example.org");
    expect(env.bounce.address).toBe("bounce@bounce.example.org");

    for (const domain of [
      "https://bounce.example.org",
      "bounce.example.org/path",
      "bounce.example.org:993",
      "not a hostname",
    ]) {
      expect(() =>
        readAboEnv(completeEnv({ ABO_BOUNCE_DOMAIN: domain }), {
          isProd: false,
        }),
      ).toThrow(/ABO_BOUNCE_DOMAIN/);
    }
  });

  it("rejects a bounce address whose domain does not match the configured domain", () => {
    expect(() =>
      readAboEnv(
        completeEnv({
          ABO_BOUNCE_LOCAL: "bounce.other.org",
          ABO_BOUNCE_DOMAIN: "bounce.example.org",
        }),
        { isProd: false },
      ),
    ).toThrow(/ABO_BOUNCE_LOCAL/);
  });

  it("accepts any ABO_BOUNCE_LOCAL up to the 64-byte RFC 5321 local-part limit", () => {
    const env = readAboEnv(completeEnv({ ABO_BOUNCE_LOCAL: "x".repeat(64) }), {
      isProd: false,
    });
    expect(env.bounce.address).toBe(`${"x".repeat(64)}@bounce.example.org`);
    expect(() =>
      readAboEnv(completeEnv({ ABO_BOUNCE_LOCAL: "x".repeat(65) }), {
        isProd: false,
      }),
    ).toThrow(/at most 64 ASCII bytes/);
  });

  it("rejects non-ASCII ABO_BOUNCE_LOCAL before octet sizing", () => {
    expect(() =>
      readAboEnv(completeEnv({ ABO_BOUNCE_LOCAL: "bönce" }), {
        isProd: false,
      }),
    ).toThrow(/ABO_BOUNCE_LOCAL/);
  });

  it("requires HTTPS public origin in production", () => {
    expect(() =>
      readAboEnv(completeEnv({ CHREISPLUS_SITE: "http://stadt.example.org" }), {
        isProd: true,
      }),
    ).toThrow(/CHREISPLUS_SITE must use https in production/);
    expect(
      readAboEnv(
        completeEnv({ CHREISPLUS_SITE: "https://stadt.example.org" }),
        {
          isProd: true,
        },
      ).publicOrigin,
    ).toBe("https://stadt.example.org");
  });
});

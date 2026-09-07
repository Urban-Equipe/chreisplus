import { describe, expect, it } from "vitest";

import { clientIpFromForwardedFor } from "../src/lib/meldung/client-ip";
import { readMeldungEnv } from "../src/lib/meldung/env";

function completeEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    PB_API_TOKEN: "pb-token",
    SMTP_HOST: "mail.infomaniak.com",
    SMTP_PORT: "587",
    SMTP_USER: "smtp-user",
    SMTP_PASS: "smtp-pass",
    SMTP_FROM: "noreply@example.org",
    MODERATION_EMAIL: "mod@example.org",
    MELDUNG_RATE_LIMIT_SALT: "secret-salt",
    ...overrides,
  };
}

describe("readMeldungEnv", () => {
  it("reads a complete configuration with PocketBase defaults", () => {
    const env = readMeldungEnv(completeEnv(), { isProd: true });

    expect(env.pb).toEqual({
      baseUrl: "http://127.0.0.1:8090",
      collection: "meldungen",
      createToken: "pb-token",
    });
    expect(env.smtp.port).toBe(587);
    expect(env.rateLimitSalt).toBe("secret-salt");
  });

  it("names every missing required variable", () => {
    expect(() =>
      readMeldungEnv(
        completeEnv({ SMTP_PASS: "", MODERATION_EMAIL: undefined }),
        { isProd: false },
      ),
    ).toThrow(/SMTP_PASS, MODERATION_EMAIL/);
  });

  it("rejects an invalid SMTP_PORT", () => {
    for (const port of ["", "0", "-1", "58a7", "587.5", "99999", "Infinity"]) {
      expect(() =>
        readMeldungEnv(completeEnv({ SMTP_PORT: port }), { isProd: false }),
      ).toThrow(/SMTP_PORT/);
    }
  });

  it("requires the rate limit salt only in production", () => {
    const env = completeEnv({ MELDUNG_RATE_LIMIT_SALT: undefined });
    expect(() => readMeldungEnv(env, { isProd: true })).toThrow(
      /MELDUNG_RATE_LIMIT_SALT/,
    );
    expect(readMeldungEnv(env, { isProd: false }).rateLimitSalt).toBe(
      "chreisplus-development-only",
    );
  });
});

describe("clientIpFromForwardedFor", () => {
  it("takes the last hop, which Caddy overwrites with remote_host", () => {
    expect(clientIpFromForwardedFor("203.0.113.7")).toBe("203.0.113.7");
    // A client supplied header can only prepend entries.
    expect(clientIpFromForwardedFor("1.2.3.4, 203.0.113.7")).toBe(
      "203.0.113.7",
    );
    expect(clientIpFromForwardedFor(" 1.2.3.4 ,  203.0.113.7 , ")).toBe(
      "203.0.113.7",
    );
  });

  it("falls back when the header is absent or empty", () => {
    expect(clientIpFromForwardedFor(null)).toBe("0.0.0.0");
    expect(clientIpFromForwardedFor("")).toBe("0.0.0.0");
    expect(clientIpFromForwardedFor("  ,  ")).toBe("0.0.0.0");
  });
});

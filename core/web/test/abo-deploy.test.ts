import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { a11yPaths } from "./a11y/inventory";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

function readRepo(relativePath: string): string {
  return readFileSync(`${repoRoot}/${relativePath}`, "utf8");
}

const ABO_SECRET_ENV_VARS = [
  "ABO_HMAC_CURRENT_KID",
  "ABO_HMAC_CURRENT_SECRET",
  "ABO_HMAC_PREVIOUS_KID",
  "ABO_HMAC_PREVIOUS_SECRET",
  "ABO_RATE_LIMIT_SALT",
  "ABO_BOUNCE_LOCAL",
  "ABO_BOUNCE_DOMAIN",
  "IMAP_HOST",
  "IMAP_PORT",
  "IMAP_USER",
  "IMAP_PASS",
  "IMAP_TLS",
] as const;

const ABO_A11Y_PATH_SUFFIXES = [
  "de/liste/aktivitaet/kategorie/food/",
  "de/abo/bestaetigen/",
  "de/abo/verwalten/",
  "de/abo/beenden/",
] as const;

describe("Abo deployment policy", () => {
  const caddy = readRepo("docs/deploy/caddy-node.example.caddyfile");
  const rootReadme = readRepo("README.md");
  const webReadme = readRepo("core/web/README.md");
  const pocketbaseReadme = readRepo("core/pocketbase/README.md");
  const opsDocs = `${rootReadme}\n${webReadme}\n${pocketbaseReadme}`;

  it("proxies Abo routes through Node with trusted X-Forwarded-For", () => {
    expect(caddy).toContain("@abo_routes path /de/abo/*");
    expect(caddy).toMatch(
      /@abo_routes[\s\S]*header_up X-Forwarded-For \{remote_host\}/,
    );
  });

  it("documents the Abo batch command without PUBLIC secrets", () => {
    expect(opsDocs).toContain("npm run abo:batch");
    expect(opsDocs).not.toContain("PUBLIC_ABO");
  });

  it("lists every Abo secret env var by exact name", () => {
    for (const name of ABO_SECRET_ENV_VARS) {
      expect(opsDocs, `missing ${name}`).toContain(name);
    }
  });

  it("documents DSN mailbox, quarantine, and daily run order", () => {
    expect(opsDocs).toMatch(/UIDPLUS/i);
    expect(opsDocs).toMatch(/Quarantine|quarantine/i);
    expect(opsDocs).toMatch(/catch.?all|catch-all/i);
    expect(opsDocs).toMatch(/IMAP_TLS/i);
    expect(opsDocs).toMatch(
      /data build[\s\S]*(deploy|snapshot)[\s\S]*abo:batch|build[\s\S]*deploy[\s\S]*npm run abo:batch/i,
    );
  });

  it("documents key rotation, pending cleanup, retries, and at-least-once SMTP", () => {
    expect(opsDocs).toMatch(/ABO_HMAC_PREVIOUS/i);
    expect(opsDocs).toMatch(/seven|7.?day|sieben/i);
    expect(opsDocs).toMatch(/lease|Lease/i);
    expect(opsDocs).toMatch(/at.?least.?once|duplicate/i);
  });

  it("documents CHREISPLUS_BASE parity with Astro BASE_URL", () => {
    expect(opsDocs).toContain("CHREISPLUS_BASE");
    expect(opsDocs).toMatch(/BASE_URL|import\.meta\.env\.BASE_URL/);
  });

  it("documents PocketBase datetime-filter smoke with space-separated UTC", () => {
    expect(pocketbaseReadme).toMatch(
      /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}Z/,
    );
    expect(pocketbaseReadme).toMatch(/naechster_lauf_am|bestaetigt_am/);
  });

  for (const suffix of ABO_A11Y_PATH_SUFFIXES) {
    it(`includes ${suffix} in the a11y inventory`, () => {
      expect(
        a11yPaths().some((path) => path.endsWith(suffix)),
        `missing inventory path ending in ${suffix}`,
      ).toBe(true);
    });
  }
});

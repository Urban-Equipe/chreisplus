import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { a11yPaths } from "./a11y/inventory";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

const RELEASE = "/var/www/chreisplus/current";
const WEB = `${RELEASE}/core/web`;
const DIST = `${WEB}/dist`;
const INSTANCE = `${RELEASE}/instance`;

function readRepo(relativePath: string): string {
  return readFileSync(`${repoRoot}/${relativePath}`, "utf8");
}

/** Non-greedy: Abo relay block only, not filter_mounts or later handles. */
function aboRelayBlock(caddy: string): string {
  const match = caddy.match(
    /@abo_routes[\s\S]*?handle @abo_routes \{[^}]*header_up X-Forwarded-For \{remote_host\}[^}]*\}/,
  );
  return match?.[0] ?? "";
}

function blockIndex(source: string, marker: string): number {
  const index = source.indexOf(marker);
  expect(index, `missing marker: ${marker}`).toBeGreaterThanOrEqual(0);
  return index;
}

const ABO_REQUIRED_ENV = [
  "PB_API_TOKEN",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "CHREISPLUS_SITE",
  "ABO_HMAC_CURRENT_KID",
  "ABO_HMAC_CURRENT_SECRET",
  "ABO_RATE_LIMIT_SALT",
  "ABO_BOUNCE_LOCAL",
  "ABO_BOUNCE_DOMAIN",
  "IMAP_HOST",
  "IMAP_PORT",
  "IMAP_USER",
  "IMAP_PASS",
  "IMAP_TLS",
] as const;

const ABO_OPTIONAL_ENV = [
  "ABO_HMAC_PREVIOUS_KID",
  "ABO_HMAC_PREVIOUS_SECRET",
  "PB_URL",
  "CHREISPLUS_BASE",
] as const;

const ABO_A11Y_INVENTORY = [
  "de/liste/aktivitaet/kategorie/food/",
  "de/abo/hinweis/",
  "de/abo/bestaetigen/",
  "de/abo/verwalten/",
  "de/abo/beenden/",
] as const;

const FORBIDDEN_SMTP_CLAIMS = [
  /at most one duplicate/i,
  /höchstens einer Duplikat/i,
  /atLeastOnceRisk.*crash/i,
  /atLeastOnceRisk.*process crash/i,
] as const;

describe("Abo deployment policy", () => {
  const caddy = readRepo("docs/deploy/caddy-node.example.caddyfile");
  const rootReadme = readRepo("README.md");
  const webReadme = readRepo("core/web/README.md");
  const pocketbaseReadme = readRepo("core/pocketbase/README.md");
  const batchOpsSection = `${caddy}\n${webReadme}`;

  it("defines a coherent release tree with matching dist paths", () => {
    expect(caddy).toContain(`${DIST}/client`);
    expect(caddy).toContain(`${WEB}`);
    expect(caddy).toContain(`${INSTANCE}`);
    expect(rootReadme).toContain(`${RELEASE}/`);
    expect(rootReadme).toContain("core/web/dist/client");
    expect(rootReadme).toContain("state/build-meta.json");
  });

  it("keeps Node SSR root, WorkingDirectory, and ExecStart on the same dist tree", () => {
    expect(caddy).toContain(`root * ${DIST}/client`);
    expect(caddy).toContain(`WorkingDirectory=${WEB}`);
    expect(caddy).toMatch(
      new RegExp(`ExecStart=/usr/bin/node ${DIST}/server/entry\\.mjs`),
    );
  });

  it("runs the batch from core/web with package.json and tsx source available", () => {
    expect(caddy).toContain(`WorkingDirectory=${WEB}`);
    expect(caddy).toContain("npm run abo:batch");
    expect(caddy).toContain("package.json");
    expect(caddy).toContain("node_modules");
    expect(caddy).toContain("src/scripts/abo-batch.ts");
    expect(webReadme).toContain("npm run abo:batch");
    expect(webReadme).toContain("cd core/web");
  });

  it("proxies Abo routes before static handling with non-greedy X-Forwarded-For", () => {
    const aboBlock = aboRelayBlock(caddy);
    expect(aboBlock).toContain("@abo_routes path /de/abo/*");
    expect(aboBlock).toContain("header_up X-Forwarded-For {remote_host}");
    expect(aboBlock).not.toContain("@filter_mounts");

    const aboIdx = blockIndex(caddy, "handle @abo_routes");
    const filterIdx = blockIndex(caddy, "handle @filter_mounts");
    const staticIdx = blockIndex(caddy, "\thandle {\n\t\ttry_files");
    expect(aboIdx).toBeLessThan(filterIdx);
    expect(filterIdx).toBeLessThan(staticIdx);
  });

  it("documents root and subpath CHREISPLUS_BASE matcher parity", () => {
    expect(caddy).toContain("CHREISPLUS_BASE=/");
    expect(caddy).toContain("CHREISPLUS_BASE=/portal/");
    expect(caddy).toContain("@abo_routes path /portal/de/abo/*");
    expect(caddy).toContain("@abo_routes path /de/abo/*");
    expect(rootReadme).toMatch(/CHREISPLUS_BASE.*import\.meta\.env\.BASE_URL/s);
    expect(rootReadme).toMatch(
      /Caddy.*CHREISPLUS_BASE|CHREISPLUS_BASE.*Caddy/s,
    );
  });

  it("lists every required Abo env var in the batch/systemd section", () => {
    for (const name of ABO_REQUIRED_ENV) {
      expect(batchOpsSection, `batch ops missing ${name}`).toContain(name);
    }
    for (const name of ABO_OPTIONAL_ENV) {
      expect(batchOpsSection, `batch ops missing optional ${name}`).toContain(
        name,
      );
    }
    expect(batchOpsSection).not.toContain("PUBLIC_ABO");
  });

  it("derives buildInstant from the activated snapshot, not a stale pinned env", () => {
    expect(caddy).toMatch(
      /build-meta\.json[\s\S]*buildInstant|buildInstant[\s\S]*build-meta\.json/,
    );
    expect(caddy).toMatch(/do not|nicht|omit|avoid|without|unset|leave unset/i);
    expect(caddy).not.toMatch(
      /Daily Abo batch[\s\S]*Environment=CHREISPLUS_BUILD_TIME=\d{4}-\d{2}-\d{2}/,
    );
    expect(webReadme).toContain("build-meta.json");
    expect(webReadme).toMatch(
      /CHREISPLUS_BUILD_TIME first, then[\s\S]*build-meta\.json/,
    );
  });

  it("documents a contiguous daily run-order section before batch execution", () => {
    const runOrder = caddy.match(
      /=== Daily run order ===[\s\S]*?=== End daily run order ===/,
    );
    expect(runOrder?.[0]).toMatch(/data build/i);
    expect(runOrder?.[0]).toMatch(/build-meta\.json/);
    expect(runOrder?.[0]).toMatch(/npm run build/);
    expect(runOrder?.[0]).toMatch(/npm run abo:batch/);
    expect(runOrder?.[0].indexOf("npm run build")).toBeLessThan(
      runOrder?.[0].indexOf("npm run abo:batch") ?? -1,
    );
  });

  it("states honest SMTP duplicate semantics without false crash observability", () => {
    for (const doc of [rootReadme, webReadme]) {
      for (const forbidden of FORBIDDEN_SMTP_CLAIMS) {
        expect(doc).not.toMatch(forbidden);
      }
      expect(doc).toMatch(/exactly-once|Exactly-once|kein Exactly-once/i);
      expect(doc).toMatch(
        /retry|wiederhol|boundaries unchanged|Grenze.*unverändert/i,
      );
    }
    expect(rootReadme).toMatch(
      /atLeastOnceRisk[\s\S]*Persistence|PersistenceError[\s\S]*atLeastOnceRisk|same run/i,
    );
  });

  it("separates UIDPLUS UID deletion from MOVE quarantine wording", () => {
    for (const doc of [rootReadme, webReadme, pocketbaseReadme]) {
      expect(doc).toMatch(/UIDPLUS/i);
      expect(doc).toMatch(/UID/i);
      expect(doc).toMatch(/Quarantine|quarantine/i);
      expect(doc).not.toMatch(/UIDPLUS[\s\S]{0,80}quarantine/i);
      expect(doc).not.toMatch(/UIDPLUS[\s\S]{0,80}move unparseable/i);
    }
    expect(pocketbaseReadme).toMatch(/MOVE|messageMove|move/i);
    expect(pocketbaseReadme).toMatch(/not copied into PocketBase/i);
  });

  it("documents PocketBase datetime-filter smoke with space-separated UTC", () => {
    expect(pocketbaseReadme).toMatch(
      /\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}Z/,
    );
    expect(pocketbaseReadme).toMatch(/naechster_lauf_am/);
    expect(pocketbaseReadme).toMatch(/bestaetigt_am/);
  });

  for (const suffix of ABO_A11Y_INVENTORY) {
    it(`includes ${suffix} in the a11y inventory`, () => {
      expect(
        a11yPaths().some((path) => path.endsWith(suffix)),
        `missing inventory path ending in ${suffix}`,
      ).toBe(true);
    });
  }
});

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { a11yPaths } from "./a11y/inventory";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

const RELEASE = "/var/www/chreisplus/current";
const STAGED = "/var/www/chreisplus/releases";
const WEB = `${RELEASE}/core/web`;
const DIST = `${WEB}/dist`;
const INSTANCE = `${RELEASE}/instance`;

function readRepo(relativePath: string): string {
  return readFileSync(`${repoRoot}/${relativePath}`, "utf8");
}

function sectionBetween(
  source: string,
  startMarker: string,
  endMarker: string,
): string {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  if (start < 0 || end < 0) {
    return "";
  }
  return source.slice(start, end);
}

function stagedReleaseProcedure(docs: string): string {
  const match = docs.match(
    /=== Staged release procedure ===[\s\S]*?=== End staged release procedure ===/,
  );
  return match?.[0] ?? "";
}

function dailyRunOrder(caddy: string): string {
  const match = caddy.match(
    /=== Daily run order ===[\s\S]*?=== End daily run order ===/,
  );
  return match?.[0] ?? "";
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

const NODE_SSR_REQUIRED_ENV = [
  "CHREISPLUS_INSTANCE",
  "CHREISPLUS_SCHEMAS",
  "CHREISPLUS_SITE",
  "CHREISPLUS_BASE",
  "PB_API_TOKEN",
  "PB_COLLECTION",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "MODERATION_EMAIL",
  "MELDUNG_RATE_LIMIT_SALT",
  ...ABO_REQUIRED_ENV,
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
  const opsDocs = `${caddy}\n${rootReadme}\n${webReadme}`;
  const staged = stagedReleaseProcedure(opsDocs);
  const nodeSsrSection = sectionBetween(
    caddy,
    "# Node SSR (systemd example)",
    "# Daily Abo batch",
  );
  const batchSection = sectionBetween(
    caddy,
    "# Daily Abo batch (systemd oneshot or cron",
    "# End batch systemd",
  );

  it("defines staged releases without writing through current before activation", () => {
    expect(staged).toContain(`${STAGED}/`);
    expect(staged).toMatch(/\$STAMP|<stamp>|STAMP=/);
    expect(staged).toMatch(/ln -sfn|symlink switch|atomic/i);
    expect(staged).not.toMatch(
      /chreisplus run[\s\S]{0,200}\/var\/www\/chreisplus\/current\/instance/,
    );
    expect(staged).not.toMatch(
      /CHREISPLUS_INSTANCE=\/var\/www\/chreisplus\/current\/instance[\s\S]{0,120}npm run build/,
    );
    expect(rootReadme).toMatch(/releases\/<stamp>|releases\/\$STAMP/);
  });

  it("ships full batch runtime source closure into the staged tree", () => {
    expect(staged).toContain("src/lib/");
    expect(staged).toContain("src/scripts/");
    expect(staged).toContain("package.json");
    expect(staged).toContain("package-lock.json");
    expect(staged).toContain("astro.config.ts");
    expect(staged).toContain("tsconfig.json");
    expect(staged).toContain("state/build-meta.json");
  });

  it("installs all deps before build, prunes after, and retains tsx for batch", () => {
    const ciIdx = staged.indexOf("npm ci");
    const buildIdx = staged.indexOf("npm run build");
    const pruneIdx = staged.indexOf("npm prune --omit=dev");
    expect(ciIdx).toBeGreaterThanOrEqual(0);
    expect(buildIdx).toBeGreaterThan(ciIdx);
    expect(pruneIdx).toBeGreaterThan(buildIdx);
    expect(staged).toMatch(/npm prune[\s\S]*tsx|tsx[\s\S]*npm prune/);
    expect(staged).toMatch(/pagefind/i);
  });

  it("activates current only after staged build, then runs SSR and batch from current", () => {
    const runOrder = dailyRunOrder(caddy);
    expect(runOrder).toMatch(/Staged release procedure|releases\/\$STAMP/);
    expect(runOrder.indexOf("npm run build")).toBeLessThan(
      runOrder.search(/ln -sfn|switch.*current|activate.*current/i),
    );
    expect(runOrder.indexOf("ln -sfn")).toBeLessThan(
      runOrder.indexOf("npm run abo:batch"),
    );
    expect(runOrder).toMatch(/SSR|Node SSR|reload/i);
    expect(caddy).toContain(`root * ${DIST}/client`);
    expect(caddy).toContain(`WorkingDirectory=${WEB}`);
  });

  it("keeps Node SSR root, WorkingDirectory, and ExecStart on the same dist tree", () => {
    expect(caddy).toContain(`root * ${DIST}/client`);
    expect(nodeSsrSection).toContain(`WorkingDirectory=${WEB}`);
    expect(nodeSsrSection).toMatch(
      new RegExp(`ExecStart=/usr/bin/node ${DIST}/server/entry\\.mjs`),
    );
  });

  it("lists every required env var in the Node SSR systemd section", () => {
    for (const name of NODE_SSR_REQUIRED_ENV) {
      expect(nodeSsrSection, `Node SSR section missing ${name}`).toContain(
        `Environment=${name}=`,
      );
    }
    expect(nodeSsrSection).toContain("Environment=PB_URL=");
    expect(nodeSsrSection).not.toContain("PUBLIC_ABO");
  });

  it("lists every required Abo env var in the batch systemd section only", () => {
    for (const name of ABO_REQUIRED_ENV) {
      expect(batchSection, `batch section missing ${name}`).toContain(
        `Environment=${name}=`,
      );
    }
    for (const name of ABO_OPTIONAL_ENV) {
      expect(batchSection, `batch section missing optional ${name}`).toContain(
        name,
      );
    }
    expect(batchSection).toContain(`WorkingDirectory=${WEB}`);
    expect(batchSection).toContain("npm run abo:batch");
    expect(batchSection).not.toContain("PUBLIC_ABO");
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
    expect(nodeSsrSection).toContain("Environment=CHREISPLUS_BASE=");
    expect(batchSection).toContain("Environment=CHREISPLUS_BASE=");
    expect(rootReadme).toMatch(/CHREISPLUS_BASE.*import\.meta\.env\.BASE_URL/s);
  });

  it("derives buildInstant from the activated snapshot, not a stale pinned env", () => {
    expect(staged).toMatch(/build-meta\.json/);
    expect(batchSection).toMatch(/do not|Do not|nicht|omit|avoid|unset/i);
    expect(batchSection).not.toMatch(
      /Environment=CHREISPLUS_BUILD_TIME=\d{4}-\d{2}-\d{2}/,
    );
    expect(webReadme).toMatch(
      /CHREISPLUS_BUILD_TIME first, then[\s\S]*build-meta\.json/,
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
      /atLeastOnceRisk[\s\S]*Persistence|PersistenceError[\s\S]*atLeastOnceRisk|same run|selben Batch/i,
    );
  });

  it("separates UIDPLUS UID deletion from MOVE quarantine wording", () => {
    for (const doc of [rootReadme, webReadme, pocketbaseReadme]) {
      expect(doc).toMatch(/UIDPLUS/i);
      expect(doc).toMatch(/Quarantine|quarantine/i);
      expect(doc).not.toMatch(/UIDPLUS[\s\S]{0,80}quarantine/i);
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
    it(`includes exactly one ${suffix} entry in the a11y inventory`, () => {
      expect(a11yPaths().filter((path) => path.endsWith(suffix)).length).toBe(
        1,
      );
    });
  }
});

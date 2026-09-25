import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { a11yPaths } from "./a11y/inventory";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

const RELEASE = "/var/www/chreisplus/current";
const STAGED = "/var/www/chreisplus/releases";
const WEB = `${RELEASE}/core/web`;
const DIST = `${WEB}/dist`;
const SOURCE = "/srv/chreisplus-source";
const BUILD_META = "$STAGED/instance/state/build-meta.json";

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

/** Executable shell lines inside the staged procedure block (leading "# " stripped). */
function stagedCommands(staged: string): string {
  return staged
    .split("\n")
    .filter((line) => line.startsWith("# ") && !line.startsWith("# ==="))
    .map((line) => line.slice(2))
    .join("\n");
}

function dailyRunOrder(caddy: string): string {
  const match = caddy.match(
    /=== Daily run order ===[\s\S]*?=== End daily run order ===/,
  );
  return match?.[0] ?? "";
}

/** Brace-matched Caddy handle so nested `{host}` headers stay in the block. */
function handleBlock(caddy: string, marker: string): string {
  const start = caddy.indexOf(marker);
  if (start < 0) {
    return "";
  }
  const brace = caddy.indexOf("{", start);
  if (brace < 0) {
    return "";
  }
  let depth = 0;
  for (let i = brace; i < caddy.length; i++) {
    const ch = caddy[i];
    if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return caddy.slice(start, i + 1);
      }
    }
  }
  return "";
}

function expectForwardedFormProxy(block: string): void {
  expect(block).toContain("header_up X-Forwarded-For {remote_host}");
  expect(block).toContain("header_up X-Forwarded-Proto {scheme}");
  expect(block).toContain("header_up X-Forwarded-Host {host}");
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

const BATCH_PLATFORM_ENV = [
  "NODE_ENV",
  "CHREISPLUS_INSTANCE",
  "CHREISPLUS_SCHEMAS",
] as const;

const NODE_SSR_REQUIRED_ENV = [
  ...BATCH_PLATFORM_ENV,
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
  const packageJson = readRepo("core/web/package.json");
  const rootReadme = readRepo("README.md");
  const webReadme = readRepo("core/web/README.md");
  const pocketbaseReadme = readRepo("core/pocketbase/README.md");
  const opsDocs = `${caddy}\n${rootReadme}\n${webReadme}`;
  const staged = stagedReleaseProcedure(opsDocs);
  const commands = stagedCommands(staged);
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

  it("uses a fail-fast executable Bash script for staging", () => {
    expect(commands.trimStart()).toMatch(/^#!\/usr\/bin\/env bash/);
    expect(commands).toMatch(/set -euo pipefail/);
    expect(commands).toMatch(/IFS=\$'\\n\\t'/);
    expect(staged).toMatch(/save.*\.sh|run with Bash/i);
  });

  it("documents a staged Bash script that passes bash -n", () => {
    const dir = mkdtempSync(join(tmpdir(), "abo-deploy-bash-"));
    const scriptPath = join(dir, "stage-release.sh");
    writeFileSync(scriptPath, commands, "utf8");
    execFileSync("bash", ["-n", scriptPath]);
  });

  it("defines staged releases without writing through current before activation", () => {
    expect(staged).toContain(`${STAGED}/`);
    expect(commands).toMatch(/\$STAMP|<stamp>|STAMP=/);
    expect(commands).toMatch(/ln -sfn "\$STAGED"/);
    expect(commands).not.toMatch(
      /chreisplus run[\s\S]{0,200}\/var\/www\/chreisplus\/current\/instance/,
    );
    expect(commands).not.toMatch(
      /CHREISPLUS_INSTANCE=\/var\/www\/chreisplus\/current\/instance[\s\S]{0,120}npm run build/,
    );
    expect(rootReadme).toMatch(/releases\/<stamp>|releases\/\$STAMP/);
  });

  it("rsyncs the full core checkout into the staged release", () => {
    expect(staged).toContain(SOURCE);
    expect(commands).toMatch(
      /rsync -a ["']?\$SOURCE\/core\/["']? ["']?\$STAGED\/core\//,
    );
    expect(commands).not.toMatch(/rsync -a repo\/core\/web\/package\.json/);
    expect(commands).not.toMatch(/rsync -a repo\/core\/web\/src\/lib\//);
    expect(caddy).toContain("core/web/src/scripts/validate-build-meta.mjs");
    expect(caddy).toContain("core/pyproject.toml");
  });

  it("seeds staged instance from the active release or complete first-deploy seed", () => {
    expect(commands).toMatch(
      /rsync -a[\s\S]*\$CURRENT\/instance\/[\s\S]*\$STAGED\/instance\//,
    );
    expect(commands).toMatch(/if \[ -L "\$CURRENT" \]/);
    expect(staged).toMatch(/instance-seed|First deploy/i);
    expect(staged).toMatch(/first_seen|first-seen/i);
    expect(staged).toMatch(/data\//);
    expect(rootReadme).toMatch(
      /complete prior instance snapshot|vollständig.*Instanz/i,
    );
    expect(commands).not.toMatch(
      /uv run[\s\S]*--instance "\$CURRENT\/instance"/,
    );
  });

  it("removes stale build-meta after seeding and captures build start before build", () => {
    const seedIdx = commands.search(/rsync -a[\s\S]*\$STAGED\/instance\//);
    const rmIdx = commands.indexOf(`rm -f "${BUILD_META}"`);
    const buildStartIdx = commands.indexOf('BUILD_STARTED_AT="$(date -u');
    const buildIdx = commands.indexOf("npm run build");
    expect(seedIdx).toBeGreaterThanOrEqual(0);
    expect(rmIdx).toBeGreaterThan(seedIdx);
    expect(buildStartIdx).toBeGreaterThan(rmIdx);
    expect(buildIdx).toBeGreaterThan(buildStartIdx);
  });

  it("runs pipeline and web build against staged core and instance paths", () => {
    expect(commands).toMatch(
      /uv run --project ["']?\$STAGED\/core["']?[\s\S]*--instance "\$STAGED\/instance"/,
    );
    expect(commands).toMatch(/cd "\$STAGED\/core\/web"/);
    expect(commands).toMatch(/CHREISPLUS_INSTANCE="\$STAGED\/instance"/);
    expect(commands).toMatch(
      /CHREISPLUS_SCHEMAS="\$STAGED\/core\/web\/dist\/schemas"/,
    );
  });

  it("validates fresh build-meta JSON at the CLI path before activation", () => {
    const buildIdx = commands.indexOf("npm run build");
    const validateIdx = commands.indexOf(
      "node src/scripts/validate-build-meta.mjs",
    );
    const switchIdx = commands.indexOf('ln -sfn "$STAGED"');
    expect(validateIdx).toBeGreaterThan(buildIdx);
    expect(switchIdx).toBeGreaterThan(validateIdx);
    expect(commands).toContain(`BUILD_META_PATH="${BUILD_META}"`);
    expect(commands).toContain('BUILD_STARTED_AT="$BUILD_STARTED_AT"');
    expect(commands).not.toContain(
      'test -f "$STAGED/instance/state/build-meta.json"',
    );
    expect(readRepo("core/web/src/scripts/validate-build-meta.mjs")).toMatch(
      /validate-build-meta-core/,
    );
    expect(
      readRepo("core/web/src/scripts/validate-build-meta-core.mjs"),
    ).toMatch(/FUTURE_BUILD_INSTANT/);
  });

  it("installs all deps before build, prunes after, and verifies tsx without post-prune install", () => {
    const ciIdx = commands.indexOf("npm ci");
    const buildIdx = commands.indexOf("npm run build");
    const pruneIdx = commands.indexOf("npm prune --omit=dev");
    const tsxIdx = commands.indexOf("test -x node_modules/.bin/tsx");
    expect(ciIdx).toBeGreaterThanOrEqual(0);
    expect(buildIdx).toBeGreaterThan(ciIdx);
    expect(pruneIdx).toBeGreaterThan(buildIdx);
    expect(tsxIdx).toBeGreaterThan(pruneIdx);
    expect(commands).not.toMatch(/npm install[\s\S]*tsx/);
    expect(packageJson).toMatch(/"dependencies"[\s\S]*"tsx"/);
    expect(commands).toMatch(/pagefind/i);
  });

  it("activates current only after staged build, then runs SSR and batch from current", () => {
    const runOrder = dailyRunOrder(caddy);
    expect(runOrder).toMatch(/Staged release procedure|releases\/\$STAMP/);
    expect(runOrder).toMatch(/validate-build-meta|build-meta/i);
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

  it("lists platform and Abo env vars in the batch systemd section", () => {
    for (const name of BATCH_PLATFORM_ENV) {
      expect(batchSection, `batch section missing ${name}`).toContain(
        `Environment=${name}=`,
      );
    }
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
    const aboBlock = handleBlock(caddy, "@abo_routes path /de/abo/*");
    expect(aboBlock).toContain("@abo_routes path /de/abo/*");
    expect(aboBlock).toContain("header_up X-Forwarded-For {remote_host}");
    expect(aboBlock).not.toContain("@filter_mounts");

    const aboIdx = blockIndex(caddy, "handle @abo_routes");
    const filterIdx = blockIndex(caddy, "handle @filter_mounts");
    const staticIdx = blockIndex(caddy, "\thandle {\n\t\ttry_files");
    expect(aboIdx).toBeLessThan(filterIdx);
    expect(filterIdx).toBeLessThan(staticIdx);
  });

  it("proxies exact start-page paths through Node SSR before static try_files", () => {
    const matcherLine = caddy.split("\n").find((line) => {
      if (!/\bpath\b/.test(line)) {
        return false;
      }
      const paths = line
        .replace(/^.*\bpath\s+/, "")
        .trim()
        .split(/\s+/);
      return (
        paths.includes("/") && paths.includes("/de") && paths.includes("/de/")
      );
    });
    expect(
      matcherLine,
      "SSR matcher missing exact paths /, /de, /de/",
    ).toBeTruthy();
    if (!matcherLine) {
      return;
    }

    const matcherName = matcherLine.trim().match(/^@\S+/)?.[0];
    expect(matcherName, "SSR matcher name").toBeTruthy();
    const handleIdx = blockIndex(caddy, `handle ${matcherName}`);
    const staticIdx = blockIndex(caddy, "\thandle {\n\t\ttry_files");
    expect(handleIdx).toBeLessThan(staticIdx);
  });

  it("forwards the public HTTPS origin so Astro accepts same-site form POSTs", () => {
    const astroConfig = readRepo("core/web/astro.config.ts");
    expect(astroConfig).toContain("allowedDomainsFromSite");
    expect(astroConfig).toMatch(
      /security:\s*\{[\s\S]*allowedDomains:\s*allowedDomainsFromSite\(site\)/,
    );
    expect(astroConfig).not.toMatch(/checkOrigin:\s*false/);

    const meldungBlock = handleBlock(
      caddy,
      "@meldung_relay path /de/meldung/senden",
    );
    const aboBlock = handleBlock(caddy, "@abo_routes path /de/abo/*");
    expectForwardedFormProxy(meldungBlock);
    expectForwardedFormProxy(aboBlock);
    expect(meldungBlock).not.toContain("@filter_mounts");
    expect(aboBlock).not.toContain("@filter_mounts");

    expect(rootReadme).toMatch(/X-Forwarded-Proto/);
    expect(rootReadme).toMatch(/allowedDomains/);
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

  it("does not claim CI publishes the site", () => {
    expect(rootReadme).not.toMatch(/CI legt das Build-Artefakt/);
    expect(rootReadme).toMatch(/CI testet nur/);
    expect(rootReadme).toMatch(/kein Artefakt/i);
  });

  it("does not claim HSTS is automatic and puts the header in Caddy", () => {
    expect(rootReadme).not.toMatch(
      /HTTPS \/ HSTS\s*\|\s*Caddy, automatisch via ACME/,
    );
    expect(caddy).toMatch(/Strict-Transport-Security/);
    expect(caddy).toMatch(/Content-Security-Policy/);
    expect(caddy).toMatch(/form-action 'self'/);
    expect(caddy).toMatch(
      /script-src 'self' 'wasm-unsafe-eval' https:\/\/umami\.urban-equipe\.ch/,
    );
    expect(caddy).toMatch(
      /connect-src 'self' https:\/\/umami\.urban-equipe\.ch/,
    );
    expect(readRepo("core/web/src/components/Umami.astro")).toContain(
      'src="https://umami.urban-equipe.ch/script.js"',
    );
    expect(readRepo("core/web/src/components/Umami.astro")).toContain(
      'data-website-id="cbcf0953-be60-4f6c-a99f-c5bcdda98f44"',
    );
    expect(readRepo("core/web/src/components/DetailHead.astro")).toContain(
      "<Umami />",
    );
  });

  it("uses a hostname site address so ACME can issue a certificate", () => {
    expect(caddy).toMatch(/^example\.org \{/m);
    expect(caddy).not.toMatch(/^:443 \{/m);
  });

  it("documents an internal probe: adapters, timing, HTTP auth later", () => {
    expect(rootReadme).toMatch(
      /internes Probe-Deployment|Internes Probe-Deployment/,
    );
    expect(rootReadme).toMatch(/instance-zuerich/);
    expect(rootReadme).toMatch(/run-report\.json/);
    expect(rootReadme).toMatch(/"duration"/);
    expect(rootReadme).toMatch(/HTTP Auth|basic_auth/i);
    expect(caddy).toMatch(/basic_auth/);
  });

  it("documents pipeline source-health logging env in the root README", () => {
    expect(rootReadme).toMatch(/PIPELINE_ALERT_EMAIL/);
    expect(rootReadme).toMatch(/quellen_laeufe/);
  });

  it("ships a copyable stage-release.sh matching the documented procedure", () => {
    const script = readRepo("docs/deploy/stage-release.sh");
    expect(script).toMatch(/^#!\/usr\/bin\/env bash/);
    expect(script).toContain('uv run --project "$STAGED/core"');
    expect(script).toContain("instance-zuerich");
    expect(script).toContain("basemap.pmtiles");
    expect(script).toContain('ln -sfn "$STAGED" "$CURRENT"');
    const extracted = `${commands.trimEnd()}\n`;
    expect(script).toBe(extracted);
  });

  it("binds Node SSR to localhost in the systemd example", () => {
    expect(nodeSsrSection).toContain("Environment=HOST=127.0.0.1");
    expect(nodeSsrSection).toContain("Environment=PORT=4321");
  });

  for (const suffix of ABO_A11Y_INVENTORY) {
    it(`includes exactly one ${suffix} entry in the a11y inventory`, () => {
      expect(a11yPaths().filter((path) => path.endsWith(suffix)).length).toBe(
        1,
      );
    });
  }
});

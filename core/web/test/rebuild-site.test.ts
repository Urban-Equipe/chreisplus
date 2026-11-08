import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const script = readFileSync(
  join(repoRoot, "docs/deploy/rebuild-site.sh"),
  "utf8",
);
const stage = readFileSync(
  join(repoRoot, "docs/deploy/stage-release.sh"),
  "utf8",
);
const pocketbaseReadme = readFileSync(
  join(repoRoot, "core/pocketbase/README.md"),
  "utf8",
);
const arch = readFileSync(join(repoRoot, "docs/ARCHITEKTUR.md"), "utf8");
const rootReadme = readFileSync(join(repoRoot, "README.md"), "utf8");
const pocketbaseCompose = readFileSync(
  join(repoRoot, "core/pocketbase/docker-compose.yml"),
  "utf8",
);

const HINWEIS =
  "Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.";
describe("rebuild-site.sh", () => {
  it("rebuilds without crawling", () => {
    expect(script).toContain("quellen-aktiv");
    expect(script).toContain("PB_API_TOKEN");
    expect(script).toContain("flock");
    expect(script).toContain("ln -sfn");
    expect(script).not.toMatch(/chreisplus run/);
    expect(script).not.toContain("--force");
    expect(script).toContain("rebuild-site.again");
  });

  it("hands a queued rebuild from the lock holder to a blocking waiter", () => {
    expect(script).toMatch(
      /if ! flock -n 9; then\s+echo 1 > "\$FLAG"\s+flock 9\s+if \[\[ ! -f "\$FLAG" \]\]; then\s+exit 0\s+fi\s+fi/,
    );
    expect(script).toMatch(
      /while true; do\s+rm -f "\$FLAG"\s+rebuild_once\s+if \[\[ -f "\$FLAG" \]\]; then\s+continue\s+fi\s+break\s+done/,
    );
  });

  it("runs npm ci after quellen-aktiv and does not sync a season", () => {
    const quellenAt = script.indexOf("quellen-aktiv");
    const npmCiAt = script.indexOf("npm ci");
    expect(quellenAt).toBeGreaterThan(0);
    expect(npmCiAt).toBeGreaterThan(quellenAt);
    expect(script).not.toContain("chreisplus saison");
    expect(script).not.toMatch(/chreisplus run/);
  });

  it("syncs PocketBase from the host loopback, not Compose DNS", () => {
    expect(script).toMatch(
      /PB_API_TOKEN:\?rebuild-site\.sh requires PB_API_TOKEN/,
    );
    expect(script).toContain('PB_URL="${PB_HOST_URL:-http://127.0.0.1:8090}"');
    expect(script).not.toContain("chreisplus-pocketbase");
  });
});

describe("stage-release.sh", () => {
  it("requires a token so harvest cannot fail-open on YAML aktiv", () => {
    expect(stage).toMatch(
      /PB_API_TOKEN:\?stage-release\.sh requires PB_API_TOKEN/,
    );
    expect(stage).toContain("chreisplus run");
    expect(stage).toContain("--force");
  });

  it("points the host crawler at loopback PocketBase", () => {
    expect(stage).toContain('PB_URL="${PB_HOST_URL:-http://127.0.0.1:8090}"');
    expect(stage).not.toContain("chreisplus-pocketbase");
  });

  it("drops releases older than the one current replaced", () => {
    expect(stage.indexOf("flock 9")).toBeLessThan(
      stage.indexOf('STAMP="$(date -u'),
    );
    for (const text of [script, stage]) {
      expect(text.indexOf("SCRIPT_DIR=")).toBeLessThan(
        text.indexOf('cd "$STAGED/core/web"'),
      );
      expect(text).toContain('bash "$SCRIPT_DIR/prune-releases.sh"');
      expect(text.indexOf('ln -sfn "$STAGED" "$CURRENT"')).toBeLessThan(
        text.indexOf("prune-releases.sh"),
      );
      expect(text.indexOf("systemctl reload-or-restart")).toBeLessThan(
        text.indexOf("prune-releases.sh"),
      );
    }
    execFileSync("bash", [
      join(repoRoot, "docs/deploy/prune-releases.sh"),
      "--check",
    ]);
  });
});

describe("operator docs", () => {
  it("documents the quellen toggle, hinweis, and rebuild path", () => {
    expect(pocketbaseReadme).toContain("quellen");
    expect(pocketbaseReadme).toContain(HINWEIS);
    expect(pocketbaseReadme).toContain("QUELLEN_REBUILD_URL");
    expect(pocketbaseReadme).toContain("rebuild-site.sh");
    expect(pocketbaseReadme).toContain("PB_HOST_URL");
    expect(pocketbaseReadme).toContain("127.0.0.1:8090");
    expect(arch).toMatch(/quellen/);
    expect(rootReadme).toContain("rebuild-site.sh");
    expect(rootReadme).toContain("quellen-aktiv");
    expect(pocketbaseReadme).not.toContain("chreisplus saison");
    expect(arch).not.toContain("state/saison.json");
    expect(rootReadme).not.toContain("chreisplus saison");
  });

  it("passes the rebuild URL into PocketBase and records a missing URL on the season row", () => {
    expect(pocketbaseCompose).toContain(
      "QUELLEN_REBUILD_URL: ${QUELLEN_REBUILD_URL:-}",
    );
    expect(pocketbaseCompose).toContain(
      "QUELLEN_REBUILD_TOKEN: ${QUELLEN_REBUILD_TOKEN:-}",
    );
    expect(pocketbaseReadme).toContain("rebuild_status");
    expect(pocketbaseReadme).toContain("rebuild_hinweis");
    expect(pocketbaseReadme).toContain("fehlgeschlagen");
    expect(pocketbaseReadme).toContain(
      "Neuaufbau nicht gestartet: QUELLEN_REBUILD_URL ist nicht gesetzt.",
    );
    expect(rootReadme).toContain(
      "the toggle stays saved and `rebuild_status` is `fehlgeschlagen`",
    );
  });
});

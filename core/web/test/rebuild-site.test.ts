import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const script = readFileSync(
  join(repoRoot, "docs/deploy/rebuild-site.sh"),
  "utf8",
);
const pocketbaseReadme = readFileSync(
  join(repoRoot, "core/pocketbase/README.md"),
  "utf8",
);
const arch = readFileSync(join(repoRoot, "docs/ARCHITEKTUR.md"), "utf8");
const rootReadme = readFileSync(join(repoRoot, "README.md"), "utf8");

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
});

describe("operator docs", () => {
  it("documents the quellen toggle, hinweis, and rebuild path", () => {
    expect(pocketbaseReadme).toContain("quellen");
    expect(pocketbaseReadme).toContain(HINWEIS);
    expect(pocketbaseReadme).toContain("QUELLEN_REBUILD_URL");
    expect(pocketbaseReadme).toContain("rebuild-site.sh");
    expect(arch).toMatch(/quellen/);
    expect(rootReadme).toContain("rebuild-site.sh");
    expect(rootReadme).toContain("quellen-aktiv");
  });
});

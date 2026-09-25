import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

function readRepo(relativePath: string): string {
  return readFileSync(join(repoRoot, relativePath), "utf8");
}

const RELAY_BLOCK = `	handle @hervorheben_relay {
		reverse_proxy localhost:4321 {
			header_up X-Forwarded-For {remote_host}
			header_up X-Forwarded-Proto {scheme}
			header_up X-Forwarded-Host {host}
		}
	}`;

describe("highlight tip deploy", () => {
  const caddy = readRepo("docs/deploy/caddy-node.example.caddyfile");

  it("proxies the relay before static files and overwrites the client IP", () => {
    expect(caddy).toContain(
      "@hervorheben_relay path /de/hervorheben/senden /de/hervorheben/senden/",
    );
    expect(caddy).toContain(
      "@hervorheben_relay path /portal/de/hervorheben/senden /portal/de/hervorheben/senden/",
    );
    expect(caddy).toContain(RELAY_BLOCK);
    const relayAt = caddy.indexOf("handle @hervorheben_relay");
    const staticAt = caddy.indexOf("try_files {path} {path}/index.html");
    expect(relayAt).toBeGreaterThan(-1);
    expect(relayAt).toBeLessThan(staticAt);
  });

  it("does not rebuild the site for a public tip", () => {
    for (const relativePath of [
      "core/web/src/lib/hervorhebung/handle-submit.ts",
      "core/pocketbase/pb_migrations/1790200000_hervorhebungen.js",
    ]) {
      const source = readRepo(relativePath);
      expect(source).not.toContain("QUELLEN_REBUILD");
      expect(source).not.toContain("$http.send");
    }
  });

  it("documents that a public tip does not rebuild the site", () => {
    const readme = readRepo("README.md");
    expect(readme).toContain("POST /de/hervorheben/senden/");
    expect(readme).toContain(
      "Ein öffentlicher Tipp löst keinen Neuaufbau aus.",
    );
    expect(readme).toContain(
      "Eine Statusänderung auf `fixiert` oder `gesperrt`, oder zurück, startet den Neuaufbau mit [`docs/deploy/rebuild-site.sh`](docs/deploy/rebuild-site.sh).",
    );
    expect(readme).toContain(
      "Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.",
    );
    expect(readme).toContain(
      "Ohne `QUELLEN_REBUILD_URL` bleibt der Status gespeichert, und es startet kein Neuaufbau.",
    );
    expect(readme).toContain(
      "`chreisplus quellen-aktiv` schreibt dabei auch `state/hervorhebungen.json`.",
    );
    const pocketbase = readRepo("core/pocketbase/README.md");
    expect(pocketbase).toContain("## Highlights (`hervorhebungen`)");
    expect(pocketbase).toContain("QUELLEN_REBUILD_URL");
    expect(pocketbase).toContain("state/hervorhebungen.json");
    expect(pocketbase).toContain("docs/deploy/rebuild-site.sh");
    expect(pocketbase).toContain("the previous site stays visible.");
    expect(pocketbase).toContain(
      "the status still saves and nothing is posted.",
    );
  });
});

import { readdirSync, readFileSync } from "node:fs";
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

  it("does not ship a rebuild hook for a public tip", () => {
    const hooks = readdirSync(join(repoRoot, "core/pocketbase/pb_hooks"));
    expect(hooks.some((name) => name.includes("hervorhebung"))).toBe(false);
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
  });
});

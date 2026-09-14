import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

const webRoot = fileURLToPath(new URL("..", import.meta.url));
const clientDist = join(webRoot, "dist", "client");
const schemasDist = join(webRoot, "dist", "schemas");
const mini = fileURLToPath(
  new URL("./fixtures/mini-instance", import.meta.url),
);

/** Hit filter (meet), zero-hit filter (food), invalid grammar (unknown zeit). */
const HIT_PATH = "/de/liste/treffpunkt/kategorie/meet/";
const EMPTY_PATH = "/de/liste/treffpunkt/kategorie/food/";
const INVALID_PATH = "/de/liste/zeit/morgen/";

function normalizeHtml(html: string): string {
  return html.replace(/\s+/g, " ").trim();
}

function build(instance: string): void {
  execFileSync("npx", ["astro", "build"], {
    cwd: webRoot,
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
      CHREISPLUS_INSTANCE: instance,
      CHREISPLUS_BUILDING: "1",
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
    },
    encoding: "utf8",
  });
}

describe("SSR parity (prerender vs on-demand)", { timeout: 120_000 }, () => {
  let origin = "";
  let closeServer: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    rmSync(join(webRoot, "dist"), { recursive: true, force: true });
    build(mini);
    expect(existsSync(schemasDist)).toBe(true);
    const server = await startSsrServer({
      CHREISPLUS_INSTANCE: mini,
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
    });
    origin = server.origin;
    closeServer = server.close;
  }, 120_000);

  afterAll(async () => {
    await closeServer?.();
  });

  it("serves prerendered hit filter HTML identical to SSR", async () => {
    const diskPath = join(
      clientDist,
      "de/liste/treffpunkt/kategorie/meet/index.html",
    );
    expect(existsSync(diskPath)).toBe(true);
    const diskHtml = readFileSync(diskPath, "utf8");

    const response = await fetchSsr(origin, HIT_PATH);
    expect(response.status).toBe(200);
    const ssrHtml = await response.text();

    expect(normalizeHtml(ssrHtml)).toBe(normalizeHtml(diskHtml));
    expect(ssrHtml).not.toContain('content="noindex"');
    expect(ssrHtml).toContain('class="abo-panel"');
  });

  it("returns 200 with Keine Einträge and noindex for zero-hit valid filter", async () => {
    const diskPath = join(
      clientDist,
      "de/liste/treffpunkt/kategorie/food/index.html",
    );
    expect(existsSync(diskPath)).toBe(false);

    const response = await fetchSsr(origin, EMPTY_PATH);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("Keine Einträge.");
    expect(html).toContain('content="noindex"');
    expect(html).toContain('class="abo-panel"');
    expect(html).toContain('class="site-fuss"');
    expect(html).toContain("Benachrichtige mich, wenn etwas dazukommt");
  });

  it("returns 404 for invalid filter grammar", async () => {
    const response = await fetchSsr(origin, INVALID_PATH);
    expect(response.status).toBe(404);
    const body = await response.text();
    // Handler uses Response(null, 404); @astrojs/node serves 404.astro — not Caddy static 404.html.
    expect(body).toContain("Seite nicht gefunden");
  });

  it("returns 404 for karte seite tokens", async () => {
    const response = await fetchSsr(origin, "/de/karte/treffpunkt/2/");
    expect(response.status).toBe(404);
  });

  it("returns 404 for liste pages beyond totalPages", async () => {
    const response = await fetchSsr(origin, "/de/liste/treffpunkt/9999/");
    expect(response.status).toBe(404);
  });

  it("returns 404 for liste page 2 on zero-hit filters", async () => {
    const response = await fetchSsr(
      origin,
      "/de/liste/treffpunkt/kategorie/food/2/",
    );
    expect(response.status).toBe(404);
  });

  it("does not prerender zeit list pages", () => {
    expect(
      existsSync(join(clientDist, "de/liste/aktivitaet/zeit/heute/index.html")),
    ).toBe(false);
  });
});

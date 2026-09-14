import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const webRoot = fileURLToPath(new URL("..", import.meta.url));
const clientDist = join(webRoot, "dist", "client");
const serverEntry = join(webRoot, "dist", "server", "entry.mjs");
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

type Handler = (
  req: import("node:http").IncomingMessage,
  res: import("node:http").ServerResponse,
) => void;

async function startHandlerServer(
  handler: Handler,
): Promise<{ origin: string; close: () => Promise<void> }> {
  const server: Server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    server.close();
    throw new Error("Failed to bind ephemeral SSR parity server");
  }
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function fetchSsr(origin: string, pathname: string): Promise<Response> {
  return fetch(`${origin}${pathname}`);
}

describe("SSR parity (prerender vs on-demand)", { timeout: 120_000 }, () => {
  let origin = "";
  let closeServer: (() => Promise<void>) | null = null;
  const savedInstance = process.env.CHREISPLUS_INSTANCE;
  const savedBuildTime = process.env.CHREISPLUS_BUILD_TIME;
  const savedAutostart = process.env.ASTRO_NODE_AUTOSTART;

  beforeAll(async () => {
    rmSync(join(webRoot, "dist"), { recursive: true, force: true });
    build(mini);
    expect(existsSync(schemasDist)).toBe(true);
    process.env.CHREISPLUS_INSTANCE = mini;
    process.env.CHREISPLUS_BUILD_TIME = "2026-09-01T10:30:00+02:00";
    process.env.ASTRO_NODE_AUTOSTART = "disabled";
    const { handler } = (await import(pathToFileURL(serverEntry).href)) as {
      handler: Handler;
    };
    const server = await startHandlerServer(handler);
    origin = server.origin;
    closeServer = server.close;
  }, 120_000);

  afterAll(async () => {
    await closeServer?.();
    if (savedInstance === undefined) {
      delete process.env.CHREISPLUS_INSTANCE;
    } else {
      process.env.CHREISPLUS_INSTANCE = savedInstance;
    }
    if (savedBuildTime === undefined) {
      delete process.env.CHREISPLUS_BUILD_TIME;
    } else {
      process.env.CHREISPLUS_BUILD_TIME = savedBuildTime;
    }
    if (savedAutostart === undefined) {
      delete process.env.ASTRO_NODE_AUTOSTART;
    } else {
      process.env.ASTRO_NODE_AUTOSTART = savedAutostart;
    }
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
});

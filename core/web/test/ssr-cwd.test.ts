import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chdir, cwd } from "node:process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const webRoot = fileURLToPath(new URL("..", import.meta.url));
const serverEntry = join(webRoot, "dist", "server", "entry.mjs");
const schemasDist = join(webRoot, "dist", "schemas");
const mini = fileURLToPath(
  new URL("./fixtures/mini-instance", import.meta.url),
);
const EMPTY_PATH = "/de/liste/treffpunkt/kategorie/food/";

function build(instance: string): void {
  execFileSync("npx", ["astro", "build"], {
    cwd: webRoot,
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
      CHREISPLUS_INSTANCE: instance,
      CHREISPLUS_BUILDING: "1",
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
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
    throw new Error("Failed to bind ephemeral SSR cwd server");
  }
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

describe("SSR handler foreign cwd", {
  timeout: 120_000,
  hookTimeout: 120_000,
}, () => {
  let origin = "";
  let closeServer: (() => Promise<void>) | null = null;
  const savedCwd = cwd();
  const foreignCwd = mkdtempSync(join(tmpdir(), "chreisplus-ssr-cwd-"));
  const saved = {
    instance: process.env.CHREISPLUS_INSTANCE,
    buildTime: process.env.CHREISPLUS_BUILD_TIME,
    schemas: process.env.CHREISPLUS_SCHEMAS,
    autostart: process.env.ASTRO_NODE_AUTOSTART,
  };

  beforeAll(async () => {
    build(mini);
    expect(existsSync(schemasDist)).toBe(true);
    chdir(foreignCwd);
    process.env.CHREISPLUS_INSTANCE = mini;
    process.env.CHREISPLUS_BUILD_TIME = "2026-09-01T10:30:00+02:00";
    process.env.CHREISPLUS_SCHEMAS = schemasDist;
    process.env.ASTRO_NODE_AUTOSTART = "disabled";
    const { handler } = (await import(pathToFileURL(serverEntry).href)) as {
      handler: Handler;
    };
    const server = await startHandlerServer(handler);
    origin = server.origin;
    closeServer = server.close;
  });

  afterAll(async () => {
    await closeServer?.();
    chdir(savedCwd);
    if (saved.instance === undefined) {
      delete process.env.CHREISPLUS_INSTANCE;
    } else {
      process.env.CHREISPLUS_INSTANCE = saved.instance;
    }
    if (saved.buildTime === undefined) {
      delete process.env.CHREISPLUS_BUILD_TIME;
    } else {
      process.env.CHREISPLUS_BUILD_TIME = saved.buildTime;
    }
    if (saved.schemas === undefined) {
      delete process.env.CHREISPLUS_SCHEMAS;
    } else {
      process.env.CHREISPLUS_SCHEMAS = saved.schemas;
    }
    if (saved.autostart === undefined) {
      delete process.env.ASTRO_NODE_AUTOSTART;
    } else {
      process.env.ASTRO_NODE_AUTOSTART = saved.autostart;
    }
  });

  it("serves zero-hit filters when cwd is not core/web", async () => {
    const response = await fetch(`${origin}${EMPTY_PATH}`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("Keine Einträge.");
  });
});

import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { webRoot } from "./build-harness";

type Handler = (
  req: import("node:http").IncomingMessage,
  res: import("node:http").ServerResponse,
) => void;

export async function startSsrServer(env: NodeJS.ProcessEnv): Promise<{
  origin: string;
  close: () => Promise<void>;
}> {
  const saved: Record<string, string | undefined> = {};
  for (const key of [
    "CHREISPLUS_INSTANCE",
    "CHREISPLUS_BUILD_TIME",
    "CHREISPLUS_NOW",
    "ASTRO_NODE_AUTOSTART",
  ]) {
    saved[key] = process.env[key];
  }
  process.env.ASTRO_NODE_AUTOSTART = "disabled";
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) {
      process.env[key] = value;
    }
  }
  const { handler } = (await import(
    pathToFileURL(join(webRoot, "dist", "server", "entry.mjs")).href
  )) as { handler: Handler };
  const server: Server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    server.close();
    throw new Error("Failed to bind SSR test server");
  }
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      for (const [key, value] of Object.entries(saved)) {
        if (value === undefined) {
          delete process.env[key];
        } else {
          process.env[key] = value;
        }
      }
    },
  };
}

export async function fetchSsr(
  origin: string,
  pathname: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(`${origin}${pathname}`, init);
}

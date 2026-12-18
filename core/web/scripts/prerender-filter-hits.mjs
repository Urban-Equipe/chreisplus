import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const webRoot = fileURLToPath(new URL("..", import.meta.url));

async function withEphemeralServer(handler, run) {
  const server = createServer(handler);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    server.close();
    throw new Error("Failed to bind ephemeral filter-prerender server");
  }
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

async function main() {
  const manifestPath = join(webRoot, "dist", "filter-prerender-paths.json");
  const { base, paths } = JSON.parse(readFileSync(manifestPath, "utf8"));
  const clientRoot = join(webRoot, "dist", "client");
  const serverDir = join(webRoot, "dist", "server");

  process.env.ASTRO_NODE_AUTOSTART = "disabled";
  const { handler } = await import(
    pathToFileURL(join(serverDir, "entry.mjs")).href
  );

  const written = new Set();
  await withEphemeralServer(handler, async (origin) => {
    for (const { mount, pfad } of paths) {
      const pathname = `${base}de/${mount}/${pfad}/`.replace(/\/{2,}/g, "/");
      const response = await fetch(`${origin}${pathname}`);
      if (!response.ok) {
        throw new Error(
          `Failed to prerender ${pathname}: HTTP ${response.status}`,
        );
      }
      const html = await response.text();
      const outPath = join(clientRoot, "de", mount, pfad, "index.html");
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, html, "utf8");
      // Big maps load their points from a content-hashed URL that only this
      // server process holds; write each one beside the static HTML.
      for (const [, src] of html.matchAll(/\bdata-features-src="([^"]+)"/g)) {
        const relative = src.startsWith(base) ? src.slice(base.length) : src;
        const dataPath = join(clientRoot, ...relative.split("/"));
        if (written.has(dataPath)) continue;
        const dataResponse = await fetch(`${origin}${src}`);
        if (!dataResponse.ok) {
          throw new Error(
            `Failed to prerender ${src} for ${pathname}: HTTP ${dataResponse.status}`,
          );
        }
        mkdirSync(dirname(dataPath), { recursive: true });
        writeFileSync(dataPath, await dataResponse.text(), "utf8");
        written.add(dataPath);
      }
    }
  });

  console.log(`Prerendered ${paths.length} hit filter pages to ${clientRoot}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

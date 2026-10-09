/**
 * Paint static hero sheets from the local basemap.
 * Run from core/web:
 *   CHREISPLUS_INSTANCE=../../instance-zuerich npm run karte:hero
 *
 * Writes theme/assets/hero-maps/stadt.webp and kreis-N.webp into the instance.
 * The public site never loads tiles for the hero; it only shows these files.
 */
import { createReadStream, mkdirSync, statSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

import {
  kreisNumbers,
  loadQuartierBounds,
  loadQuartiere,
  type MapBounds,
} from "../src/lib/export/load-config";
import { resolveInstanceDir } from "../src/lib/paths";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const WIDTH = 1680;
const HEIGHT = 945;

const roots: Record<string, string> = {
  "/node_modules/maplibre-gl/dist/": join(
    webRoot,
    "node_modules/maplibre-gl/dist",
  ),
  "/node_modules/fflate/esm/": join(webRoot, "node_modules/fflate/esm"),
  "/node_modules/pmtiles/dist/": join(webRoot, "node_modules/pmtiles/dist"),
  "/karte/": join(webRoot, "public/karte"),
};

const types: Record<string, string> = {
  ".mjs": "text/javascript",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".pbf": "application/x-protobuf",
  ".pmtiles": "application/octet-stream",
};

function expand(bounds: MapBounds, fraction: number): MapBounds {
  const [[west, south], [east, north]] = bounds;
  const lon = (east - west) * fraction;
  const lat = (north - south) * fraction;
  return [
    [west - lon, south - lat],
    [east + lon, north + lat],
  ];
}

function underRoot(root: string, urlPath: string): string | null {
  const rel = decodeURIComponent(urlPath).replace(/^\/+/, "");
  const rootWithSep = root.endsWith(sep) ? root : root + sep;
  const full = normalize(join(root, rel));
  if (full !== root && !full.startsWith(rootWithSep)) return null;
  return full;
}

function sendFile(
  res: ServerResponse,
  filePath: string,
  rangeHeader: string | undefined,
): void {
  const stat = statSync(filePath);
  const type = types[extname(filePath)] ?? "application/octet-stream";
  const common = {
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
    "Content-Type": type,
  };
  const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader ?? "");
  if (!match) {
    res.writeHead(200, { ...common, "Content-Length": stat.size });
    createReadStream(filePath).pipe(res);
    return;
  }
  const start = Number(match[1]);
  const end = match[2]
    ? Math.min(Number(match[2]), stat.size - 1)
    : stat.size - 1;
  if (start > end || start >= stat.size) {
    res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
    res.end();
    return;
  }
  res.writeHead(206, {
    ...common,
    "Content-Length": end - start + 1,
    "Content-Range": `bytes ${start}-${end}/${stat.size}`,
  });
  createReadStream(filePath, { start, end }).pipe(res);
}

const pageHtml = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <script type="importmap">
    { "imports": { "fflate": "/node_modules/fflate/esm/browser.js" } }
  </script>
  <link rel="stylesheet" href="/node_modules/maplibre-gl/dist/maplibre-gl.css" />
  <style>
    html, body, #map { margin: 0; width: ${WIDTH}px; height: ${HEIGHT}px; background: #fff; }
    .maplibregl-ctrl-attrib, .maplibregl-ctrl { display: none !important; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script type="module">
    import * as maplibregl from "/node_modules/maplibre-gl/dist/maplibre-gl.mjs";
    import { Protocol } from "/node_modules/pmtiles/dist/esm/index.js";
    const protocol = new Protocol();
    maplibregl.addProtocol("pmtiles", protocol.tile);
    const params = new URLSearchParams(location.search);
    const bounds = [
      [Number(params.get("west")), Number(params.get("south"))],
      [Number(params.get("east")), Number(params.get("north"))],
    ];
    const styleUrl = new URL("/karte/basemap-style.json", location.href).href;
    const style = await fetch(styleUrl).then((response) => response.json());
    const source = style.sources && style.sources.basemap;
    if (!source || source.type !== "vector") {
      document.documentElement.dataset.error = "basemap source missing";
    } else {
      const archive = new URL("basemap.pmtiles", styleUrl).href;
      source.url = "pmtiles://" + archive;
      if (style.glyphs) {
        style.glyphs = new URL(".", styleUrl).href + style.glyphs;
      }
      style.layers = style.layers.filter((layer) => layer.type !== "symbol");
      const map = new maplibregl.Map({
        container: "map",
        style,
        interactive: false,
        attributionControl: false,
        fadeDuration: 0,
        canvasContextAttributes: { preserveDrawingBuffer: true },
      });
      map.on("error", (event) => {
        const message = event && event.error ? event.error.message : "map error";
        console.error(message);
      });
      map.once("load", () => {
        map.resize();
        const fitted = map.cameraForBounds(bounds, { padding: 28, maxZoom: 16 });
        if (!fitted) {
          document.documentElement.dataset.error = "no camera";
          document.documentElement.dataset.ready = "1";
          return;
        }
        map.jumpTo(fitted);
        const sw = map.project([bounds[0][0], bounds[0][1]]);
        const ne = map.project([bounds[1][0], bounds[1][1]]);
        const boundW = Math.abs(ne.x - sw.x) || 1;
        const boundH = Math.abs(sw.y - ne.y) || 1;
        const box = map.getContainer();
        const cover = Math.log2(
          Math.max((box.clientWidth - 56) / boundW, (box.clientHeight - 56) / boundH),
        );
        map.jumpTo({
          center: fitted.center,
          zoom: Math.min(fitted.zoom + Math.max(cover, 0), 16),
        });
        map.once("idle", () => {
          document.documentElement.dataset.zoom = String(map.getZoom());
          document.documentElement.dataset.ready = "1";
        });
      });
    }
  </script>
</body>
</html>
`;

function listen(): Promise<{ origin: string; close: () => Promise<void> }> {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (url.pathname === "/render.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(pageHtml);
      return;
    }
    const mount = Object.keys(roots).find((prefix) =>
      url.pathname.startsWith(prefix),
    );
    if (!mount) {
      console.error(`404 ${url.pathname}`);
      res.writeHead(404);
      res.end();
      return;
    }
    const filePath = underRoot(
      roots[mount] ?? "",
      url.pathname.slice(mount.length),
    );
    if (!filePath) {
      console.error(`403 ${url.pathname}`);
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      sendFile(res, filePath, req.headers.range);
    } catch (err) {
      console.error(`404 ${url.pathname} -> ${filePath}`, err);
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("hero map server has no port"));
        return;
      }
      resolve({
        origin: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise((done, fail) => {
            server.close((err) => (err ? fail(err) : done()));
          }),
      });
    });
  });
}

async function toWebp(pngPath: string, webpPath: string): Promise<void> {
  const { spawn } = await import("node:child_process");
  await new Promise<void>((resolve, reject) => {
    const child = spawn("ffmpeg", [
      "-y",
      "-i",
      pngPath,
      "-vf",
      "curves=all='0/0 0.72/0.38 0.86/0.58 0.94/0.78 1/1'",
      "-c:v",
      "libwebp",
      "-quality",
      "82",
      webpPath,
    ]);
    let stderr = "";
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(stderr || `ffmpeg exited ${code}`));
    });
  });
}

async function main(): Promise<void> {
  const instanceDir = resolveInstanceDir(
    process.env.CHREISPLUS_INSTANCE,
    process.cwd(),
  );
  const quartiere = loadQuartiere(instanceDir);
  const only = process.argv[2];
  const jobs: { name: string; bounds: MapBounds }[] = [];
  const city = loadQuartierBounds(instanceDir);
  if (!city) throw new Error("instance has no quartier bounds");
  if (only === undefined || only === "stadt") {
    jobs.push({ name: "stadt.webp", bounds: expand(city, 0.045) });
  }
  for (const knr of kreisNumbers(quartiere)) {
    if (only !== undefined && only !== "stadt" && only !== String(knr)) {
      continue;
    }
    const bounds = loadQuartierBounds(instanceDir, knr);
    if (!bounds) throw new Error(`Kreis ${knr} has no bounds`);
    if (only === undefined || only === String(knr)) {
      jobs.push({ name: `kreis-${knr}.webp`, bounds: expand(bounds, 0.14) });
    }
  }
  if (jobs.length === 0) throw new Error(`nothing to render for ${only}`);

  const outDir = join(instanceDir, "theme/assets/hero-maps");
  mkdirSync(outDir, { recursive: true });
  const server = await listen();
  const browser = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--disable-dev-shm-usage", "--use-gl=angle"],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      // ponytail: 2× bitmap. CSS still scales 1.7, so a wide retina screen can still soften it — raise this if it does.
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    page.on("console", (msg) => {
      if (msg.type() === "error") console.error(msg.text());
    });
    page.on("response", (response) => {
      if (response.status() >= 400) {
        console.error(`${response.status()} ${response.url()}`);
      }
    });
    for (const job of jobs) {
      const [[west, south], [east, north]] = job.bounds;
      const query = new URLSearchParams({
        west: String(west),
        south: String(south),
        east: String(east),
        north: String(north),
      });
      await page.goto(`${server.origin}/render.html?${query}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForFunction(
        () =>
          document.documentElement.dataset.ready === "1" ||
          document.documentElement.dataset.error !== undefined,
        null,
        { timeout: 45_000 },
      );
      const error = await page.evaluate(
        () => document.documentElement.dataset.error ?? "",
      );
      const ready = await page.evaluate(
        () => document.documentElement.dataset.ready ?? "",
      );
      if (ready !== "1") {
        throw new Error(`${job.name}: ${error || "map did not settle"}`);
      }
      const zoom = await page.evaluate(
        () => document.documentElement.dataset.zoom ?? "",
      );
      const pngPath = join(tmpdir(), `hero-map-${job.name}.png`);
      await page.locator("#map").screenshot({ path: pngPath });
      if (statSync(pngPath).size < 80_000) {
        throw new Error(`${job.name}: render is blank (zoom ${zoom})`);
      }
      const webpPath = join(outDir, job.name);
      await toWebp(pngPath, webpPath);
      console.log(`${job.name} ${statSync(webpPath).size} bytes zoom ${zoom}`);
    }
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});

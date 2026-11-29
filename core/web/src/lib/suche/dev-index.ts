import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { basePrefix } from "../base-prefix";
import {
  beschreibungDe,
  slugOf,
  stringField,
  titelDe,
} from "../detail/accessors";
import type { RoutedType } from "../detail/paths";
import { indexById, resolveRef } from "../detail/related";
import { treffpunktArt } from "../detail/treffpunkt-art";
import { loadEntities } from "../load-entities";
import type { JoinedEntity } from "../types";
import { sucheMeta } from "./treffer-meta";

const DETAIL: readonly RoutedType[] = ["treffpunkt", "aktivitaet", "ressource"];

function isDetail(entity: JoinedEntity): entity is JoinedEntity & {
  entitaet: RoutedType;
} {
  return (DETAIL as readonly string[]).includes(entity.entitaet);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Text the dev Pagefind index can match. Production indexes the built HTML. */
export function devIndexText(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string {
  const parts = [titelDe(entity)];
  const beschreibung = beschreibungDe(entity);
  if (beschreibung !== null) parts.push(beschreibung);
  const adresse = stringField(entity, "adresse");
  if (adresse !== null) parts.push(adresse);
  const quartier = stringField(entity, "quartier");
  if (quartier !== null) parts.push(quartier);
  if (entity.entitaet === "treffpunkt") {
    parts.push(treffpunktArt(entity).label);
  }
  const place = resolveRef(entity.treffpunkt_id, byId);
  if (place?.entitaet === "treffpunkt") parts.push(titelDe(place));
  const org = resolveRef(entity.organisation_id, byId);
  const orgName = org === null ? null : stringField(org, "name");
  if (orgName !== null) parts.push(orgName);
  return parts.join("\n");
}

/** The stand-in page the dev index is built from. */
export function devIndexHtml(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string {
  const title = titelDe(entity);
  const meta = Object.entries({
    entitaet: entity.entitaet,
    ...sucheMeta(entity, byId),
  })
    .map(
      ([key, value]) =>
        `<meta data-pagefind-meta="${escapeHtml(key)}[content]" content="${escapeHtml(value)}">`,
    )
    .join("");
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>${meta}</head><body><article data-pagefind-body><h1>${escapeHtml(title)}</h1><p>${escapeHtml(devIndexText(entity, byId))}</p></article></body></html>`;
}

/** Path under the Pagefind site dir, including a non-root `CHREISPLUS_BASE`. */
export function devIndexRel(base: string, type: string, slug: string): string {
  const segment = basePrefix(base).replace(/^\/|\/$/g, "");
  const parts = segment === "" ? [] : [segment];
  parts.push("de", type, slug, "index.html");
  return parts.join("/");
}

/** `/pagefind/…` path after the site base, or null when the request is not the index. */
export function pagefindRequestPath(raw: string, base: string): string | null {
  const path = raw.split("?")[0] ?? "";
  const prefix = basePrefix(base);
  const rest =
    prefix === "/"
      ? path
      : path.startsWith(prefix)
        ? `/${path.slice(prefix.length)}`
        : null;
  if (rest === null || !rest.startsWith("/pagefind/")) return null;
  return rest;
}

function dataStamp(instanceDir: string, base: string): string {
  const dataDir = join(instanceDir, "data");
  let max = 0;
  let count = 0;
  if (existsSync(dataDir)) {
    for (const name of readdirSync(dataDir, {
      recursive: true,
      encoding: "utf8",
    })) {
      const path = join(dataDir, name);
      if (!path.endsWith(".json") || !statSync(path).isFile()) continue;
      count += 1;
      max = Math.max(max, statSync(path).mtimeMs);
    }
  }
  const self = statSync(fileURLToPath(import.meta.url)).mtimeMs;
  return `${count}:${max}:${self}:${base}`;
}

function contentType(file: string): string {
  switch (extname(file)) {
    case ".js":
      return "text/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".json":
      return "application/json";
    case ".wasm":
      return "application/wasm";
    default:
      return "application/octet-stream";
  }
}

/**
 * shortcut: dev index is entity fields plus the linked place name, not the
 * rendered page. Production `npm run build` indexes the real HTML.
 */
function cacheRoot(instanceDir: string): string {
  const key = createHash("sha1")
    .update(resolve(instanceDir))
    .digest("hex")
    .slice(0, 12);
  return join(tmpdir(), `chreisplus-pagefind-${key}`);
}

export function ensureDevPagefind(
  instanceDir: string,
  webRoot: string,
  base: string,
): string {
  // Outside the project: Vite restarts if these files are written in core/web.
  const cache = cacheRoot(instanceDir);
  const outDir = join(cache, "out");
  const stampPath = join(cache, "stamp");
  const stamp = dataStamp(instanceDir, base);
  if (
    existsSync(join(outDir, "pagefind.js")) &&
    existsSync(stampPath) &&
    readFileSync(stampPath, "utf8") === stamp
  ) {
    return outDir;
  }

  const htmlDir = join(cache, "src");
  rmSync(htmlDir, { recursive: true, force: true });
  rmSync(outDir, { recursive: true, force: true });
  const entities = loadEntities(instanceDir);
  const byId = indexById(entities);
  for (const entity of entities) {
    if (!isDetail(entity)) continue;
    const slug = slugOf(entity);
    if (slug.includes("/") || slug.includes("\\") || slug.includes("..")) {
      throw new Error(`unsafe slug: ${slug}`);
    }
    const file = join(htmlDir, devIndexRel(base, entity.entitaet, slug));
    mkdirSync(join(file, ".."), { recursive: true });
    writeFileSync(file, devIndexHtml(entity, byId));
  }
  execFileSync(
    join(webRoot, "node_modules/.bin/pagefind"),
    [
      "--site",
      htmlDir,
      "--output-path",
      outDir,
      "--glob",
      "**/{treffpunkt,aktivitaet,ressource}/**/index.html",
      "--quiet",
    ],
    { stdio: "inherit" },
  );
  rmSync(htmlDir, { recursive: true, force: true });
  writeFileSync(stampPath, stamp);
  return outDir;
}

export function serveDevPagefind(
  server: {
    middlewares: {
      use: (
        fn: (
          req: IncomingMessage,
          res: ServerResponse,
          next: () => void,
        ) => void,
      ) => void;
    };
  },
  dir: string,
  base: string,
): void {
  const root = resolve(dir);
  server.middlewares.use((req, res, next) => {
    const stripped = pagefindRequestPath(req.url ?? "", base);
    if (stripped === null) {
      next();
      return;
    }
    let rel: string;
    try {
      rel = decodeURIComponent(stripped.slice("/pagefind/".length)).replace(
        /\/$/,
        "",
      );
    } catch {
      next();
      return;
    }
    const file = resolve(root, rel);
    const inside = relative(root, file);
    if (inside.startsWith("..") || inside === "" || !existsSync(file)) {
      next();
      return;
    }
    if (!statSync(file).isFile()) {
      next();
      return;
    }
    res.statusCode = 200;
    res.setHeader("Content-Type", contentType(file));
    res.setHeader("Cache-Control", "no-cache");
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    const stream = createReadStream(file);
    stream.on("error", () => {
      res.destroy();
    });
    stream.pipe(res);
  });
}

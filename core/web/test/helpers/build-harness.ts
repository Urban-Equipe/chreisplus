import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vitest";

export const webRoot = fileURLToPath(new URL("../..", import.meta.url));
export const clientDist = join(webRoot, "dist", "client");
export const mini = fileURLToPath(
  new URL("../fixtures/mini-instance", import.meta.url),
);
export const germanSeries = fileURLToPath(
  new URL("../fixtures/german-series/ak_deutsche_reihe.json", import.meta.url),
);
export const invalid = fileURLToPath(
  new URL("../fixtures/invalid-instance", import.meta.url),
);
export const colliding = fileURLToPath(
  new URL("../fixtures/colliding-slugs-instance", import.meta.url),
);

/** Vitest birpc heartbeats time out when one file blocks >~60s on execSync builds. */
export const BUILD_TEST_TIMEOUT = 60_000;

export function jsonLd(html: string): Record<string, unknown> {
  const match = html.match(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
  );
  expect(match).toBeTruthy();
  return JSON.parse(match![1]) as Record<string, unknown>;
}

export function globJson(dir: string): string[] {
  if (!existsSync(dir)) {
    return [];
  }
  const names = readdirSync(dir, { recursive: true, encoding: "utf8" });
  return names
    .map((name) => join(dir, name))
    .filter((path) => path.endsWith(".json") && statSync(path).isFile())
    .sort();
}

const BUILD_ENV_KEYS = [
  "PATH",
  "HOME",
  "USER",
  "TMPDIR",
  "TEMP",
  "TMP",
  "LANG",
  "LC_ALL",
  "NODE_PATH",
  "npm_config_cache",
  "NPM_CONFIG_CACHE",
  "NODE_OPTIONS",
  "SystemRoot",
  "ComSpec",
  "PATHEXT",
  "APPDATA",
  "LOCALAPPDATA",
  "USERPROFILE",
  "SHELL",
  "TERM",
] as const;

function sanitizedBuildEnv(
  instance: string,
  extraEnv: NodeJS.ProcessEnv = {},
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ASTRO_TELEMETRY_DISABLED: "1",
    CHREISPLUS_INSTANCE: instance,
    CHREISPLUS_BUILDING: "1",
    CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
    CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
    ...extraEnv,
  };
  for (const key of BUILD_ENV_KEYS) {
    const value = process.env[key];
    if (value !== undefined) {
      env[key] = value;
    }
  }
  return env;
}

export function build(instance: string, extraEnv: NodeJS.ProcessEnv = {}) {
  return execFileSync("npm", ["run", "build"], {
    cwd: webRoot,
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
      CHREISPLUS_INSTANCE: instance,
      CHREISPLUS_BUILDING: "1",
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
      ...extraEnv,
    },
    encoding: "utf8",
  });
}

/** Astro output only — for instances without detail HTML for Pagefind. */
export function buildAstro(instance: string, extraEnv: NodeJS.ProcessEnv = {}) {
  return execFileSync("npm", ["run", "build:astro"], {
    cwd: webRoot,
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: "1",
      CHREISPLUS_INSTANCE: instance,
      CHREISPLUS_BUILDING: "1",
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
      CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
      ...extraEnv,
    },
    encoding: "utf8",
  });
}

/** Vitest pollutes process.env in ways that break CHREISPLUS_BASE rebuilds. */
export function buildWithSanitizedEnv(
  instance: string,
  extraEnv: NodeJS.ProcessEnv = {},
) {
  return execFileSync("npm", ["run", "build"], {
    cwd: webRoot,
    env: sanitizedBuildEnv(instance, extraEnv),
    encoding: "utf8",
  });
}

export function countDetailHtml(distRoot: string): number {
  const types = ["treffpunkt", "aktivitaet", "ressource"] as const;
  let n = 0;
  for (const typ of types) {
    const dir = join(distRoot, "de", typ);
    if (!existsSync(dir)) continue;
    for (const slug of readdirSync(dir)) {
      if (existsSync(join(dir, slug, "index.html"))) n += 1;
    }
  }
  return n;
}

export function pagefindBundleText(distRoot: string): string {
  const dir = join(distRoot, "pagefind");
  if (!existsSync(dir)) return "";
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((name) => join(dir, name))
    .filter((p) => statSync(p).isFile())
    .map((p) => readFileSync(p, "utf8"))
    .join("\n");
}

const BILDER_IMAGE_REL = "bilder/src-a/image.jpg";

export function prepareMiniInstanceWithBilder(destDir: string): void {
  cpSync(mini, destDir, { recursive: true });
  mkdirSync(join(destDir, "data", "bilder", "src-a"), { recursive: true });
  writeFileSync(join(destDir, "data", "bilder", "src-a", "image.jpg"), "img");
  const parkPath = join(
    destDir,
    "data",
    "treffpunkte",
    "src-a",
    "tp_park.json",
  );
  const park = JSON.parse(readFileSync(parkPath, "utf8")) as Record<
    string,
    unknown
  >;
  park.bilder = [
    {
      bild_url: `/${BILDER_IMAGE_REL}`,
      bild_herkunft: "eigen",
    },
  ];
  writeJson(parkPath, park);
}

export function buildWithBilderFixture(extraEnv: NodeJS.ProcessEnv = {}): {
  instanceDir: string;
  output: string;
} {
  const dir = mkdtempSync(join(tmpdir(), "chreisplus-bilder-"));
  prepareMiniInstanceWithBilder(dir);
  try {
    return { instanceDir: dir, output: buildWithSanitizedEnv(dir, extraEnv) };
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

export function bilderImageRelPath(): string {
  return BILDER_IMAGE_REL;
}

export function buildWithGermanSeriesFixture(): {
  instanceDir: string;
  output: string;
} {
  const dir = mkdtempSync(join(tmpdir(), "chreisplus-agenda-"));
  cpSync(mini, dir, { recursive: true });
  cpSync(
    germanSeries,
    join(dir, "data", "aktivitaeten", "src-a", "ak_deutsche_reihe.json"),
  );
  try {
    return { instanceDir: dir, output: build(dir) };
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
}

const UMAMI_SCRIPT_TAG =
  /<script\b[^>]*\bsrc="https:\/\/umami\.urban-equipe\.ch\/script\.js"[^>]*>\s*<\/script>/gi;

export function stripUmamiScripts(html: string): string {
  return html.replace(UMAMI_SCRIPT_TAG, "");
}

const AGENDA_RAIL_MODULE_SCRIPT =
  /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="[^"]*(?:AgendaDayRail|agenda-day-rail)[^"]*"[^>]*>\s*<\/script>/gi;

export function stripAgendaRailModuleScripts(html: string): string {
  return html.replace(AGENDA_RAIL_MODULE_SCRIPT, "");
}

const HIGHLIGHT_MODULE_SCRIPT =
  /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="[^"]*(?:HighlightBanner|highlight-scroller)[^"]*"[^>]*>\s*<\/script>/gi;

export function stripHighlightModuleScripts(html: string): string {
  return html.replace(HIGHLIGHT_MODULE_SCRIPT, "");
}

const SUCHE_PAGE_MODULE_SCRIPT =
  /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="[^"]*(?:SuchePageClient|suche-page-client)[^"]*"[^>]*>\s*<\/script>/gi;

export function stripSuchePageModuleScripts(html: string): string {
  return html.replace(SUCHE_PAGE_MODULE_SCRIPT, "");
}

const SITE_HEADER_MODULE_SCRIPT =
  /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="[^"]*(?:Header\.astro_astro_type_script|site-header-client)[^"]*"[^>]*>\s*<\/script>/gi;

export function stripSiteHeaderModuleScripts(html: string): string {
  return html.replace(SITE_HEADER_MODULE_SCRIPT, "");
}

const HERVORHEBEN_FORM_MODULE_SCRIPT =
  /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="[^"]*HervorhebenForm[^"]*"[^>]*>\s*<\/script>/gi;

export function stripHervorhebenFormModuleScripts(html: string): string {
  return html.replace(HERVORHEBEN_FORM_MODULE_SCRIPT, "");
}

// The filter sentence (SatzTitel) and its Filter-Blatt enhance a page that
// already works without JS: the sentence links jump to the sheet.
const FILTER_SENTENCE_SCRIPTS =
  /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="[^"]*(?:SatzTitel|FilterBlatt)\.astro_astro_type_script[^"]*"[^>]*>\s*<\/script>|<script\b[^>]*\bid="filter-blatt-meta"[^>]*\btype="application\/json"[^>]*>[\s\S]*?<\/script>/gi;

export function stripFilterSentenceScripts(html: string): string {
  return html.replace(FILTER_SENTENCE_SCRIPTS, "");
}

export function assertNoClientJs(html: string) {
  const withoutAllowed = stripSiteHeaderModuleScripts(
    stripHervorhebenFormModuleScripts(
      stripHighlightModuleScripts(
        stripSuchePageModuleScripts(
          stripAgendaRailModuleScripts(stripUmamiScripts(html)),
        ),
      ),
    ),
  );
  expect(withoutAllowed).not.toMatch(/<script[^>]*\ssrc=/i);
  for (const m of withoutAllowed.matchAll(/<script\b([^>]*)>/gi)) {
    expect(m[1]).toMatch(/type=["']application\/ld\+json["']/);
  }
}

const LOCATOR_KARTE_MODULE_SCRIPT =
  /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="\/_astro\/Karte[^"]*"[^>]*>\s*<\/script>/gi;

export function stripLocatorKarteModuleScripts(html: string): string {
  return html.replace(LOCATOR_KARTE_MODULE_SCRIPT, "");
}

const DETAIL_PAGE_SCRIPT =
  /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="[^"]*(?:_slug_|DetailAktionen)\.astro_astro_type_script[^"]*"[^>]*>\s*<\/script>/gi;

const BESCHREIBUNG_PROSE_SCRIPT =
  /<script\b[^>]*\btype=["']module["'][^>]*\bsrc="[^"]*BeschreibungProse[^"]*"[^>]*>\s*<\/script>/gi;

/** Treffpunkt detail pages mount the locator Karte plus the copy-link script (DetailAktionen). */
export function assertNoClientJsExceptLocatorKarte(html: string) {
  assertNoClientJs(
    stripLocatorKarteModuleScripts(html)
      .replace(DETAIL_PAGE_SCRIPT, "")
      .replace(BESCHREIBUNG_PROSE_SCRIPT, ""),
  );
}

export type MapFeature = {
  properties: {
    id: string;
    href: string;
  };
};

export function mapFeatures(html: string): MapFeature[] {
  const match = html.match(/\bdata-features="([^"]*)"/);
  expect(match).toBeTruthy();
  const json = match![1]
    .replaceAll("&#34;", '"')
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
  return (JSON.parse(json) as { features: MapFeature[] }).features;
}

function writeJson(path: string, value: Record<string, unknown>): void {
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

export function writeMapFixture(
  destDir: string,
  mode: "pins" | "empty" | "invalid-resource",
): void {
  cpSync(join(mini, "kategorien.yml"), join(destDir, "kategorien.yml"));
  cpSync(join(mini, "geo"), join(destDir, "geo"), { recursive: true });
  writeJson(join(destDir, "state", "last_seen.json"), {});

  if (mode !== "invalid-resource") {
    writeJson(join(destDir, "data", "aktivitaeten", "src-a", "ak_eigen.json"), {
      external_id: "src-a:eigen",
      first_seen: "2026-08-28T12:00:00+02:00",
      id: "ak_eigen",
      kategorien: ["meet"],
      lizenz: "cc0",
      manuell_bearbeitet: false,
      slug: "eigen",
      source: "src-a",
      source_url: "https://example.org/eigen",
      start: "2026-09-01T18:00:00+02:00",
      titel: { de: "Eigener Ort" },
      weblokalisierung: "https://example.org/eigen",
      ...(mode === "pins"
        ? { lat: 47.39, lon: 8.55, treffpunkt_id: null }
        : {}),
    });
  }

  if (mode !== "empty") {
    writeJson(join(destDir, "data", "ressourcen", "src-a", "rs_eigen.json"), {
      external_id: "src-a:ressource-eigen",
      first_seen: "2026-08-28T12:00:00+02:00",
      id: "rs_eigen",
      kategorien: ["meet"],
      lizenz: "cc0",
      manuell_bearbeitet: false,
      // invalid-resource: a Ressourcenart the schema does not know.
      ressourcenart: mode === "invalid-resource" ? "geld" : "raeume",
      slug: "ressource-eigen",
      source: "src-a",
      source_url: "https://example.org/ressource-eigen",
      titel: { de: "Ressource mit eigenem Ort" },
      treffpunkt_id: null,
      zugang: "mietbar",
      ...(mode === "pins" ? { lat: 47.4, lon: 8.56 } : {}),
    });
  }
}

import { createHash } from "node:crypto";

/**
 * Map points for the big browse and hero maps leave the HTML and load from
 * `/de/karte/punkte/<hash>.json`. On the start page they were 2.7 MB of
 * escaped JSON in one attribute, which pushed the H1, the list and the footer
 * past the first 2 MB that Googlebot reads.
 *
 * The page registers the JSON under its content hash while it renders; the
 * endpoint serves it from the same process. The store sits on globalThis so
 * every bundled copy of this module shares it. The filter-hit snapshot also
 * writes each file next to the HTML it belongs to.
 */

/** Below this size the points stay inline: one request costs more than the bytes. */
export const KARTE_DATEN_INLINE_LIMIT = 32 * 1024;

/**
 * Distinct point sets are bounded by the filter combinations; these cap memory
 * anyway. The oldest set goes first, and the newest always stays.
 */
const MAX_ENTRIES = 512;
const MAX_CHARS = 64 * 1024 * 1024;

const STORE_KEY = Symbol.for("chreisplus.karteDaten");

type Store = { entries: Map<string, string>; chars: number };

function store(): Store {
  const scope = globalThis as { [STORE_KEY]?: Store };
  scope[STORE_KEY] ??= { entries: new Map(), chars: 0 };
  return scope[STORE_KEY];
}

export const KARTE_DATEN_HASH = /^[0-9a-f]{20}$/;

export function karteDatenHash(json: string): string {
  return createHash("sha256").update(json).digest("hex").slice(0, 20);
}

/** Stores the JSON and returns its hash. Re-registering refreshes its place. */
export function registerKarteDaten(json: string): string {
  const hash = karteDatenHash(json);
  const current = store();
  const previous = current.entries.get(hash);
  if (previous !== undefined) {
    current.entries.delete(hash);
    current.chars -= previous.length;
  }
  current.entries.set(hash, json);
  current.chars += json.length;
  while (
    current.entries.size > 1 &&
    (current.entries.size > MAX_ENTRIES || current.chars > MAX_CHARS)
  ) {
    const [oldest, value] = current.entries.entries().next().value as [
      string,
      string,
    ];
    current.entries.delete(oldest);
    current.chars -= value.length;
  }
  return hash;
}

export function readKarteDaten(hash: string): string | null {
  if (!KARTE_DATEN_HASH.test(hash)) return null;
  return store().entries.get(hash) ?? null;
}

export function karteDatenPath(base: string, hash: string): string {
  return `${base}de/karte/punkte/${hash}.json`.replace(/\/{2,}/g, "/");
}

/** Whether a map's points should load from a URL instead of the HTML. */
export function karteDatenExtern(opts: {
  json: string;
  mode: "browse" | "locator" | "area";
  prerendered: boolean;
}): boolean {
  // Pages Astro prerenders have no server behind them to answer the request.
  if (opts.prerendered || opts.mode === "locator") return false;
  return opts.json.length > KARTE_DATEN_INLINE_LIMIT;
}

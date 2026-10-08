import { existsSync } from "node:fs";
import { join } from "node:path";

import { themeAssetUrl } from "../theme/asset-url";

const ASSET_DIR = "theme/assets/hero-maps";

/** Static sheet for the whole instance, or for one Kreis. Null when unnamed. */
export function heroMapAssetPath(kreis: number | null): string | null {
  if (kreis === null) return `${ASSET_DIR}/stadt.webp`;
  if (!Number.isInteger(kreis) || kreis < 1 || kreis > 99) return null;
  return `${ASSET_DIR}/kreis-${kreis}.webp`;
}

/**
 * Public URL of a pre-rendered hero sheet, or null when this instance has none.
 * The sheet is decorative: no tiles, no controls, no script.
 */
export function heroMapSrc(
  instanceDir: string,
  base: string,
  kreis: number | null,
): string | null {
  const rel = heroMapAssetPath(kreis);
  if (rel === null || !existsSync(join(instanceDir, rel))) return null;
  return themeAssetUrl(rel, base);
}

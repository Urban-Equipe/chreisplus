/**
 * `theme.yml` names assets relative to the instance directory. `astro.config.ts`
 * copies `{instance}/theme/assets/` to `public/theme-assets/`, so the served URL
 * keeps the nested path below that prefix.
 */
import { isLocalImageSrc } from "./resolve-image";

const THEME_ASSET_PREFIX = "theme/assets/";
const PUBLIC_THEME_ASSET_PREFIX = "theme-assets/";

export function themeAssetUrl(path: string, base: string): string {
  if (!path.startsWith(THEME_ASSET_PREFIX)) {
    return path;
  }
  return `${base}${PUBLIC_THEME_ASSET_PREFIX}${path.slice(THEME_ASSET_PREFIX.length)}`;
}

export function optionalThemeAssetUrl(
  path: string | null | undefined,
  base: string,
): string | null {
  if (path === null || path === undefined || path.length === 0) {
    return null;
  }
  return themeAssetUrl(path, base);
}

/** Escape `"`, `\`, `<`, and `>` for safe embedding inside a CSS `url("…")` value. */
export function serializeCssUrl(url: string): string {
  return url.replace(/["\\<>]/g, (char) => `\\${char}`);
}

function fontFaceRule(weight: 400 | 900, url: string): string {
  return `@font-face{font-family:"Roboto";font-style:normal;font-weight:${weight};font-display:swap;src:url("${serializeCssUrl(url)}") format("woff2");}`;
}

/** Same-origin @font-face rules for locally gated theme font URLs. */
export function buildThemeFontFaces(options: {
  regular: string | null;
  black: string | null;
}): string {
  const faces: string[] = [];

  if (options.regular && isLocalImageSrc(options.regular)) {
    faces.push(fontFaceRule(400, options.regular));
  }
  if (options.black && isLocalImageSrc(options.black)) {
    faces.push(fontFaceRule(900, options.black));
  }

  return faces.join("");
}

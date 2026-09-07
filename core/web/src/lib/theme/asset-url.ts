/**
 * `theme.yml` names assets relative to the instance directory. `astro.config.ts`
 * copies `{instance}/theme/assets/` to `public/theme-assets/`, so the served URL
 * keeps the nested path below that prefix.
 */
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

/** Escape `"` and `\` for safe embedding inside a CSS `url("…")` value. */
export function serializeCssUrl(url: string): string {
  return url.replace(/["\\]/g, (char) => `\\${char}`);
}

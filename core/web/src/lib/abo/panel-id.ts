import type { BrowseMount } from "../zeit/windows";

/**
 * Stable, HTML-id-safe suffix derived from mount and canonical filter path.
 * Browse pages render at most one AboPanel; duplicate identical mounts are not
 * a supported layout, so suffix collisions across multiple panels are out of scope.
 */
export function aboPanelIdSuffix(
  mount: BrowseMount,
  filterPath: string,
): string {
  const scope =
    filterPath === "/"
      ? "root"
      : filterPath
          .replace(/^\/+|\/+$/g, "")
          .replace(/\+/g, "-")
          .replace(/\//g, "-");
  return `${mount}-${scope}`;
}

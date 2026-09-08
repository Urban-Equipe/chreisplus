import type { BrowseMount } from "../zeit/windows";

/** Stable, HTML-id-safe suffix derived from mount and canonical filter path. */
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

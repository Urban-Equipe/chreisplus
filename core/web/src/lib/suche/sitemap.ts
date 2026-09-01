import { canonicalUrl } from "../detail/paths";

function basePrefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function sucheLocs(base: string, site: string | null): string[] {
  return [canonicalUrl(`${basePrefix(base)}de/suche/`, site)];
}

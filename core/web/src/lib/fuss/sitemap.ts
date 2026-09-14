import { canonicalUrl } from "../detail/paths";

function basePrefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function fussLocs(base: string, site: string | null): string[] {
  const prefix = basePrefix(base);
  return [
    canonicalUrl(`${prefix}de/rechtliches/`, site),
    canonicalUrl(`${prefix}de/open-data/`, site),
    canonicalUrl(`${prefix}de/quellen/`, site),
  ];
}

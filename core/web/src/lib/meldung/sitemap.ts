import { canonicalUrl } from "../detail/paths";

function basePrefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function meldungLocs(base: string, site: string | null): string[] {
  const prefix = basePrefix(base);
  return [
    canonicalUrl(`${prefix}de/quelle-melden/`, site),
    canonicalUrl(`${prefix}de/meldung/danke/`, site),
    canonicalUrl(`${prefix}de/meldung/fehler/`, site),
  ];
}

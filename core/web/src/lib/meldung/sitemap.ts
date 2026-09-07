import { canonicalUrl } from "../detail/paths";

function basePrefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

// The danke/fehler pages are noindex confirmation targets and stay out of the
// sitemap; only the entry point of the form is listed.
export function meldungLocs(base: string, site: string | null): string[] {
  const prefix = basePrefix(base);
  return [canonicalUrl(`${prefix}de/quelle-melden/`, site)];
}

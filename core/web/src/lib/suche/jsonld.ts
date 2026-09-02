import { canonicalUrl } from "../detail/paths";

export function buildSucheJsonLd(
  base: string,
  site: string | null,
): Record<string, unknown> {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    "@id": canonicalUrl(`${base}de/suche/`, site),
    url: canonicalUrl(`${base}de/suche/`, site),
    name: "Suche",
  };
}

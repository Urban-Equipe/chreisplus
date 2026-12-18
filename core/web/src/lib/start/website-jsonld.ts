import { canonicalUrl } from "../detail/paths";

/**
 * WebSite item for the start page, so search engines can show "Chreis+" as
 * the site name instead of the bare domain. Google reads it from the root.
 */
export function websiteJsonLd(input: {
  name: string;
  alternateName: string[];
  base: string;
  site: string | null;
  logo: string | null;
}): Record<string, unknown> {
  const url = canonicalUrl(input.base, input.site);
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${url}#website`,
    url,
    name: input.name,
    alternateName: input.alternateName,
    inLanguage: "de-CH",
    ...(input.logo === null
      ? {}
      : {
          publisher: {
            "@type": "Organization",
            name: input.name,
            url,
            logo: canonicalUrl(input.logo, input.site),
          },
        }),
  };
}

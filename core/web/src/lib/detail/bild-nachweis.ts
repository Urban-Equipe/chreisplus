import type { Bild } from "../theme/resolve-image";

export type BildLizenz =
  | "cc0"
  | "cc-by-sa-4.0"
  | "public-domain-mark"
  | "urheberrecht-vorbehalten";

export type BildNachweis = {
  quelleText: string | null;
  quelleHref: string | null;
  lizenzLabel: string | null;
  lizenzHref: string | null;
};

const HTTP = /^https?:\/\//i;

const LIZENZ: Record<BildLizenz, { label: string; href: string | null }> = {
  "cc-by-sa-4.0": {
    label: "CC-BY-SA 4.0",
    href: "https://creativecommons.org/licenses/by-sa/4.0/deed.de",
  },
  cc0: {
    label: "CC0 1.0",
    href: "https://creativecommons.org/publicdomain/zero/1.0/deed.de",
  },
  "public-domain-mark": {
    label: "Public Domain Mark",
    href: "https://creativecommons.org/publicdomain/mark/1.0/deed.de",
  },
  "urheberrecht-vorbehalten": {
    label: "Urheberrecht vorbehalten",
    href: null,
  },
};

export function bildNachweis(
  bild: Bild | null | undefined,
): BildNachweis | null {
  if (bild == null) return null;
  const quelleText =
    typeof bild.bild_urheber === "string" && bild.bild_urheber.trim() !== ""
      ? bild.bild_urheber
      : null;
  const quelleHref =
    typeof bild.bild_quelle_url === "string" && HTTP.test(bild.bild_quelle_url)
      ? bild.bild_quelle_url
      : null;
  const lizenz =
    bild.bild_lizenz === "cc0" ||
    bild.bild_lizenz === "cc-by-sa-4.0" ||
    bild.bild_lizenz === "public-domain-mark" ||
    bild.bild_lizenz === "urheberrecht-vorbehalten"
      ? LIZENZ[bild.bild_lizenz]
      : null;
  if (quelleText === null && lizenz === null) {
    return null;
  }
  return {
    quelleText,
    quelleHref,
    lizenzLabel: lizenz?.label ?? null,
    lizenzHref: lizenz?.href ?? null,
  };
}

import type { EntityTypeKey } from "./types";

export type Bild = {
  bild_url?: string | null;
};

export type CardImage =
  | { kind: "url"; src: string; alt: string }
  | { kind: "tint" }
  | { kind: "none" };

export type ResolveCardImageArgs = {
  typeKey: EntityTypeKey;
  bilder?: readonly Bild[] | null;
  treffpunktBilder?: readonly Bild[] | null;
  primaryKategorie?: string | null;
  fallbacks?: Readonly<Record<string, string>>;
  alt: string;
};

/** Any URL scheme (`https:`, `data:`) or protocol-relative `//host` authority. */
const NON_LOCAL_SRC = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

/**
 * Acceptance rule «no resource is loaded from a foreign host»: only
 * relative and root-relative paths may become an `<img src>`.
 */
export function isLocalImageSrc(src: unknown): src is string {
  return typeof src === "string" && src.length > 0 && !NON_LOCAL_SRC.test(src);
}

export function resolveCardImage({
  typeKey,
  bilder,
  treffpunktBilder,
  primaryKategorie,
  fallbacks = {},
  alt,
}: ResolveCardImageArgs): CardImage {
  if (typeKey === "ressource") {
    return { kind: "none" };
  }

  const ownUrl = bilder?.[0]?.bild_url;
  if (isLocalImageSrc(ownUrl)) {
    return { kind: "url", src: ownUrl, alt };
  }

  if (typeKey === "treffpunkt") {
    return { kind: "none" };
  }

  const treffpunktUrl = treffpunktBilder?.[0]?.bild_url;
  if (isLocalImageSrc(treffpunktUrl)) {
    return { kind: "url", src: treffpunktUrl, alt };
  }

  const fallbackUrl =
    primaryKategorie === null || primaryKategorie === undefined
      ? undefined
      : fallbacks[primaryKategorie];
  if (isLocalImageSrc(fallbackUrl)) {
    // Generic per-category artwork carries no entity information — decorative.
    return { kind: "url", src: fallbackUrl, alt: "" };
  }

  return { kind: "tint" };
}

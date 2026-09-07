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
  if (ownUrl) {
    return { kind: "url", src: ownUrl, alt };
  }

  if (typeKey === "treffpunkt") {
    return { kind: "none" };
  }

  const treffpunktUrl = treffpunktBilder?.[0]?.bild_url;
  if (treffpunktUrl) {
    return { kind: "url", src: treffpunktUrl, alt };
  }

  const fallbackUrl =
    primaryKategorie === null || primaryKategorie === undefined
      ? undefined
      : fallbacks[primaryKategorie];
  if (fallbackUrl) {
    return { kind: "url", src: fallbackUrl, alt };
  }

  return { kind: "tint" };
}

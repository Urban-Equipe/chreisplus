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

const URI_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const LOCAL_PATH =
  /^(?:\/(?!\/)|[a-z0-9._~!$&'()*+,;=@% -])[a-z0-9._~!$&'()*+,;=:@%/ -]*$/i;

function hasUnsafeAsciiWhitespaceOrControl(src: string): boolean {
  for (let index = 0; index < src.length; index++) {
    const code = src.charCodeAt(index);
    const isEdge = index === 0 || index === src.length - 1;
    if (code <= 31 || code === 127 || (isEdge && code === 32)) {
      return true;
    }
  }
  return false;
}

/**
 * Acceptance rule «no resource is loaded from a foreign host»: only
 * relative and root-relative paths may become an `<img src>`.
 */
export function isLocalImageSrc(src: unknown): src is string {
  return (
    typeof src === "string" &&
    !hasUnsafeAsciiWhitespaceOrControl(src) &&
    !URI_SCHEME.test(src) &&
    LOCAL_PATH.test(src)
  );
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

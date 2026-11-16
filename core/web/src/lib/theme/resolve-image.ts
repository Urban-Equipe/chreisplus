import type { EntityTypeKey } from "./types";

export type Bild = {
  bild_url?: string | null;
  bild_quelle_url?: string | null;
  bild_urheber?: string | null;
  bild_lizenz?:
    | "cc0"
    | "cc-by-sa-4.0"
    | "public-domain-mark"
    | "urheberrecht-vorbehalten"
    | null;
};

export type CardImage =
  | { kind: "url"; src: string; alt: string }
  | { kind: "tint" }
  | { kind: "none" };

export type ImageResolutionContext = "card" | "detail";

export type ResolveCardImageArgs = {
  typeKey: EntityTypeKey;
  bilder?: readonly Bild[] | null;
  treffpunktBilder?: readonly Bild[] | null;
  primaryKategorie?: string | null;
  fallbacks?: Readonly<Record<string, string>>;
  alt: string;
  context?: ImageResolutionContext;
};

const URI_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;

export function hasUnsafeAsciiWhitespaceOrControl(src: string): boolean {
  for (let index = 0; index < src.length; index++) {
    const code = src.charCodeAt(index);
    const isEdge = index === 0 || index === src.length - 1;
    if (code <= 31 || code === 127 || (isEdge && code === 32)) {
      return true;
    }
  }
  return false;
}

function splitLocalImageRef(src: string): {
  path: string;
  query: string | undefined;
  fragment: string | undefined;
} {
  const hashIndex = src.indexOf("#");
  const withoutFragment = hashIndex >= 0 ? src.slice(0, hashIndex) : src;
  const fragment = hashIndex >= 0 ? src.slice(hashIndex + 1) : undefined;

  const queryIndex = withoutFragment.indexOf("?");
  const path =
    queryIndex >= 0 ? withoutFragment.slice(0, queryIndex) : withoutFragment;
  const query =
    queryIndex >= 0 ? withoutFragment.slice(queryIndex + 1) : undefined;

  return { path, query, fragment };
}

function isValidLocalPath(path: string): boolean {
  if (path.length === 0 || path.includes("\\")) {
    return false;
  }

  if (path.startsWith("/")) {
    return !path.startsWith("//");
  }

  return true;
}

function isValidLocalSuffix(suffix: string | undefined): boolean {
  return suffix === undefined || !suffix.includes("\\");
}

/**
 * Acceptance rule «no resource is loaded from a foreign host»: only
 * relative and root-relative paths may become an `<img src>`.
 */
export function isLocalImageSrc(src: unknown): src is string {
  if (typeof src !== "string" || src.length === 0) {
    return false;
  }
  if (
    hasUnsafeAsciiWhitespaceOrControl(src) ||
    src.includes("\\") ||
    URI_SCHEME.test(src) ||
    src.startsWith("//")
  ) {
    return false;
  }

  const { path, query, fragment } = splitLocalImageRef(src);
  return (
    isValidLocalPath(path) &&
    isValidLocalSuffix(query) &&
    isValidLocalSuffix(fragment)
  );
}

export function attributingBild({
  typeKey,
  bilder,
  treffpunktBilder,
}: ResolveCardImageArgs): Bild | null {
  if (typeKey === "ressource") {
    return null;
  }

  const own = bilder?.[0];
  if (own != null && isLocalImageSrc(own.bild_url)) {
    return own;
  }

  if (typeKey === "treffpunkt") {
    return null;
  }

  const place = treffpunktBilder?.[0];
  if (place != null && isLocalImageSrc(place.bild_url)) {
    return place;
  }

  return null;
}

export function resolveCardImage({
  typeKey,
  bilder,
  treffpunktBilder,
  alt,
  context = "card",
}: ResolveCardImageArgs): CardImage {
  // Ressource never takes a photo. Eintrags-Karten show the type-colour
  // circles only. The detail hero adds the ink illustration.
  if (typeKey === "ressource") {
    return { kind: "tint" };
  }

  const ownUrl = bilder?.[0]?.bild_url;
  if (isLocalImageSrc(ownUrl)) {
    return { kind: "url", src: ownUrl, alt };
  }

  // Treffpunkt: operator photo only. Detail leaves the hero out when
  // there is none; cards still use the type-colour fallback.
  if (typeKey === "treffpunkt") {
    return context === "detail" ? { kind: "none" } : { kind: "tint" };
  }

  const treffpunktUrl = treffpunktBilder?.[0]?.bild_url;
  if (isLocalImageSrc(treffpunktUrl)) {
    return { kind: "url", src: treffpunktUrl, alt };
  }

  // Aktivität with no source photo and no Treffpunkt photo: the
  // type-colour fallback. Category fallback files are not photos.
  return { kind: "tint" };
}

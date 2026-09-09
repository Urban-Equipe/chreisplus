import type { EntityTypeKey } from "./types";

export type Bild = {
  bild_url?: string | null;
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

export function resolveCardImage({
  typeKey,
  bilder,
  treffpunktBilder,
  primaryKategorie,
  fallbacks = {},
  alt,
  context = "card",
}: ResolveCardImageArgs): CardImage {
  const noImage =
    context === "detail"
      ? ({ kind: "none" } as const)
      : ({ kind: "tint" } as const);

  if (typeKey === "ressource") {
    return noImage;
  }

  const ownUrl = bilder?.[0]?.bild_url;
  if (isLocalImageSrc(ownUrl)) {
    return { kind: "url", src: ownUrl, alt };
  }

  if (typeKey === "treffpunkt") {
    return noImage;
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

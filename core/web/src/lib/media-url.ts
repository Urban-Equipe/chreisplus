import { hasUnsafeAsciiWhitespaceOrControl } from "./theme/resolve-image";

export const ENTITY_MEDIA_PREFIX = "/bilder/" as const;
const CANONICAL_PREFIX = ENTITY_MEDIA_PREFIX;
const URI_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*:/;

function prefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

function splitMediaRef(src: string): {
  path: string;
  suffix: string;
} {
  const hashIndex = src.indexOf("#");
  const withoutFragment = hashIndex >= 0 ? src.slice(0, hashIndex) : src;
  const fragment = hashIndex >= 0 ? src.slice(hashIndex) : "";

  const queryIndex = withoutFragment.indexOf("?");
  const path =
    queryIndex >= 0 ? withoutFragment.slice(0, queryIndex) : withoutFragment;
  const query =
    queryIndex >= 0
      ? withoutFragment.slice(queryIndex, withoutFragment.length)
      : "";

  return { path, suffix: `${query}${fragment}` };
}

function hasPathTraversal(path: string): boolean {
  for (const segment of path.split("/")) {
    if (segment === "..") {
      return true;
    }
  }
  return false;
}

function hasEncodedParentTraversal(value: string): boolean {
  if (/%2e%2e/i.test(value) || /%252e%252e/i.test(value)) {
    return true;
  }
  try {
    let current = value;
    for (let depth = 0; depth < 2; depth++) {
      const decoded = decodeURIComponent(current);
      if (decoded === current) {
        break;
      }
      if (hasPathTraversal(decoded) || decoded.includes("\\")) {
        return true;
      }
      current = decoded;
    }
  } catch {
    return true;
  }
  return false;
}

function isSafeCanonicalPath(path: string): boolean {
  if (
    !path.startsWith(CANONICAL_PREFIX) ||
    path.startsWith("//") ||
    path.includes("\\") ||
    hasPathTraversal(path)
  ) {
    return false;
  }
  return !hasEncodedParentTraversal(path);
}

function isSafeSuffix(suffix: string): boolean {
  return (
    suffix.length === 0 ||
    (!suffix.includes("\\") &&
      !hasPathTraversal(suffix) &&
      !hasEncodedParentTraversal(suffix))
  );
}

/** Resolve a canonical entity image URL under the configured Astro base path. */
export function entityMediaUrl(src: unknown, base: string): string | null {
  if (
    typeof src !== "string" ||
    src.length === 0 ||
    hasUnsafeAsciiWhitespaceOrControl(src) ||
    URI_SCHEME.test(src) ||
    src.startsWith("//")
  ) {
    return null;
  }

  const { path, suffix } = splitMediaRef(src);
  if (!isSafeCanonicalPath(path) || !isSafeSuffix(suffix)) {
    return null;
  }

  const rebased = `${prefix(base)}${path.slice(1)}${suffix}`;
  return rebased.startsWith("//") ? null : rebased;
}

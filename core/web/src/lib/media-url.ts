const CANONICAL_PREFIX = "/bilder/";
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

function hasEncodedTraversal(value: string): boolean {
  if (/%2e/i.test(value)) {
    return true;
  }
  try {
    const decoded = decodeURIComponent(value);
    return (
      decoded !== value && (hasPathTraversal(decoded) || decoded.includes("\\"))
    );
  } catch {
    return true;
  }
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
  return !hasEncodedTraversal(path);
}

function isSafeSuffix(suffix: string): boolean {
  return (
    suffix.length === 0 ||
    (!suffix.includes("\\") &&
      !hasPathTraversal(suffix) &&
      !hasEncodedTraversal(suffix))
  );
}

/** Resolve a canonical entity image URL under the configured Astro base path. */
export function entityMediaUrl(src: unknown, base: string): string | null {
  if (typeof src !== "string" || src.length === 0 || URI_SCHEME.test(src)) {
    return null;
  }

  const { path, suffix } = splitMediaRef(src);
  if (!isSafeCanonicalPath(path) || !isSafeSuffix(suffix)) {
    return null;
  }

  const rebased = `${prefix(base)}${path.slice(1)}${suffix}`;
  return rebased.startsWith("//") ? null : rebased;
}

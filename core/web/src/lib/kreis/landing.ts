function prefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function parseKreisKnr(
  segment: string | undefined,
  allowed: ReadonlySet<number>,
): number | null {
  if (segment === undefined || !/^[0-9]+$/.test(segment)) {
    return null;
  }
  if (segment.length > 1 && segment.startsWith("0")) {
    return null;
  }
  const n = Number(segment);
  if (!allowed.has(n)) {
    return null;
  }
  return n;
}

export function kreisLandingPath(knr: number, base: string): string {
  return `${prefix(base)}de/kreis/${knr}/`;
}

export function basePrefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

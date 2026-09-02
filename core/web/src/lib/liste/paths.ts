import type { ListType } from "./constants";

function prefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function listHubPath(base: string): string {
  return `${prefix(base)}de/liste/`;
}

export function listPagePath(
  type: ListType,
  page: number,
  base: string,
): string {
  const hub = listHubPath(base);
  if (page < 2) {
    return `${hub}${type}/`;
  }
  return `${hub}${type}/${page}/`;
}

export function parseSeite(raw: string): number | null {
  const n = Number.parseInt(raw, 10);
  if (!Number.isInteger(n) || n < 2) {
    return null;
  }
  return n;
}

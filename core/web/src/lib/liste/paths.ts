import { basePrefix } from "../base-prefix";
import type { ListType } from "./constants";

export function listHubPath(base: string): string {
  return `${basePrefix(base)}de/liste/`;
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

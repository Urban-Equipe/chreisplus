import { listHubPath } from "../liste/paths";
import { serializeFilterPath } from "./parse";
import type { FilterState } from "./state";

export function filterPagePath(state: FilterState, base: string): string {
  const segs = serializeFilterPath(state);
  if (segs.length === 0) {
    return listHubPath(base);
  }
  return `${listHubPath(base)}${segs.join("/")}/`;
}

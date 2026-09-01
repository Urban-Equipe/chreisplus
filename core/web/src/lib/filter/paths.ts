import { listHubPath } from "../liste/paths";
import { serializeFilterPath } from "./parse";
import type { FilterState } from "./state";

export function filterPagePath(state: FilterState, base: string): string {
  const segs = serializeFilterPath(state);
  return `${listHubPath(base)}${segs.join("/")}/`;
}

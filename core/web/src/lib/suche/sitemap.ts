import { basePrefix } from "../base-prefix";
import { canonicalUrl } from "../detail/paths";

export function sucheLocs(base: string, site: string | null): string[] {
  return [canonicalUrl(`${basePrefix(base)}de/suche/`, site)];
}

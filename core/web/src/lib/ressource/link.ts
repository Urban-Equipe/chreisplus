import { slugOf } from "../detail/accessors";
import { entityPath } from "../detail/paths";
import { publicQuelleHref } from "../detail/quelle-href";
import type { JoinedEntity } from "../types";

/**
 * Where a Ressource card goes: the Ressource's own website. Ressourcen have no
 * detail page; `publicQuelleHref` prefers `weblokalisierung`, then
 * `source_url`, then the organisation's website, and drops calendars.
 */
export function ressourceHref(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string | null {
  return publicQuelleHref(entity, byId);
}

/**
 * For places that always need a link (map pins, highlights): the website, or
 * the forwarding page `/de/ressource/{slug}/`, which then shows the title and
 * the description.
 */
export function ressourceLinkOrPage(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
  base: string,
): string {
  return (
    ressourceHref(entity, byId) ?? entityPath("ressource", slugOf(entity), base)
  );
}

/** The host a link goes to, as people read it: `stadt-zuerich.ch`. */
export function shortlink(url: string): string {
  try {
    const host = new URL(url).hostname;
    if (host === "") {
      return url;
    }
    return host.startsWith("www.") ? host.slice("www.".length) : host;
  } catch {
    return url;
  }
}

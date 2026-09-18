import type { JoinedEntity } from "../types";
import { stringField } from "./accessors";
import { resolveRef } from "./related";

function icalQueryIsCalendar(value: string | null): boolean {
  if (value === null) {
    return false;
  }
  const lowered = value.toLowerCase();
  return lowered === "1" || lowered === "true";
}

export function isPublicWebpage(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const path = parsed.pathname.toLowerCase();
    if (path.endsWith(".ics") || path.includes("ical.php")) {
      return false;
    }
    if (icalQueryIsCalendar(parsed.searchParams.get("ical"))) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function candidate(url: string | null): string | null {
  if (url === null || !isPublicWebpage(url)) {
    return null;
  }
  return url;
}

export function publicQuelleHref(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string | null {
  const fromWeb = candidate(stringField(entity, "weblokalisierung"));
  if (fromWeb !== null) {
    return fromWeb;
  }
  const fromSource = candidate(stringField(entity, "source_url"));
  if (fromSource !== null) {
    return fromSource;
  }
  const org =
    resolveRef(entity.organisation_id, byId) ??
    resolveRef(`og_${entity.source}`, byId);
  if (org === null || org.entitaet !== "organisation") {
    return null;
  }
  return candidate(stringField(org, "website"));
}

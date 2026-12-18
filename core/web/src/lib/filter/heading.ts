import { LIST_HEADING } from "../liste/constants";
import type { FilterState } from "./state";

const ZEIT_HEADING = {
  heute: "Heute",
  wochenende: "Dieses Wochenende",
  woche: "Diese Woche",
} as const;

/** Lower-case variants for use mid-sentence in meta descriptions. */
const ZEIT_DESCRIPTION = {
  heute: "heute",
  wochenende: "dieses Wochenende",
  woche: "diese Woche",
} as const;

function categoryPhrase(
  keys: string[],
  labelByKey: Map<string, string>,
): string {
  const labels = keys.map((key) => labelByKey.get(key) ?? key);
  if (labels.length === 0) {
    return "";
  }
  if (labels.length === 1) {
    return labels[0] ?? "";
  }
  if (labels.length === 2) {
    return `${labels[0]} und ${labels[1]}`;
  }
  const head = labels.slice(0, -1).join(", ");
  return `${head} und ${labels[labels.length - 1]}`;
}

function placeParts(
  state: FilterState,
  quartierNameBySlug: Map<string, string>,
): { label: string; mid: "in" | "im"; mixed: "In" | "Im" } | null {
  if (state.kreis !== null) {
    return { label: `Kreis ${state.kreis}`, mid: "im", mixed: "Im" };
  }
  if (state.quartier !== null) {
    const label = quartierNameBySlug.get(state.quartier) ?? state.quartier;
    return { label, mid: "in", mixed: "In" };
  }
  return null;
}

export function filterHeading(
  state: FilterState,
  labelByKey: Map<string, string>,
  quartierNameBySlug: Map<string, string>,
): string {
  const cats = categoryPhrase(state.kategorien, labelByKey);
  const place = placeParts(state, quartierNameBySlug);
  let heading: string;
  if (state.typ !== null) {
    heading = LIST_HEADING[state.typ];
    if (cats.length > 0) {
      heading = `${heading} – ${cats}`;
    }
    if (place !== null) {
      heading = `${heading} ${place.mid} ${place.label}`;
    }
  } else if (cats.length > 0 && place !== null) {
    heading = `${cats} ${place.mid} ${place.label}`;
  } else if (cats.length > 0) {
    heading = cats;
  } else if (place !== null) {
    heading = `${place.mixed} ${place.label}`;
  } else {
    heading = "";
  }
  if (state.zeit !== null && state.typ !== "treffpunkt") {
    heading =
      heading.length === 0
        ? ZEIT_HEADING[state.zeit]
        : `${heading} – ${ZEIT_HEADING[state.zeit]}`;
  }
  return heading;
}

export function filterPageTitle(
  state: FilterState,
  labelByKey: Map<string, string>,
  quartierNameBySlug: Map<string, string>,
): string {
  const heading = filterHeading(state, labelByKey, quartierNameBySlug);
  if (state.page < 2) {
    return heading;
  }
  return `${heading} – Seite ${state.page}`;
}

export function agendaPageTitle(
  state: FilterState,
  labelByKey: Map<string, string>,
  quartierNameBySlug: Map<string, string>,
): string {
  return `${filterHeading(state, labelByKey, quartierNameBySlug)} – Agenda`;
}

/** What a filter page shows, as the subject of its meta description. */
const DESCRIPTION_SUBJECT = {
  aktivitaet: "Aktuelle Aktivitäten und Veranstaltungen",
  treffpunkt: "Treffpunkte und spannende Orte",
  ressource: "Ressourcen zum Mitmachen",
} as const;

const DESCRIPTION_ALL = "Aktivitäten, Treffpunkte und Ressourcen";

const DESCRIPTION_TAIL =
  "Alle Angebote zum Mitmachen in deinem Quartier, gesammelt auf Chreis+.";

/**
 * Search-result description of a list or map filter page: what it shows,
 * where and when, then one line about the site.
 */
export function filterMetaDescription(
  state: FilterState,
  labelByKey: Map<string, string>,
  quartierNameBySlug: Map<string, string>,
  view: "liste" | "karte" = "liste",
): string {
  const cats = categoryPhrase(state.kategorien, labelByKey);
  const place = placeParts(state, quartierNameBySlug);
  let core =
    state.typ === null ? DESCRIPTION_ALL : DESCRIPTION_SUBJECT[state.typ];
  if (cats.length > 0) {
    core = `${core} rund um ${cats}`;
  }
  core =
    place === null
      ? `${core} in ganz Zürich`
      : `${core} ${place.mid} ${place.label}`;
  if (state.zeit !== null && state.typ !== "treffpunkt") {
    core = `${core}, ${ZEIT_DESCRIPTION[state.zeit]}`;
  }
  if (view === "karte") {
    core = `${core}, auf der Karte`;
  }
  if (state.page >= 2) {
    core = `${core} – Seite ${state.page}`;
  }
  return `${core}. ${DESCRIPTION_TAIL}`;
}

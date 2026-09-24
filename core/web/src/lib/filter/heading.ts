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
    const label =
      quartierNameBySlug.get(state.quartier) ?? state.quartier;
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
  if (
    state.zeit !== null &&
    (state.typ !== "treffpunkt" || state.kreis !== null)
  ) {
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

function withPageSuffix(sentence: string, page: number): string {
  if (page < 2) {
    return sentence;
  }
  return `${sentence.slice(0, -1)}, Seite ${page}.`;
}

export function filterMetaDescription(
  state: FilterState,
  labelByKey: Map<string, string>,
  quartierNameBySlug: Map<string, string>,
): string {
  const cats = categoryPhrase(state.kategorien, labelByKey);
  const place = placeParts(state, quartierNameBySlug);
  let core: string;
  if (state.typ !== null) {
    core = `Liste der ${LIST_HEADING[state.typ]}`;
    if (cats.length > 0) {
      core = `${core}, ${cats}`;
    }
    if (place !== null) {
      core = `${core} ${place.mid} ${place.label}`;
    }
  } else if (cats.length > 0) {
    core =
      place !== null
        ? `Liste, ${cats} ${place.mid} ${place.label}`
        : `Liste, ${cats}`;
  } else if (place !== null) {
    core = `Liste ${place.mid} ${place.label}`;
  } else {
    core = "Liste";
  }
  if (state.zeit !== null && state.typ !== "treffpunkt") {
    core = `${core}, ${ZEIT_DESCRIPTION[state.zeit]}`;
  }
  return withPageSuffix(`${core}.`, state.page);
}

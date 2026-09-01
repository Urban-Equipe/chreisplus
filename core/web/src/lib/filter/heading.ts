import { LIST_HEADING } from "../liste/constants";
import type { FilterState } from "./state";

function categoryPhrase(keys: string[], labelByKey: Map<string, string>): string {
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

export function filterHeading(
  state: FilterState,
  labelByKey: Map<string, string>,
  quartierNameBySlug: Map<string, string>,
): string {
  const cats = categoryPhrase(state.kategorien, labelByKey);
  const place =
    state.quartier === null ? "" : (quartierNameBySlug.get(state.quartier) ?? state.quartier);
  if (state.typ !== null) {
    let out = LIST_HEADING[state.typ];
    if (cats.length > 0) {
      out = `${out} – ${cats}`;
    }
    if (place.length > 0) {
      out = `${out} in ${place}`;
    }
    return out;
  }
  if (cats.length > 0 && place.length > 0) {
    return `${cats} in ${place}`;
  }
  if (cats.length > 0) {
    return cats;
  }
  return `In ${place}`;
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
  const place =
    state.quartier === null ? "" : (quartierNameBySlug.get(state.quartier) ?? state.quartier);
  if (state.typ !== null && cats.length === 0 && place.length === 0) {
    const base = `Liste der ${LIST_HEADING[state.typ]}.`;
    return withPageSuffix(base, state.page);
  }
  if (state.typ !== null) {
    const typeWord = LIST_HEADING[state.typ];
    let core = `Liste der ${typeWord}`;
    if (cats.length > 0 && place.length > 0) {
      core = `${core}, ${cats} in ${place}`;
    } else if (cats.length > 0) {
      core = `${core}, ${cats}`;
    } else {
      core = `${core} in ${place}`;
    }
    return withPageSuffix(`${core}.`, state.page);
  }
  let core = "Liste";
  if (cats.length > 0 && place.length > 0) {
    core = `Liste, ${cats} in ${place}`;
  } else if (cats.length > 0) {
    core = `Liste, ${cats}`;
  } else {
    core = `Liste in ${place}`;
  }
  return withPageSuffix(`${core}.`, state.page);
}

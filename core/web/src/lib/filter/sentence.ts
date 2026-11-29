import { Temporal } from "@js-temporal/polyfill";

import { LIST_HEADING, type ListType, TYPE_LABEL } from "../liste/constants";
import type { ZeitFacette } from "../zeit/windows";
import type { FilterState } from "./state";

export type SentencePart =
  | { kind: "text"; text: string }
  | {
      kind: "value";
      text: string;
      section: "ort" | "datum" | "kategorie";
      ariaLabel: string;
    };

/** `ressourcen`: the sectioned Ressourcen page, which filters by Ort only. */
export type SentenceMount = "karte" | "agenda" | "ressourcen";

export type FilterSentenceArgs = {
  state: FilterState;
  mount: SentenceMount;
  count: number | null;
  von: string | null;
  today: string;
  satzByKey: Map<string, string>;
  quartierNameBySlug: Map<string, string>;
  kreisByQuartierSlug?: Map<string, number>;
};

const WEEKDAY_ABBREV = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"] as const;

const ZEIT_TAIL: Record<ZeitFacette, string> = {
  woche: " diese Woche",
  heute: " heute",
  wochenende: " dieses Wochenende",
};

function plainDate(iso: string): Temporal.PlainDate {
  return Temporal.PlainDate.from(iso);
}

function nextSaturdayStrictlyAfter(
  today: Temporal.PlainDate,
): Temporal.PlainDate {
  let d = today.add({ days: 1 });
  while (d.dayOfWeek !== 6) {
    d = d.add({ days: 1 });
  }
  return d;
}

function formatAgendaDateValue(
  von: string | null,
  today: string,
): { text: string; ariaLabel: string } {
  const todayDate = plainDate(today);
  if (von === null || von === today) {
    return { text: "heute", ariaLabel: "Datum ändern: ab heute" };
  }
  const vonDate = plainDate(von);
  const tomorrow = todayDate.add({ days: 1 });
  if (Temporal.PlainDate.compare(vonDate, tomorrow) === 0) {
    return { text: "morgen", ariaLabel: "Datum ändern: ab morgen" };
  }
  const weekendSaturday = nextSaturdayStrictlyAfter(todayDate);
  if (Temporal.PlainDate.compare(vonDate, weekendSaturday) === 0) {
    const text = `Samstag, ${vonDate.day}.${vonDate.month}.`;
    return { text, ariaLabel: `Datum ändern: ab ${text}` };
  }
  const abbrev = WEEKDAY_ABBREV[vonDate.dayOfWeek - 1];
  const text = `${abbrev}, ${vonDate.day}.${vonDate.month}.`;
  return { text, ariaLabel: `Datum ändern: ab ${text}` };
}

function countPrefix(
  typ: ListType | null,
  count: number,
  mount: "karte" | "agenda",
): string {
  if (mount === "agenda") {
    if (typ === null) {
      return "Einträge";
    }
    return LIST_HEADING[typ];
  }
  if (count === 0) {
    if (typ === null) {
      return "Keine Einträge ";
    }
    if (typ === "treffpunkt") {
      return "Keine Treffpunkte ";
    }
    if (typ === "aktivitaet") {
      return "Keine Aktivitäten ";
    }
    return `Keine ${LIST_HEADING[typ]} `;
  }
  if (typ === null) {
    return count === 1 ? "1 Eintrag " : `${count} Einträge `;
  }
  const noun = count === 1 ? TYPE_LABEL[typ] : LIST_HEADING[typ];
  return `${count} ${noun} `;
}

function placeValue(
  state: FilterState,
  quartierNameBySlug: Map<string, string>,
  kreisByQuartierSlug: Map<string, number>,
): { mid: "im" | "in"; text: string; ariaLabel: string } {
  if (state.kreis !== null) {
    const text = `Kreis ${state.kreis}`;
    return { mid: "im", text, ariaLabel: `Ort ändern: ${text}` };
  }
  if (state.quartier !== null) {
    const text = quartierNameBySlug.get(state.quartier) ?? state.quartier;
    const kreis = kreisByQuartierSlug.get(state.quartier);
    const ariaLabel =
      kreis !== undefined
        ? `Ort ändern: ${text}, Kreis ${kreis}`
        : `Ort ändern: ${text}`;
    return { mid: "in", text, ariaLabel };
  }
  return {
    mid: "in",
    text: "ganz Zürich",
    ariaLabel: "Ort ändern: ganz Zürich",
  };
}

function categoryPreposition(satz: string, labelDe: string): string {
  if (satz.endsWith(labelDe)) {
    return satz.slice(0, -labelDe.length);
  }
  return "";
}

function categoryParts(
  keys: string[],
  satzByKey: Map<string, string>,
  labelByKey: Map<string, string>,
): SentencePart[] {
  if (keys.length === 0) {
    return [
      { kind: "text", text: " zu " },
      {
        kind: "value",
        text: "allen Themen",
        section: "kategorie",
        ariaLabel: "Kategorie ändern: alle Themen",
      },
    ];
  }
  if (keys.length === 1) {
    const key = keys[0];
    if (key === undefined) {
      return categoryParts([], satzByKey, labelByKey);
    }
    const label = labelByKey.get(key) ?? key;
    const satz = satzByKey.get(key) ?? `zum ${label}`;
    const tail = categoryPreposition(satz, label);
    const prep = tail.startsWith(" ") ? tail : ` ${tail}`;
    return [
      { kind: "text", text: prep },
      {
        kind: "value",
        text: label,
        section: "kategorie",
        ariaLabel: `Kategorie ändern: ${label}`,
      },
    ];
  }
  const n = keys.length;
  return [
    { kind: "text", text: " zu " },
    {
      kind: "value",
      text: `${n} Themen`,
      section: "kategorie",
      ariaLabel: `Kategorie ändern: ${n} Themen`,
    },
  ];
}

function labelByKeyFromSatz(
  satzByKey: Map<string, string>,
): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, satz] of satzByKey) {
    if (satz.startsWith("zum ")) {
      out.set(key, satz.slice("zum ".length));
    }
  }
  return out;
}

export function filterSentence(args: FilterSentenceArgs): SentencePart[] {
  const {
    state,
    mount,
    count,
    von,
    today,
    satzByKey,
    quartierNameBySlug,
    kreisByQuartierSlug = new Map(),
  } = args;

  const labelByKey = labelByKeyFromSatz(satzByKey);
  for (const [key, satz] of satzByKey) {
    if (!labelByKey.has(key) && satz.startsWith("zum ")) {
      labelByKey.set(key, satz.slice("zum ".length));
    }
  }

  const parts: SentencePart[] = [];

  const place = placeValue(state, quartierNameBySlug, kreisByQuartierSlug);
  if (mount === "ressourcen") {
    return ressourcenSentence(state, place, satzByKey, labelByKey);
  }
  const head =
    mount === "karte"
      ? `${countPrefix(state.typ, count ?? 0, mount)}${place.mid} `
      : `${countPrefix(state.typ, 0, mount)} ${place.mid} `;
  parts.push({ kind: "text", text: head });
  parts.push({
    kind: "value",
    text: place.text,
    section: "ort",
    ariaLabel: place.ariaLabel,
  });

  if (mount === "agenda") {
    const date = formatAgendaDateValue(von, today);
    parts.push({ kind: "text", text: " ab " });
    parts.push({
      kind: "value",
      text: date.text,
      section: "datum",
      ariaLabel: date.ariaLabel,
    });
  }

  parts.push(...categoryParts(state.kategorien, satzByKey, labelByKey));

  if (mount === "karte" && state.zeit !== null) {
    parts.push({ kind: "text", text: ZEIT_TAIL[state.zeit] });
  }

  return parts;
}

/**
 * "Ressourcen in [ganz Zürich]": no count, since the page has no single number.
 * The page filters by Ort only; an old category URL still names its category,
 * as plain text because the Filter-Blatt has no category section there.
 */
function ressourcenSentence(
  state: FilterState,
  place: { mid: "im" | "in"; text: string; ariaLabel: string },
  satzByKey: Map<string, string>,
  labelByKey: Map<string, string>,
): SentencePart[] {
  const parts: SentencePart[] = [
    { kind: "text", text: `${LIST_HEADING.ressource} ${place.mid} ` },
    {
      kind: "value",
      text: place.text,
      section: "ort",
      ariaLabel: place.ariaLabel,
    },
  ];
  if (state.kategorien.length > 0) {
    const text = categoryParts(state.kategorien, satzByKey, labelByKey)
      .map((part) => part.text)
      .join("");
    parts.push({ kind: "text", text });
  }
  return parts;
}

export function filterSummary(args: FilterSentenceArgs): string {
  const { state, mount, quartierNameBySlug, satzByKey } = args;
  const labels = labelByKeyFromSatz(satzByKey);

  const pieces: string[] = [
    mount === "karte"
      ? "Karte"
      : mount === "agenda"
        ? "Agenda"
        : LIST_HEADING.ressource,
  ];
  if (state.kreis !== null) {
    pieces.push(`Kreis ${state.kreis}`);
  }
  if (state.quartier !== null) {
    const name = quartierNameBySlug.get(state.quartier) ?? state.quartier;
    pieces.push(name);
  }
  for (const key of state.kategorien) {
    pieces.push(labels.get(key) ?? key);
  }
  return pieces.join(" | ");
}

export function activeFilterCount(
  state: FilterState,
  von: string | null,
): number {
  let n = 0;
  if (state.kreis !== null || state.quartier !== null) {
    n += 1;
  }
  if (state.kategorien.length > 0) {
    n += 1;
  }
  if (state.zeit !== null) {
    n += 1;
  }
  if (von !== null && von.length > 0) {
    n += 1;
  }
  return n;
}

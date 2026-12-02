import { basePrefix } from "../base-prefix";
import { slugOf } from "../detail/accessors";
import { canonicalUrl, entityPath, type RoutedType } from "../detail/paths";
import { indexById } from "../detail/related";
import { kreisNumbers, type QuartierDef } from "../export/load-config";
import { slugifyQuartier } from "../export/slug";
import { applyFilter } from "../filter/apply";
import type { FilterState } from "../filter/state";
import { effectiveQuartier } from "../geo/effective";
import type { JoinedEntity } from "../types";
import { type AgendaRow, agendaRows, partitionAgendaRows } from "../zeit/rows";
import { remainingWindow, windowFor } from "../zeit/windows";

/** Unfinished start line. The visitor completes it by choosing a Kreis. */
export const CITY_START_NAME = "Was läuft im";

/** Kreis choice that leads back to the whole city on the start page. */
export const ALLE_KREISE_VALUE = "alle";
export const ALLE_KREISE_LABEL = "Alle Kreise";

const ZURICH_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Zurich",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function zurichDayKey(instant: Date): string {
  return ZURICH_DAY.format(instant);
}

export type KreisActivityGroups = {
  todayKey: string;
  today: AgendaRow[];
  laterDays: { dayKey: string; rows: AgendaRow[] }[];
};

export function parseKreisKnr(
  segment: string | undefined,
  allowed: ReadonlySet<number>,
): number | null {
  if (segment === undefined || !/^[0-9]+$/.test(segment)) {
    return null;
  }
  if (segment.length > 1 && segment.startsWith("0")) {
    return null;
  }
  const n = Number(segment);
  if (!allowed.has(n)) {
    return null;
  }
  return n;
}

export function kreisLandingPath(knr: number, base: string): string {
  return `${basePrefix(base)}de/kreis/${knr}/`;
}

export function kreisQuartierNames(
  knr: number,
  quartiere: readonly QuartierDef[],
): string[] {
  return quartiere
    .filter((quartier) => quartier.kreis === knr)
    .map((quartier) => quartier.name)
    .sort((left, right) => left.localeCompare(right, "de"));
}

export function kreisChoiceLabel(
  knr: number,
  quartiere: readonly QuartierDef[],
): string {
  const names = kreisQuartierNames(knr, quartiere);
  if (names.length === 0) {
    return `Kreis ${knr}`;
  }
  return `Kreis ${knr} | ${names.join(", ")}`;
}

export function kreisQueryTarget(
  value: string | null,
  allowed: ReadonlySet<number>,
  base: string,
): string | null {
  if (value === null) {
    return null;
  }
  if (value === ALLE_KREISE_VALUE) {
    return startPath(base);
  }
  const knr = parseKreisKnr(value, allowed);
  if (knr === null) {
    return null;
  }
  return kreisLandingPath(knr, base);
}

export function treffpunktSampleRank(
  buildInstant: Date,
  scope: number | string,
  slug: string,
): number {
  const text = `${buildInstant.toISOString()}\n${scope}\n${slug}`;
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function typedState(
  typ: "aktivitaet" | "treffpunkt",
  kreis: number | null,
): FilterState {
  return {
    typ,
    kategorien: [],
    quartier: null,
    kreis,
    zeit: null,
    page: 1,
  };
}

export function kreisActivityState(knr: number): FilterState {
  return typedState("aktivitaet", knr);
}

export function cityActivityState(): FilterState {
  return typedState("aktivitaet", null);
}

export function kreisHeaderState(knr: number): FilterState {
  return mapAreaState(knr);
}

/** Karte of every Aktivität, Ressource, and Treffpunkt, optionally in one Kreis. */
export function mapAreaState(kreis: number | null): FilterState {
  return {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis,
    zeit: null,
    page: 1,
  };
}

export function selectMapEntities(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  kreis: number | null;
  now: Date;
}): JoinedEntity[] {
  return applyFilter(input.entities, mapAreaState(input.kreis), input.byId, {
    mount: "karte",
    now: input.now,
    quartiere: input.quartiere,
  });
}

function kreisMembers(
  entities: JoinedEntity[],
  byId: Map<string, JoinedEntity>,
  quartiere: QuartierDef[],
  knr: number,
): JoinedEntity[] {
  const slugs = new Set(
    quartiere
      .filter((quartier) => quartier.kreis === knr)
      .map((quartier) => quartier.slug),
  );
  return entities.filter((entity) => {
    if (entity.entitaet !== "treffpunkt" && entity.entitaet !== "aktivitaet") {
      return false;
    }
    const name = effectiveQuartier(entity, byId);
    if (name === null) {
      return false;
    }
    return slugs.has(slugifyQuartier(name));
  });
}

function selectPlaces(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  kreis: number | null;
  scope: number | string;
  now: Date;
  buildInstant: Date;
}): JoinedEntity[] {
  const hits = applyFilter(
    input.entities,
    typedState("treffpunkt", input.kreis),
    input.byId,
    {
      mount: "liste",
      now: input.now,
      quartiere: input.quartiere,
    },
  );
  return [...hits]
    .sort((left, right) => {
      const diff =
        treffpunktSampleRank(input.buildInstant, input.scope, slugOf(left)) -
        treffpunktSampleRank(input.buildInstant, input.scope, slugOf(right));
      if (diff !== 0) {
        return diff;
      }
      return slugOf(left).localeCompare(slugOf(right));
    })
    .slice(0, 6);
}

export function selectKreisPlaces(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  knr: number;
  now: Date;
  buildInstant: Date;
}): JoinedEntity[] {
  return selectPlaces({
    ...input,
    kreis: input.knr,
    scope: input.knr,
  });
}

export function selectCityPlaces(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  now: Date;
  buildInstant: Date;
}): JoinedEntity[] {
  return selectPlaces({
    ...input,
    kreis: null,
    scope: "stadt",
  });
}

function selectActivities(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  kreis: number | null;
  now: Date;
}): KreisActivityGroups {
  const filtered = applyFilter(
    input.entities,
    typedState("aktivitaet", input.kreis),
    input.byId,
    {
      mount: "agenda",
      now: input.now,
      cutPast: false,
      quartiere: input.quartiere,
    },
  );
  const cal = windowFor({ zeit: null, mount: "agenda", now: input.now });
  if (cal === null) {
    throw new Error("Agenda window required");
  }
  const remaining = remainingWindow(cal, input.now);
  const rows = partitionAgendaRows(
    agendaRows(filtered, cal),
    remaining,
    input.now,
    cal,
  ).remaining;
  const todayKey = zurichDayKey(input.now);
  const todayCount = rows.filter((row) => row.dayKey === todayKey).length;
  const take = Math.max(todayCount, Math.min(9, rows.length));
  const shown = rows.slice(0, take);
  const today = shown.filter((row) => row.dayKey === todayKey);
  const later = new Map<string, AgendaRow[]>();
  for (const row of shown) {
    if (row.dayKey === todayKey) {
      continue;
    }
    const group = later.get(row.dayKey);
    if (group === undefined) {
      later.set(row.dayKey, [row]);
    } else {
      group.push(row);
    }
  }
  return {
    todayKey,
    today,
    laterDays: [...later].map(([dayKey, dayRows]) => ({
      dayKey,
      rows: dayRows,
    })),
  };
}

export function selectKreisActivities(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  knr: number;
  now: Date;
}): KreisActivityGroups {
  return selectActivities({ ...input, kreis: input.knr });
}

export function selectCityActivities(input: {
  entities: JoinedEntity[];
  byId: Map<string, JoinedEntity>;
  quartiere: QuartierDef[];
  now: Date;
}): KreisActivityGroups {
  return selectActivities({ ...input, kreis: null });
}

export type KreisLanding = {
  activities: KreisActivityGroups;
  places: JoinedEntity[];
  indexable: boolean;
};

export function kreisLanding(input: {
  entities: JoinedEntity[];
  quartiere: QuartierDef[];
  knr: number;
  now: Date;
  buildInstant: Date;
}): KreisLanding {
  const byId = indexById(input.entities);
  const activities = selectKreisActivities({ ...input, byId });
  const places = selectKreisPlaces({ ...input, byId });
  return {
    activities,
    places,
    indexable:
      kreisMembers(input.entities, byId, input.quartiere, input.knr).length > 0,
  };
}

export type CityLanding = {
  activities: KreisActivityGroups;
  places: JoinedEntity[];
};

export function startPath(base: string): string {
  return `${basePrefix(base)}de/`;
}

export function cityLanding(input: {
  entities: JoinedEntity[];
  quartiere: QuartierDef[];
  now: Date;
  buildInstant: Date;
}): CityLanding {
  const byId = indexById(input.entities);
  return {
    activities: selectCityActivities({ ...input, byId }),
    places: selectCityPlaces({ ...input, byId }),
  };
}

function collectionJsonLd(input: {
  name: string;
  path: string;
  activities: KreisActivityGroups;
  places: JoinedEntity[];
  base: string;
  site: string | null;
}): Record<string, unknown> | null {
  const cards = [
    ...input.activities.today.map((row) => row.entity),
    ...input.activities.laterDays.flatMap((day) =>
      day.rows.map((row) => row.entity),
    ),
    ...input.places,
  ];
  if (cards.length === 0) {
    return null;
  }
  const id = canonicalUrl(input.path, input.site);
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": id,
    url: id,
    name: input.name,
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: cards.length,
      itemListElement: cards.map((entity, index) => ({
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@id": canonicalUrl(
            entityPath(
              entity.entitaet as RoutedType,
              slugOf(entity),
              input.base,
            ),
            input.site,
          ),
        },
      })),
    },
  };
}

export function kreisLandingJsonLd(input: {
  knr: number;
  landing: KreisLanding;
  base: string;
  site: string | null;
}): Record<string, unknown> | null {
  return collectionJsonLd({
    name: `Kreis ${input.knr}`,
    path: kreisLandingPath(input.knr, input.base),
    activities: input.landing.activities,
    places: input.landing.places,
    base: input.base,
    site: input.site,
  });
}

export function cityLandingJsonLd(input: {
  landing: CityLanding;
  base: string;
  site: string | null;
  name?: string;
}): Record<string, unknown> | null {
  return collectionJsonLd({
    name: input.name ?? CITY_START_NAME,
    path: startPath(input.base),
    activities: input.landing.activities,
    places: input.landing.places,
    base: input.base,
    site: input.site,
  });
}

export function kreisLandingLocs(
  entities: JoinedEntity[],
  base: string,
  site: string | null,
  quartiere: QuartierDef[],
): string[] {
  const byId = indexById(entities);
  return kreisNumbers(quartiere)
    .filter((knr) => kreisMembers(entities, byId, quartiere, knr).length > 0)
    .map((knr) => canonicalUrl(kreisLandingPath(knr, base), site));
}

import {
  beschreibungDe,
  slugOf,
  stringField,
  titelDe,
} from "../detail/accessors";
import {
  capBeschreibung,
  formatWallClock,
  quelleLinkText,
} from "../detail/format";
import { entityPath } from "../detail/paths";
import { indexById, resolveRef } from "../detail/related";
import { toggleKategorie } from "../filter/hrefs";
import { filterPagePath } from "../filter/paths";
import type { FilterState } from "../filter/state";
import type { JoinedEntity } from "../types";
import { type ListType, TYPE_LABEL } from "./constants";

export type PlaceView =
  | { kind: "treffpunkt"; href: string; label: string }
  | { kind: "address"; adresse: string | null; quartier: string | null }
  | { kind: "web"; url: string }
  | { kind: "org"; name: string };

export type CardCategory = { key: string; label: string; href: string | null };

export type CardModel = {
  typeLabel: string;
  title: string;
  href: string;
  beschreibung: string | null;
  categories: CardCategory[];
  quelleHref: string | null;
  quelleText: string | null;
  place: PlaceView | null;
  times: { iso: string; visible: string }[];
  wiederholung: string | null;
};

function resolveTreffpunkt(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
  base: string,
): PlaceView | null {
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  if (treffpunkt === null || treffpunkt.entitaet !== "treffpunkt") {
    return null;
  }
  return {
    kind: "treffpunkt",
    href: entityPath("treffpunkt", slugOf(treffpunkt), base),
    label: titelDe(treffpunkt),
  };
}

function placeFor(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
  base: string,
): PlaceView | null {
  const type = entity.entitaet as ListType;

  if (type === "treffpunkt") {
    const adresse = stringField(entity, "adresse");
    const quartier = stringField(entity, "quartier");
    if (adresse === null && quartier === null) {
      return null;
    }
    return { kind: "address", adresse, quartier };
  }

  if (type === "ressource") {
    return resolveTreffpunkt(entity, byId, base);
  }

  // aktivitaet — first match
  const viaTreffpunkt = resolveTreffpunkt(entity, byId, base);
  if (viaTreffpunkt !== null) {
    return viaTreffpunkt;
  }
  const adresse = stringField(entity, "adresse");
  const quartier = stringField(entity, "quartier");
  if (adresse !== null || quartier !== null) {
    return { kind: "address", adresse, quartier };
  }
  const weblokalisierung = stringField(entity, "weblokalisierung");
  if (weblokalisierung !== null) {
    return { kind: "web", url: weblokalisierung };
  }
  const org = resolveRef(entity.organisation_id, byId);
  const orgName = org !== null ? stringField(org, "name") : null;
  if (orgName !== null) {
    return { kind: "org", name: orgName };
  }
  return null;
}

function timesFor(entity: JoinedEntity): { iso: string; visible: string }[] {
  const times: { iso: string; visible: string }[] = [];
  for (const key of ["start", "ende"] as const) {
    const iso = stringField(entity, key);
    if (iso === null) {
      continue;
    }
    const visible = formatWallClock(iso);
    if (visible.length === 0) {
      continue;
    }
    times.push({ iso, visible });
  }
  return times;
}

export function cardModel(
  entity: JoinedEntity,
  entities: JoinedEntity[],
  labelByKey: Map<string, string>,
  base: string,
  filter: FilterState | null = null,
): CardModel {
  const type = entity.entitaet as ListType;
  const byId = indexById(entities);
  const rawBeschreibung = beschreibungDe(entity);
  const sourceUrl = stringField(entity, "source_url");
  const raw = entity.kategorien;
  const keys = Array.isArray(raw)
    ? raw.filter((k): k is string => typeof k === "string")
    : [];
  const categories: CardCategory[] = keys.map((key) => {
    const label = labelByKey.get(key) ?? key;
    if (
      !labelByKey.has(key) ||
      (filter !== null && filter.kategorien.includes(key))
    ) {
      return { key, label, href: null };
    }
    if (filter !== null) {
      const next = toggleKategorie(filter, key);
      return { key, label, href: filterPagePath(next, base) };
    }
    return {
      key,
      label,
      href: filterPagePath(
        { typ: type, kategorien: [key], quartier: null, zeit: null, page: 1 },
        base,
      ),
    };
  });

  return {
    typeLabel: TYPE_LABEL[type],
    title: titelDe(entity),
    href: entityPath(type, slugOf(entity), base),
    beschreibung:
      rawBeschreibung === null ? null : capBeschreibung(rawBeschreibung),
    categories,
    quelleHref: sourceUrl,
    quelleText: sourceUrl === null ? null : quelleLinkText(sourceUrl),
    place: placeFor(entity, byId, base),
    times: timesFor(entity),
    wiederholung: stringField(entity, "wiederholung"),
  };
}

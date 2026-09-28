import { slugOf } from "../detail/accessors";
import { indexById } from "../detail/related";
import type { QuartierDef } from "../export/load-config";
import { slugifyQuartier } from "../export/slug";
import { effectiveQuartier } from "../geo/effective";
import { treffpunktSampleRank } from "../kreis/landing";
import { isQuelleOff, type QuellenAktivSnapshot } from "../quellen/aktiv";
import type { JoinedEntity } from "../types";
import { occurrences } from "../zeit/occurrences";
import { openRemainingWindow, type TimeWindow } from "../zeit/windows";
import type { HervorhebungConfig } from "./config";
import {
  hasOwnHighlightImage,
  type HighlightChoice,
  type HighlightLabel,
  TIPP,
  ZUFALLSTREFFER,
} from "./model";
import type { HervorhebungenSnapshot } from "./snapshot";

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * HOUR_MS;

const HIGHLIGHT_TYPES = new Set(["treffpunkt", "aktivitaet", "ressource"]);

export type HighlightScope = "stadt" | number;

export function highlightWindow(now: Date, zyklusStunden: number): number {
  return Math.floor(now.getTime() / (zyklusStunden * HOUR_MS));
}

export function highlightRank(
  buildInstant: Date,
  scope: HighlightScope,
  slug: string,
  window: number,
): number {
  return treffpunktSampleRank(buildInstant, scope, `${slug}\n${window}`);
}

function inScope(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
  quartiere: QuartierDef[],
  scope: HighlightScope,
): boolean {
  if (scope === "stadt") {
    return true;
  }
  const name = effectiveQuartier(entity, byId);
  if (name === null) {
    return false;
  }
  const slug = slugifyQuartier(name);
  return quartiere.some(
    (quartier) => quartier.kreis === scope && quartier.slug === slug,
  );
}

function activityEligible(
  entity: JoinedEntity,
  now: Date,
  vorlaufTage: number,
): boolean {
  const lead: TimeWindow = {
    start: now,
    end: new Date(now.getTime() + vorlaufTage * DAY_MS),
  };
  if (occurrences(entity, lead).length > 0) {
    return true;
  }
  const rule = entity.wiederholung;
  if (typeof rule !== "string" || rule.trim() === "") {
    return false;
  }
  return occurrences(entity, openRemainingWindow(now)).length > 0;
}

function eligible(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
  input: {
    quartiere: QuartierDef[];
    scope: HighlightScope;
    now: Date;
    config: HervorhebungConfig;
    quellenAktiv: QuellenAktivSnapshot | null;
  },
): boolean {
  if (!HIGHLIGHT_TYPES.has(entity.entitaet)) {
    return false;
  }
  if (isQuelleOff(input.quellenAktiv, entity.source)) {
    return false;
  }
  if (!inScope(entity, byId, input.quartiere, input.scope)) {
    return false;
  }
  if (entity.entitaet === "aktivitaet") {
    return activityEligible(
      entity,
      input.now,
      input.config.aktivitaetVorlaufTage,
    );
  }
  return true;
}

export type HighlightQuery = {
  entities: JoinedEntity[];
  quartiere: QuartierDef[];
  scope: HighlightScope;
  now: Date;
  buildInstant: Date;
  config: HervorhebungConfig;
  quellenAktiv: QuellenAktivSnapshot | null;
  hervorhebungen?: HervorhebungenSnapshot | null;
};

export function rotationIntervalMs(
  config: HervorhebungConfig,
  tipCount: number,
  freeSlots: number,
): number {
  if (freeSlots < 1 || tipCount <= freeSlots) {
    throw new Error("rotation interval is only defined for a waiting list");
  }
  const groups = Math.ceil(tipCount / freeSlots);
  const raw = (config.zyklusStunden * HOUR_MS) / groups;
  return Math.max(raw, config.intervallMinMinuten * MINUTE_MS);
}

function mod(value: number, size: number): number {
  return ((value % size) + size) % size;
}

function byRank(
  rank: (entity: JoinedEntity) => number,
): (left: JoinedEntity, right: JoinedEntity) => number {
  return (left, right) => {
    const diff = rank(left) - rank(right);
    if (diff !== 0) {
      return diff;
    }
    return slugOf(left).localeCompare(slugOf(right));
  };
}

function stillRunning(entity: JoinedEntity, now: Date): boolean {
  if (entity.entitaet !== "aktivitaet") {
    return true;
  }
  return occurrences(entity, openRemainingWindow(now)).length > 0;
}

function tipLive(
  row: HervorhebungenSnapshot["eintraege"][number],
  now: Date,
): boolean {
  if (row.sichtbarAb === null || row.gueltigBis === null) {
    return false;
  }
  const time = now.getTime();
  return row.sichtbarAb.getTime() <= time && time < row.gueltigBis.getTime();
}

function pinLive(
  row: HervorhebungenSnapshot["eintraege"][number],
  now: Date,
): boolean {
  const time = now.getTime();
  if (row.sichtbarAb !== null && row.sichtbarAb.getTime() > time) {
    return false;
  }
  if (row.gueltigBis !== null && row.gueltigBis.getTime() <= time) {
    return false;
  }
  return true;
}

function labeled(
  entities: JoinedEntity[],
  label: HighlightLabel,
): HighlightChoice[] {
  return entities.map((entity) => ({ entity, label }));
}

export function selectBanner(input: HighlightQuery): HighlightChoice[] {
  const byId = indexById(input.entities);
  const rows = input.hervorhebungen?.eintraege ?? [];
  const matched = rows.flatMap((row) => {
    const entity = byId.get(row.entityId);
    if (entity === undefined || entity.entitaet !== row.entityTyp) {
      return [];
    }
    if (isQuelleOff(input.quellenAktiv, entity.source)) {
      return [];
    }
    if (!inScope(entity, byId, input.quartiere, input.scope)) {
      return [];
    }
    if (!stillRunning(entity, input.now)) {
      return [];
    }
    return [{ row, entity }];
  });
  const stable = byRank((entity) =>
    treffpunktSampleRank(input.buildInstant, input.scope, slugOf(entity)),
  );
  const fixed = matched
    .filter(
      (item) => item.row.status === "fixiert" && pinLive(item.row, input.now),
    )
    .map((item) => item.entity)
    .sort(stable);
  const tips = matched
    .filter(
      (item) => item.row.status === "tipp" && tipLive(item.row, input.now),
    )
    .map((item) => item.entity)
    .sort(stable);
  const blocked = new Set(
    matched
      .filter((item) => item.row.status === "gesperrt")
      .map((item) => item.entity.id),
  );
  const shownFixed = fixed.slice(0, input.config.plaetze);
  const free = input.config.plaetze - shownFixed.length;
  let shownTips: JoinedEntity[] = [];
  if (free > 0 && tips.length <= free) {
    shownTips = tips;
  } else if (free > 0) {
    const interval = rotationIntervalMs(input.config, tips.length, free);
    const window = Math.floor(input.now.getTime() / interval);
    const start = mod(window * free, tips.length);
    shownTips = Array.from({ length: free }, (_, index) => {
      const entity = tips[mod(start + index, tips.length)];
      if (entity === undefined) {
        throw new Error("highlight window missed a tip");
      }
      return entity;
    });
  }
  const exclude = new Set<string>([
    ...fixed.map((entity) => entity.id),
    ...tips.map((entity) => entity.id),
    ...blocked,
  ]);
  const cycle = highlightWindow(input.now, input.config.zyklusStunden);
  const randomCount =
    input.config.plaetze - shownFixed.length - shownTips.length;
  const random = input.entities
    .filter(
      (entity) =>
        eligible(entity, byId, input) &&
        !exclude.has(entity.id) &&
        hasOwnHighlightImage(entity),
    )
    .sort(
      byRank((entity) =>
        highlightRank(input.buildInstant, input.scope, slugOf(entity), cycle),
      ),
    )
    .slice(0, Math.max(0, randomCount));
  return [
    ...labeled(shownFixed, TIPP),
    ...labeled(shownTips, TIPP),
    ...labeled(random, ZUFALLSTREFFER),
  ];
}

export function selectHighlights(input: HighlightQuery): JoinedEntity[] {
  return selectBanner(input).map((choice) => choice.entity);
}

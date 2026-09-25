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

const HOUR_MS = 3_600_000;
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

export function selectHighlights(input: {
  entities: JoinedEntity[];
  quartiere: QuartierDef[];
  scope: HighlightScope;
  now: Date;
  buildInstant: Date;
  config: HervorhebungConfig;
  quellenAktiv: QuellenAktivSnapshot | null;
}): JoinedEntity[] {
  const byId = indexById(input.entities);
  const window = highlightWindow(input.now, input.config.zyklusStunden);
  return input.entities
    .filter((entity) => eligible(entity, byId, input))
    .sort((left, right) => {
      const diff =
        highlightRank(input.buildInstant, input.scope, slugOf(left), window) -
        highlightRank(input.buildInstant, input.scope, slugOf(right), window);
      if (diff !== 0) {
        return diff;
      }
      return slugOf(left).localeCompare(slugOf(right));
    })
    .slice(0, input.config.plaetze);
}

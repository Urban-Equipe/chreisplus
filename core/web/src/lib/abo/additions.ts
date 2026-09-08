import { titelDe } from "../detail/accessors";
import { quelleLinkText } from "../detail/format";
import { canonicalUrl } from "../detail/paths";
import { applyFilter } from "../filter/apply";
import type { FilterState } from "../filter/state";
import { cardModel, type PlaceView } from "../liste/card";
import type { JoinedEntity } from "../types";

export type DigestItem = {
  typeLabel: string;
  title: string;
  context: string;
  detailUrl: string;
  sourceLabel: string;
  sourceUrl: string;
};

export type DigestSelection = {
  items: DigestItem[];
  total: number;
};

export type SelectAdditionsInput = {
  entities: JoinedEntity[];
  state: FilterState;
  byId: Map<string, JoinedEntity>;
  after: Date;
  through: Date;
  base: string;
  siteOrigin: string;
};

export class InvalidFirstSeenError extends Error {
  readonly entityId: string;

  constructor(entityId: string) {
    super(`Invalid first_seen for entity ${entityId}`);
    this.name = "InvalidFirstSeenError";
    this.entityId = entityId;
  }
}

function parseFirstSeen(entity: JoinedEntity): Date {
  const raw = entity.first_seen;
  if (typeof raw !== "string" || raw.length === 0) {
    throw new InvalidFirstSeenError(entity.id);
  }
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) {
    throw new InvalidFirstSeenError(entity.id);
  }
  return new Date(parsed);
}

function placeContext(place: PlaceView | null): string {
  if (place === null) {
    return "";
  }
  switch (place.kind) {
    case "treffpunkt":
      return place.label;
    case "address":
      return place.quartier ?? place.adresse ?? "";
    case "web":
      return quelleLinkText(place.url);
    case "org":
      return place.name;
  }
}

function toDigestItem(
  entity: JoinedEntity,
  entities: JoinedEntity[],
  base: string,
  siteOrigin: string,
): DigestItem {
  const card = cardModel(entity, entities, new Map(), base);
  const sourceUrl = card.quelleHref;
  if (sourceUrl === null) {
    throw new Error(`Missing source_url for entity ${entity.id}`);
  }

  return {
    typeLabel: card.typeLabel,
    title: card.title,
    context: placeContext(card.place),
    detailUrl: canonicalUrl(card.href, siteOrigin),
    sourceLabel: card.quelleText ?? quelleLinkText(sourceUrl),
    sourceUrl,
  };
}

export function selectAdditions(input: SelectAdditionsInput): DigestSelection {
  const filtered = applyFilter(input.entities, input.state, input.byId);
  const afterMs = input.after.getTime();
  const throughMs = input.through.getTime();

  const matches = filtered
    .map((entity) => ({ entity, instant: parseFirstSeen(entity) }))
    .filter(
      ({ instant }) =>
        instant.getTime() > afterMs && instant.getTime() <= throughMs,
    )
    .sort((a, b) => {
      const timeCompare = a.instant.getTime() - b.instant.getTime();
      if (timeCompare !== 0) {
        return timeCompare;
      }
      return titelDe(a.entity).localeCompare(titelDe(b.entity), "de", {
        sensitivity: "base",
      });
    });

  return {
    total: matches.length,
    items: matches
      .slice(0, 10)
      .map(({ entity }) =>
        toDigestItem(entity, input.entities, input.base, input.siteOrigin),
      ),
  };
}

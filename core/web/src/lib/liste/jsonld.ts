import { slugOf } from "../detail/accessors";
import { canonicalUrl, entityPath } from "../detail/paths";
import { filterPagePath } from "../filter/paths";
import type { FilterState } from "../filter/state";
import type { JoinedEntity } from "../types";
import { type ListType, PAGE_SIZE } from "./constants";
import { listHubPath } from "./paths";

export function buildHubJsonLd(
  base: string,
  site: string | null,
): Record<string, unknown> {
  const id = canonicalUrl(listHubPath(base), site);
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": id,
    url: id,
    name: "Liste",
  };
}

export function buildListJsonLd(input: {
  state: FilterState;
  heading: string;
  totalItems: number;
  items: JoinedEntity[];
  base: string;
  site: string | null;
}): Record<string, unknown> {
  const { state, heading, totalItems, items, base, site } = input;
  const id = canonicalUrl(filterPagePath(state, base), site);
  const mainEntity: Record<string, unknown> = {
    "@type": "ItemList",
    numberOfItems: totalItems,
  };
  if (totalItems > 0) {
    mainEntity.itemListElement = items.map((entity, index) => ({
      "@type": "ListItem",
      position: (state.page - 1) * PAGE_SIZE + index + 1,
      item: {
        "@id": canonicalUrl(
          entityPath(entity.entitaet as ListType, slugOf(entity), base),
          site,
        ),
      },
    }));
  }
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": id,
    url: id,
    name: heading,
    mainEntity,
  };
}

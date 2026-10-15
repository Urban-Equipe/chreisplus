import type { FeatureCollection } from "geojson";

export type ViewportBounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export function idsInBounds(
  features: FeatureCollection,
  bounds: ViewportBounds,
): Set<string> {
  const ids = new Set<string>();
  for (const feature of features.features) {
    if (feature.geometry?.type !== "Point") continue;
    const id = feature.properties?.id;
    if (typeof id !== "string") continue;
    const [lon, lat] = feature.geometry.coordinates;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    if (
      bounds.west <= lon &&
      lon <= bounds.east &&
      bounds.south <= lat &&
      lat <= bounds.north
    ) {
      ids.add(id);
    }
  }
  return ids;
}

export function applyViewportCardFilter(opts: {
  list: HTMLElement;
  pinIds: ReadonlySet<string>;
  inBoundsIds: ReadonlySet<string>;
  emptyNote: HTMLElement;
}): void {
  const items = [
    ...opts.list.querySelectorAll<HTMLElement>("li[data-entity-id]"),
  ];
  if (items.length === 0) {
    opts.emptyNote.hidden = true;
    return;
  }
  for (const item of items) {
    const id = item.getAttribute("data-entity-id");
    if (id === null) continue;
    item.hidden = opts.pinIds.has(id) && !opts.inBoundsIds.has(id);
  }
  opts.emptyNote.hidden = !items.every((item) => item.hidden);
}

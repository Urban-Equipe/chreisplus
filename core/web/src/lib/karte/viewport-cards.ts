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

/**
 * Paper fade over the top of the map, in pixels, as the map client last
 * measured it (`data-karte-fade`): 16px under the filter sentence, or 0
 * where no text lies over the map.
 */
export function viewportFadePx(container: {
  dataset: Record<string, string | undefined>;
}): number {
  const px = Number(container.dataset.karteFade);
  return Number.isFinite(px) && px > 0 ? px : 0;
}

export type ViewportCanvas = {
  width: number;
  height: number;
  clientWidth?: number;
  clientHeight?: number;
};

/** MapLibre unproject uses CSS pixels. canvas.width is device pixels. */
export function canvasCssSize(canvas: ViewportCanvas): {
  width: number;
  height: number;
} {
  return {
    width:
      canvas.clientWidth !== undefined && canvas.clientWidth > 0
        ? canvas.clientWidth
        : canvas.width,
    height:
      canvas.clientHeight !== undefined && canvas.clientHeight > 0
        ? canvas.clientHeight
        : canvas.height,
  };
}

export type ViewportMapLike = {
  unproject(point: [number, number]): { lng: number; lat: number };
  getCanvas(): ViewportCanvas;
};

export function viewportRing(
  map: ViewportMapLike,
  fadePx: number,
): [number, number][] {
  const { width, height } = canvasCssSize(map.getCanvas());
  const topLeft = map.unproject([0, fadePx]);
  const topRight = map.unproject([width, fadePx]);
  const bottomRight = map.unproject([width, height]);
  const bottomLeft = map.unproject([0, height]);
  return [
    [topLeft.lng, topLeft.lat],
    [topRight.lng, topRight.lat],
    [bottomRight.lng, bottomRight.lat],
    [bottomLeft.lng, bottomLeft.lat],
  ];
}

function pointInRing(
  lon: number,
  lat: number,
  ring: [number, number][],
): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a === undefined || b === undefined) continue;
    const [xi, yi] = a;
    const [xj, yj] = b;
    if (
      yi === yj &&
      yi === lat &&
      lon >= Math.min(xi, xj) &&
      lon <= Math.max(xi, xj)
    ) {
      return true;
    }
    if (
      xi === xj &&
      xi === lon &&
      lat >= Math.min(yi, yj) &&
      lat <= Math.max(yi, yj)
    ) {
      return true;
    }
    const intersects =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function idsInPolygon(
  features: FeatureCollection,
  ring: [number, number][],
): Set<string> {
  const ids = new Set<string>();
  for (const feature of features.features) {
    if (feature.geometry?.type !== "Point") continue;
    const id = feature.properties?.id;
    if (typeof id !== "string") continue;
    const [lon, lat] = feature.geometry.coordinates;
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    if (pointInRing(lon, lat, ring)) {
      ids.add(id);
    }
  }
  return ids;
}

export function viewportStatusText(visible: number): string {
  if (visible === 0) return "Keine Einträge in diesem Kartenausschnitt.";
  if (visible === 1) return "1 Eintrag im Ausschnitt.";
  return `${visible} Einträge im Ausschnitt.`;
}

function setViewportStatus(
  note: HTMLElement,
  text: string,
  quiet: boolean,
): void {
  note.classList.toggle("visually-hidden", quiet);
  // aria-live is added after the first write, so the initial sync stays quiet.
  const ready = note.hasAttribute("aria-live");
  if (note.textContent !== text) note.textContent = text;
  if (!ready) note.setAttribute("aria-live", "polite");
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
    setViewportStatus(opts.emptyNote, "", true);
    return;
  }
  for (const item of items) {
    const id = item.getAttribute("data-entity-id");
    if (id === null) continue;
    item.hidden = opts.pinIds.has(id) && !opts.inBoundsIds.has(id);
  }
  const visible = items.filter((item) => !item.hidden).length;
  setViewportStatus(opts.emptyNote, viewportStatusText(visible), visible !== 0);
}

const PINNED_CARD = "karte-ziel";

export function revealPinnedCard(opts: {
  list: HTMLElement;
  id: string;
  back: HTMLElement;
}): HTMLElement | null {
  const item = [
    ...opts.list.querySelectorAll<HTMLElement>("li[data-entity-id]"),
  ].find((entry) => entry.getAttribute("data-entity-id") === opts.id);
  if (!item) return null;
  for (const current of opts.list.querySelectorAll<HTMLElement>(
    `.${PINNED_CARD}`,
  )) {
    current.classList.remove(PINNED_CARD);
  }
  item.hidden = false;
  item.classList.add(PINNED_CARD);
  item.inert = false;
  for (const entry of opts.list.querySelectorAll<HTMLElement>(
    "li[data-entity-id]",
  )) {
    if (entry !== item) entry.inert = true;
  }
  opts.back.hidden = false;
  return item;
}

export function dismissPinnedCard(list: HTMLElement, back: HTMLElement): void {
  for (const current of list.querySelectorAll<HTMLElement>(`.${PINNED_CARD}`)) {
    current.classList.remove(PINNED_CARD);
  }
  for (const entry of list.querySelectorAll<HTMLElement>(
    "li[data-entity-id]",
  )) {
    entry.inert = false;
  }
  back.hidden = true;
}

export function dismissPinnedCardIfHidden(
  list: HTMLElement,
  back: HTMLElement,
): void {
  const pinned = list.querySelector<HTMLElement>(`.${PINNED_CARD}`);
  if (pinned?.hidden) dismissPinnedCard(list, back);
}

type PinClickTarget = {
  closest(
    selector: string,
  ): { classList: { contains(name: string): boolean } } | null;
};

export function clickLeavesPinnedCard(
  list: { querySelector(selector: string): unknown },
  target: PinClickTarget | null,
): boolean {
  if (list.querySelector(`.${PINNED_CARD}`) === null || target === null) {
    return false;
  }
  const item = target.closest("li");
  return item === null || !item.classList.contains(PINNED_CARD);
}

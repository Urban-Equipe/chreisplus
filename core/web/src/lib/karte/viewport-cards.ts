import type { FeatureCollection } from "geojson";

export function viewportFadePx(widthPx: number, fullscreen: boolean): number {
  if (fullscreen) return 0;
  if (widthPx >= 1024) return 246;
  return 262;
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

import type { FeatureCollection } from "geojson";
import type {
  ExpressionSpecification,
  GeoJSONSource,
  MapGeoJSONFeature,
  StyleSpecification,
} from "maplibre-gl";
import * as maplibregl from "maplibre-gl";
// MapLibre derives its worker URL from import.meta.url at runtime, which no
// bundler can discover, so point it at a worker Vite actually emits.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { Protocol } from "pmtiles";
import type { CameraConfig } from "../lib/karte/camera";
import { cssColorToHex, soleEntityType } from "../lib/karte/entity-pin";
import {
  cameraWidthFor,
  heroCameraFor,
  kartePinsClickable,
  karteShowsNavigationControl,
  resolveKarteLayout,
  STRIP_MAP_GESTURES,
  STRIP_MAX_PITCH,
  stripCameraFor,
  stripFitBoundsOptions,
  stripForwardsTouchMove,
  vollbildCameraFor,
} from "../lib/karte/layout";
import { gleicherOrt } from "../lib/karte/ort-karte";
import { resolveMapPinColors, typeMarkerColors } from "../lib/karte/pin-colors";
import { popupEntries } from "../lib/karte/popup";
import {
  applyViewportCardFilter,
  clickLeavesPinnedCard,
  dismissPinnedCard,
  dismissPinnedCardIfHidden,
  idsInPolygon,
  revealPinnedCard,
  viewportFadePx,
  viewportRing,
} from "../lib/karte/viewport-cards";
import type { EntityTypeKey } from "../lib/theme/types";
import {
  bindAuswahl,
  bindOrtKarte,
  filterBarInset,
  isSinglePin,
} from "./karte-auswahl";
import {
  type AuswahlRef,
  bindKarteVollbild,
  bindLeereKarteSchliesst,
  clusterHoverPointer,
  featureCollectionBounds,
  fullscreenFrameBounds,
  neigungToggleName,
  pinClickAction,
  vollbildFitMaxZoom,
} from "./karte-vollbild";
import "maplibre-gl/dist/maplibre-gl.css";

let protocolRegistered = false;

function registerPmtilesProtocol(): void {
  if (protocolRegistered) return;
  const protocol = new Protocol();
  maplibregl.addProtocol("pmtiles", protocol.tile);
  protocolRegistered = true;
}

export function transformStyleWithLocalPmtiles(
  previous: StyleSpecification | undefined,
  next: StyleSpecification,
  archiveHref: string,
  styleHref?: string,
): StyleSpecification {
  const source = next.sources.basemap;
  if (source?.type !== "vector") return next;

  const sources: StyleSpecification["sources"] = {
    ...next.sources,
    basemap: {
      ...source,
      url: `pmtiles://${archiveHref}`,
    },
  };
  for (const [id, previousSource] of Object.entries(previous?.sources ?? {})) {
    if (id !== "basemap" && !(id in sources)) sources[id] = previousSource;
  }

  const layerIds = new Set(next.layers.map(({ id }) => id));
  const runtimeLayers = (previous?.layers ?? []).filter(
    (layer) =>
      "source" in layer &&
      layer.source !== "basemap" &&
      !layerIds.has(layer.id),
  );

  const glyphs =
    styleHref && next.glyphs
      ? `${new URL(".", styleHref).href}${next.glyphs}`
      : next.glyphs;

  return {
    ...next,
    glyphs,
    sources,
    // Neighbourhood names (Escher Wyss, City, Seebach) are basemap labels. The product does not use them.
    layers: [
      ...next.layers.filter((layer) => layer.id !== "places_subplace"),
      ...runtimeLayers,
    ],
  };
}

const TILE_SIZE = 512;

function mercatorX(lng: number): number {
  return (lng + 180) / 360;
}

function mercatorY(lat: number): number {
  const rad = (lat * Math.PI) / 180;
  return (1 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / Math.PI) / 2;
}

function longitudeFromMercator(x: number): number {
  return x * 360 - 180;
}

function latitudeFromMercator(y: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
}

function rotateMercator(
  x: number,
  y: number,
  cx: number,
  cy: number,
  degrees: number,
): [number, number] {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = x - cx;
  const dy = y - cy;
  return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos];
}

type LngLatBox = [[number, number], [number, number]];

/**
 * Zoom of one padded fit. Null when the canvas cannot hold the padding:
 * the caller keeps the slightly widened city instead of the next cities.
 */
export function paddedFitZoom(
  bounds: LngLatBox,
  viewport: { width: number; height: number },
  padding: { top: number; right: number; bottom: number; left: number },
  bearing = 0,
): number | null {
  const [[west, south], [east, north]] = bounds;
  const spanX = east - west;
  const spanY = north - south;
  const innerW = viewport.width - padding.left - padding.right;
  const innerH = viewport.height - padding.top - padding.bottom;
  if (innerW < 80 || innerH < 80 || spanX <= 0 || spanY <= 0) return null;

  const cx = (mercatorX(west) + mercatorX(east)) / 2;
  const cy = (mercatorY(north) + mercatorY(south)) / 2;
  const corners: [number, number][] = [
    [mercatorX(west), mercatorY(north)],
    [mercatorX(east), mercatorY(north)],
    [mercatorX(east), mercatorY(south)],
    [mercatorX(west), mercatorY(south)],
  ].map(([x, y]) => rotateMercator(x, y, cx, cy, -bearing));
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const fittedW = Math.max(...xs) - Math.min(...xs);
  const fittedH = Math.max(...ys) - Math.min(...ys);
  return Math.min(
    Math.log2(innerW / (fittedW * TILE_SIZE)),
    Math.log2(innerH / (fittedH * TILE_SIZE)),
    vollbildFitMaxZoom(true),
  );
}

/** Pins inside the city. A point near 47.948° N stays out. None inside: the city. */
export function overviewFrame(
  pins: ReadonlyArray<readonly [number, number]>,
  city: LngLatBox | null,
): LngLatBox | null {
  const [[west, south], [east, north]] = city ?? [
    [-Infinity, -Infinity],
    [Infinity, Infinity],
  ];
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const [lon, lat] of pins) {
    if (city && (lon < west || lon > east || lat < south || lat > north)) {
      continue;
    }
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }
  if (!Number.isFinite(minLon)) return city;
  return [
    [minLon, minLat],
    [maxLon, maxLat],
  ];
}

/**
 * Paper fade over a strip, in pixels from the map's top edge: it ends 16px
 * under the filter sentence. No sentence, no fade.
 */
export function fadeBelowText(mapTop: number, textBottom: number): number {
  return Math.max(0, Math.round(textBottom - mapTop + 16));
}

/**
 * Geographic viewport of one padded city fit. fitBounds picks a single zoom,
 * the tighter axis, so the other axis is wider than padding / inner.
 * Bearing rotates that viewport; the limit is its box. A tiny inner box
 * would blow the limit out to the next cities, so it falls back to a tenth.
 */
export function zoomOutLimit(
  bounds: [[number, number], [number, number]],
  viewport: { width: number; height: number },
  padding: { top: number; right: number; bottom: number; left: number },
  bearing = 0,
): [[number, number], [number, number]] {
  const [[west, south], [east, north]] = bounds;
  const spanX = east - west;
  const spanY = north - south;
  const tenth = (): [[number, number], [number, number]] => [
    [west - spanX * 0.12, south - spanY * 0.12],
    [east + spanX * 0.12, north + spanY * 0.12],
  ];
  const zoom = paddedFitZoom(bounds, viewport, padding, bearing);
  if (zoom === null) return tenth();

  const cx = (mercatorX(west) + mercatorX(east)) / 2;
  const cy = (mercatorY(north) + mercatorY(south)) / 2;
  const world = TILE_SIZE * 2 ** zoom;
  const [shiftX, shiftY] = rotateMercator(
    (padding.left - padding.right) / 2 / world,
    (padding.top - padding.bottom) / 2 / world,
    0,
    0,
    bearing,
  );
  const viewCx = cx - shiftX;
  const viewCy = cy - shiftY;
  const halfW = viewport.width / 2 / world;
  const halfH = viewport.height / 2 / world;
  const view = [
    [-halfW, -halfH],
    [halfW, -halfH],
    [halfW, halfH],
    [-halfW, halfH],
  ].map(([x, y]) =>
    rotateMercator(viewCx + x, viewCy + y, viewCx, viewCy, bearing),
  );
  const viewXs = view.map(([x]) => x);
  const viewYs = view.map(([, y]) => y);
  return [
    [
      longitudeFromMercator(Math.min(...viewXs)),
      latitudeFromMercator(Math.max(...viewYs)),
    ],
    [
      longitudeFromMercator(Math.max(...viewXs)),
      latitudeFromMercator(Math.min(...viewYs)),
    ],
  ];
}

function archiveFileName(sourceUrl: string | undefined): string {
  const name = sourceUrl?.split("/").pop();
  return name && name.length > 0 ? name : "basemap.pmtiles";
}

function styleWithLocalPmtiles(styleUrl: string) {
  const absoluteStyleUrl = new URL(styleUrl, window.location.href);

  return (
    previous: StyleSpecification | undefined,
    next: StyleSpecification,
  ): StyleSpecification => {
    const source = next.sources.basemap;
    const sourceUrl = source?.type === "vector" ? source.url : undefined;
    const archiveUrl = new URL(archiveFileName(sourceUrl), absoluteStyleUrl);
    return transformStyleWithLocalPmtiles(
      previous,
      next,
      archiveUrl.href,
      absoluteStyleUrl.href,
    );
  };
}

const FIT_BOUNDS = { padding: 48, maxZoom: 15 } as const;
/** Browse opens on the fitted pin bounds. A pullback hid places in clusters. */
const DEFAULT_VIEW_ZOOM_PULLBACK = 0;

export type KarteMode = "browse" | "locator" | "area";

export function karteModeFromDataset(value: string | undefined): KarteMode {
  if (value === "locator" || value === "area") return value;
  return "browse";
}

/** A closed strip of 40 pins or fewer stays as single circles. */
export const STRIP_CLUSTER_ABOVE = 40;

export function pinSourceOptions(
  features: FeatureCollection,
  mode: KarteMode,
): {
  type: "geojson";
  data: FeatureCollection;
  promoteId: "id";
  cluster: boolean;
  clusterMaxZoom?: number;
  clusterRadius?: number;
} {
  if (!karteAddsClusterUi(mode, features.features.length)) {
    return { type: "geojson", data: features, promoteId: "id", cluster: false };
  }
  return {
    type: "geojson",
    data: features,
    promoteId: "id",
    cluster: true,
    clusterMaxZoom: 14,
    clusterRadius: 40,
  };
}

export function karteAddsClusterUi(mode: KarteMode, count: number): boolean {
  return mode !== "locator" && count > STRIP_CLUSTER_ABOVE;
}

/** Treffpunkte sit at the coordinate. Aktivitäten and Ressourcen step aside so a shared Ort shows every type. */
export const PIN_DRAW_ORDER = [
  "treffpunkt",
  "ressource",
  "aktivitaet",
] as const satisfies readonly EntityTypeKey[];

export function pinScreenOffset(
  type: EntityTypeKey,
  mode: KarteMode,
): [number, number] {
  if (mode === "locator") return [0, 0];
  if (type === "aktivitaet") return [30, -22];
  if (type === "ressource") return [-30, 22];
  return [0, 0];
}

/** A single-type map has nothing to step aside for. */
export function viewPinOffset(
  type: EntityTypeKey,
  mode: KarteMode,
  sole: EntityTypeKey | null,
): [number, number] {
  if (sole !== null) return [0, 0];
  return pinScreenOffset(type, mode);
}

export function featuresOfType(
  features: FeatureCollection,
  type: EntityTypeKey,
): FeatureCollection {
  return {
    type: "FeatureCollection",
    features: features.features.filter(
      (feature) => feature.properties?.entitaet === type,
    ),
  };
}

export function pinSourceId(type: EntityTypeKey): string {
  return `pins-${type}`;
}

export function pinClusterLayerId(type: EntityTypeKey): string {
  return `clusters-${type}`;
}

export function pinClusterSelectedLayerId(type: EntityTypeKey): string {
  return `clusters-selected-${type}`;
}

export function clusterMarkerImageId(
  type: EntityTypeKey,
  radius: number,
): string {
  return `cluster-${type}-${radius}`;
}

export function clusterSelectedImageId(type: EntityTypeKey): string {
  return `cluster-${type}-selected`;
}

/** Marker-text on the marker fill. The count is the label; Black matches other labels. */
export const CLUSTER_COUNT_FONT = "Roboto Black";

export const UNCLUSTERED_PIN_RADIUS = 9;

/** Selected marker is 28px, with a 3px ink stroke outside the fill. */
export const SELECTED_PIN_RADIUS = 14;
export const SELECTED_PIN_STROKE = 3;

/** Ink sits outside the fill, then 4px of primary: 14 + 3 + 4. */
export const SELECTED_RING_RADIUS =
  SELECTED_PIN_RADIUS + SELECTED_PIN_STROKE + 4;

/** Invisible hit circle. The drawn pin stays 18px; the target is 24px. */
export const PIN_HIT_RADIUS = 12;

/** point_count threshold → fill radius. Stroke sits outside, same as circle layers. */
export const CLUSTER_RADIUS_STOPS: readonly { min: number; radius: number }[] =
  [
    { min: 0, radius: 14 },
    { min: 10, radius: 18 },
    { min: 50, radius: 22 },
    { min: 200, radius: 26 },
  ];

/** Narrow screens cap the disc at 36px, so a big count does not cover the city. */
export const NARROW_CLUSTER_MAX_RADIUS = 18;

/** The stops for one screen width. Capped stops that repeat a radius drop out. */
export function clusterRadiusStops(
  narrow: boolean,
): readonly { min: number; radius: number }[] {
  if (!narrow) return CLUSTER_RADIUS_STOPS;
  const out: { min: number; radius: number }[] = [];
  for (const stop of CLUSTER_RADIUS_STOPS) {
    const radius = Math.min(stop.radius, NARROW_CLUSTER_MAX_RADIUS);
    if (out.at(-1)?.radius === radius) continue;
    out.push({ min: stop.min, radius });
  }
  return out;
}

const CLUSTER_STROKE = 2;
const CLUSTER_MARKER_PIXEL_RATIO = 2;

function whenSelected(
  selected: number,
  rest: number | ExpressionSpecification,
): ExpressionSpecification {
  return [
    "case",
    ["boolean", ["feature-state", "selected"], false],
    selected,
    rest,
  ];
}

function clusterIconStep(
  type: EntityTypeKey,
  narrow: boolean,
): ExpressionSpecification {
  const [first, ...rest] = clusterRadiusStops(narrow);
  const step: (string | number | ExpressionSpecification)[] = [
    "step",
    ["get", "point_count"],
    clusterMarkerImageId(type, first?.radius ?? SELECTED_PIN_RADIUS),
  ];
  for (const stop of rest) {
    step.push(stop.min, clusterMarkerImageId(type, stop.radius));
  }
  return step as ExpressionSpecification;
}

type ClusterImage = {
  width: number;
  height: number;
  data: Uint8ClampedArray;
};

function rgbOf(color: string): [number, number, number] {
  const hex = cssColorToHex(color);
  if (hex === null) return [0, 0, 0];
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

/** Disc matching a circle layer: fill radius, stroke outside it. */
export function clusterMarkerImage(args: {
  fill: string;
  stroke: string;
  radius: number;
  strokeWidth: number;
}): ClusterImage {
  const fill = rgbOf(args.fill);
  const stroke = rgbOf(args.stroke);
  const outer = args.radius + args.strokeWidth;
  const size = Math.ceil(outer * 2 * CLUSTER_MARKER_PIXEL_RATIO);
  const data = new Uint8ClampedArray(size * size * 4);
  const center = (size - 1) / 2;
  const fillEdge = args.radius * CLUSTER_MARKER_PIXEL_RATIO;
  const strokeEdge = outer * CLUSTER_MARKER_PIXEL_RATIO;
  const cover = (edge: number, distance: number) => {
    const aa = 0.75;
    if (distance <= edge - aa) return 1;
    if (distance >= edge + aa) return 0;
    return (edge + aa - distance) / (2 * aa);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(x - center, y - center);
      const fillA = cover(fillEdge, distance);
      const strokeA = cover(strokeEdge, distance) * (1 - fillA);
      const alpha = fillA + strokeA;
      if (alpha <= 0) continue;
      const index = (y * size + x) * 4;
      data[index] = Math.round((fill[0] * fillA + stroke[0] * strokeA) / alpha);
      data[index + 1] = Math.round(
        (fill[1] * fillA + stroke[1] * strokeA) / alpha,
      );
      data[index + 2] = Math.round(
        (fill[2] * fillA + stroke[2] * strokeA) / alpha,
      );
      data[index + 3] = Math.round(alpha * 255);
    }
  }
  return { width: size, height: size, data };
}

export function clusterMarkerImages(
  type: EntityTypeKey,
  fill: string,
  stroke: string,
  narrow = false,
): { id: string; image: ClusterImage }[] {
  const discs = clusterRadiusStops(narrow).map((stop) => ({
    id: clusterMarkerImageId(type, stop.radius),
    image: clusterMarkerImage({
      fill,
      stroke,
      radius: stop.radius,
      strokeWidth: CLUSTER_STROKE,
    }),
  }));
  discs.push({
    id: clusterSelectedImageId(type),
    image: clusterMarkerImage({
      fill,
      stroke,
      radius: SELECTED_PIN_RADIUS,
      strokeWidth: SELECTED_PIN_STROKE,
    }),
  });
  return discs;
}

/**
 * Count and disc are one symbol. A separate text layer sorts by viewport Y
 * and fades on its own, so the number lands on the wrong marker while zooming.
 * Selected size can't use feature-state in layout, so that disc is `selected`.
 */
export function clusterMarkerLayer(
  type: EntityTypeKey,
  textColor: string,
  offset: [number, number],
  selected = false,
  narrow = false,
): maplibregl.SymbolLayerSpecification {
  const shown = whenSelected(selected ? 1 : 0, selected ? 0 : 1);
  return {
    id: selected ? pinClusterSelectedLayerId(type) : pinClusterLayerId(type),
    type: "symbol",
    source: pinSourceId(type),
    filter: ["has", "point_count"],
    layout: {
      "icon-image": selected
        ? clusterSelectedImageId(type)
        : clusterIconStep(type, narrow),
      "icon-size": 1,
      "icon-anchor": "center",
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "icon-pitch-alignment": "viewport",
      "text-field": "{point_count}",
      "text-font": [CLUSTER_COUNT_FONT],
      "text-size": narrow ? 12 : 14,
      "text-anchor": "center",
      "text-allow-overlap": true,
      "text-ignore-placement": true,
      "text-pitch-alignment": "viewport",
      "symbol-z-order": "source",
    },
    paint: {
      "icon-opacity": shown,
      "icon-opacity-transition": { duration: 0 },
      "icon-translate": offset,
      "icon-translate-anchor": "viewport",
      "text-color": textColor,
      "text-opacity": shown,
      "text-opacity-transition": { duration: 0 },
      "text-translate": offset,
      "text-translate-anchor": "viewport",
    },
  };
}

export function unclusteredPinLayerSpec(
  type: EntityTypeKey,
  fill: string,
  stroke: string,
  offset: [number, number],
  clustered: boolean,
): maplibregl.CircleLayerSpecification {
  return {
    id: pinPointLayerId(type),
    type: "circle",
    source: pinSourceId(type),
    ...(clustered ? { filter: ["!", ["has", "point_count"]] as const } : {}),
    paint: {
      "circle-color": fill,
      "circle-radius": whenSelected(
        SELECTED_PIN_RADIUS,
        UNCLUSTERED_PIN_RADIUS,
      ),
      "circle-stroke-width": whenSelected(SELECTED_PIN_STROKE, 2),
      "circle-stroke-color": stroke,
      "circle-translate": offset,
      "circle-translate-anchor": "viewport",
      "circle-pitch-alignment": "viewport",
    },
  };
}

/** Coincident pins often never cluster (that starts above 40). One point per shared ort. */
export function stackPoints(
  features: readonly {
    geometry?: { type?: string; coordinates?: unknown } | null;
    properties?: { ort?: unknown; entitaet?: unknown } | null;
  }[],
): FeatureCollection {
  const groups = new Map<string, (typeof features)[number][]>();
  for (const feature of features) {
    const ort = feature.properties?.ort;
    if (typeof ort !== "string" || ort.length === 0) continue;
    const group = groups.get(ort);
    if (group) group.push(feature);
    else groups.set(ort, [feature]);
  }
  const points: FeatureCollection["features"] = [];
  for (const [ort, group] of groups) {
    if (group.length < 2) continue;
    const head =
      group.find((feature) => feature.properties?.entitaet === "treffpunkt") ??
      group[0];
    const geometry = head?.geometry;
    if (geometry?.type !== "Point" || !Array.isArray(geometry.coordinates)) {
      continue;
    }
    const [lon, lat] = geometry.coordinates;
    if (typeof lon !== "number" || typeof lat !== "number") continue;
    const entitaet = head.properties?.entitaet;
    points.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lon, lat] },
      properties: {
        ort,
        anzahl: group.length,
        ...(typeof entitaet === "string" ? { entitaet } : {}),
      },
    });
  }
  return { type: "FeatureCollection", features: points };
}

const STACK_RING_TRANSLATES: readonly [number, number][] = [
  [4, -4],
  [8, -8],
];

/** Offset rings behind the front circle. Not the selected primary ring. */
export function stackRingLayers(
  fill: string | ExpressionSpecification,
  stroke: string,
): [maplibregl.CircleLayerSpecification, maplibregl.CircleLayerSpecification] {
  const [near, far] = STACK_RING_TRANSLATES;
  const layer = (
    id: string,
    translate: [number, number],
  ): maplibregl.CircleLayerSpecification => ({
    id,
    type: "circle",
    source: "stacks",
    paint: {
      "circle-color": fill,
      "circle-radius": UNCLUSTERED_PIN_RADIUS,
      "circle-stroke-color": stroke,
      "circle-stroke-width": 2,
      "circle-translate": translate,
      "circle-translate-anchor": "viewport",
      "circle-pitch-alignment": "viewport",
    },
  });
  return [layer("stack-ring-4", near), layer("stack-ring-8", far)];
}

/** Primary circle behind the pin and the cluster. Opacity hides it until selected. */
export function selectedRingLayerSpec(
  type: EntityTypeKey,
  primary: string,
  offset: [number, number],
): maplibregl.CircleLayerSpecification {
  return {
    id: selectedRingLayerId(type),
    type: "circle",
    source: pinSourceId(type),
    paint: {
      "circle-color": primary,
      "circle-radius": SELECTED_RING_RADIUS,
      "circle-stroke-width": 0,
      "circle-opacity": whenSelected(1, 0),
      "circle-translate": offset,
      "circle-translate-anchor": "viewport",
      "circle-pitch-alignment": "viewport",
    },
  };
}

export type MarkerFeatureRef = { source: string; id: string | number };

/** Sets `selected` on the next feature and clears it on the previous one. */
export function applyMarkerSelection(
  map: {
    setFeatureState(
      feature: MarkerFeatureRef,
      state: { selected: boolean },
    ): void;
  },
  previous: MarkerFeatureRef | null,
  next: MarkerFeatureRef | null,
): MarkerFeatureRef | null {
  const same =
    previous !== null &&
    next !== null &&
    previous.source === next.source &&
    previous.id === next.id;
  if (previous && !same) {
    map.setFeatureState(
      { source: previous.source, id: previous.id },
      { selected: false },
    );
  }
  if (next && !same) {
    map.setFeatureState(
      { source: next.source, id: next.id },
      { selected: true },
    );
  }
  return next;
}

/**
 * The marker for an ort opened without a click. A passed marker wins.
 * Otherwise the Treffpunkt at that ort, or the first pin of `type`.
 */
export function markerForOrtLink(args: {
  ort: string;
  features: readonly {
    properties?: { id?: unknown; entitaet?: unknown; ort?: unknown } | null;
  }[];
  type: EntityTypeKey | null;
  marker?: MarkerFeatureRef | null;
}): MarkerFeatureRef | null {
  if (args.marker) return args.marker;
  const atOrt = args.features.filter(
    (feature) => feature.properties?.ort === args.ort,
  );
  const head =
    atOrt.find((feature) => feature.properties?.entitaet === "treffpunkt") ??
    atOrt.find((feature) => feature.properties?.entitaet === args.type);
  const id = head?.properties?.id;
  if (typeof id !== "string") return null;
  const entitaet = head?.properties?.entitaet;
  const type = PIN_DRAW_ORDER.find((candidate) => candidate === entitaet);
  if (type === undefined) return null;
  return { source: pinSourceId(type), id };
}

type StackRendered = {
  id?: string | number;
  geometry?: { type?: string; coordinates?: unknown } | null;
  properties?: { cluster_id?: unknown } | null;
};

/** Cluster id drawn at the stack, or null when that layer is not on the map. */
export function queryStackCluster(args: {
  layerId: string;
  hasLayer: (id: string) => boolean;
  query: (layers: string[]) => readonly StackRendered[];
  coordinates: readonly number[];
}): number | null {
  const layers = presentLayerIds([args.layerId], args.hasLayer);
  if (layers.length === 0) return null;
  for (const feature of args.query(layers)) {
    if (feature.geometry?.type !== "Point") continue;
    const coords = feature.geometry.coordinates;
    if (!Array.isArray(coords)) continue;
    if (!gleicherOrt(coords as number[], args.coordinates)) continue;
    const clusterId = feature.properties?.cluster_id;
    if (typeof clusterId === "number") return clusterId;
    if (typeof feature.id === "number") return feature.id;
  }
  return null;
}

/** Query box around a click so an 18px pin is reachable across a 24px target. */
export function pinHitQueryBox(point: {
  x: number;
  y: number;
}): [[number, number], [number, number]] {
  const pad = PIN_HIT_RADIUS - UNCLUSTERED_PIN_RADIUS;
  return [
    [point.x - pad, point.y - pad],
    [point.x + pad, point.y + pad],
  ];
}

/** Drop layer ids the style has not added yet. Querying a missing layer throws. */
export function presentLayerIds(
  ids: readonly string[],
  hasLayer: (id: string) => boolean,
): string[] {
  return ids.filter((id) => hasLayer(id));
}

/** Single pins stay circles. Clusters are symbols so the count cannot outrank the disc. */
export function pinPointUsesSymbolLayer(): boolean {
  return false;
}

export function pinPointLayerId(type: EntityTypeKey): string {
  return `unclustered-${type}`;
}

/** The filled halo drawn behind a selected pin. Clicks on it are pin clicks. */
export function selectedRingLayerId(type: EntityTypeKey): string {
  return `selected-ring-${type}`;
}

function featureLayerId(feature: object): string {
  const layer = "layer" in feature ? feature.layer : undefined;
  return typeof layer === "object" &&
    layer !== null &&
    "id" in layer &&
    typeof layer.id === "string"
    ? layer.id
    : "";
}

function featureSelected(feature: object): boolean {
  const state = "state" in feature ? feature.state : undefined;
  return (
    typeof state === "object" &&
    state !== null &&
    "selected" in state &&
    state.selected === true
  );
}

/**
 * Opacity 0 does not drop a feature from a hit query. The unselected halo
 * and the hidden cluster disc (resting size while selected, selected size
 * otherwise) must not count as the marker.
 */
export function markerClickKeepsCard(feature: unknown): boolean {
  if (typeof feature !== "object" || feature === null) return true;
  const id = featureLayerId(feature);
  if (id.startsWith("selected-ring-") || id.startsWith("clusters-selected-")) {
    return featureSelected(feature);
  }
  if (id.startsWith("clusters-")) return !featureSelected(feature);
  return true;
}

/** The other size of this cluster, or null when `layerId` is not a cluster disc. */
export function clusterSiblingLayerId(layerId: string): string | null {
  const selected = "clusters-selected-";
  if (layerId.startsWith(selected)) {
    return `clusters-${layerId.slice(selected.length)}`;
  }
  if (layerId.startsWith("clusters-")) {
    return `clusters-selected-${layerId.slice("clusters-".length)}`;
  }
  return null;
}

/** Keep the pointer only while this cluster's other disc is still under it. */
export function pointerLeaveClearsCursor(
  siblingStillUnderPointer: boolean,
): boolean {
  return !siblingStillUnderPointer;
}

/**
 * What the cursor should do for the markers still under the pointer.
 * A closed strip has to ask whether a cluster is a single-ort stack.
 */
export function pointerForHits(args: {
  clusterHits: number;
  otherHits: number;
  vollbild: boolean;
}): "pointer" | "clear" | "ask-clusters" {
  if (args.otherHits > 0) return "pointer";
  if (args.clusterHits === 0) return "clear";
  if (!args.vollbild) return "pointer";
  return "ask-clusters";
}

export function typeFromPointLayer(layerId: string): EntityTypeKey | null {
  for (const type of PIN_DRAW_ORDER) {
    if (
      pinPointLayerId(type) === layerId ||
      selectedRingLayerId(type) === layerId
    ) {
      return type;
    }
  }
  return null;
}

/** The canvas keeps the German name of its wrapper. MapLibre’s default is “Map”. */
export function mapCanvasName(containerName: string | null): string | null {
  const name = containerName?.trim() ?? "";
  return name.length > 0 ? name : null;
}

/** Cluster expansion jumps when the reader asked for reduced motion. */
export function revealCluster(
  map: { easeTo(camera: object): void; jumpTo(camera: object): void },
  camera: { center: [number, number]; zoom: number },
  reducedMotion: boolean,
): void {
  if (reducedMotion) map.jumpTo(camera);
  else map.easeTo(camera);
}

export function typeFromPinSource(sourceId: string): EntityTypeKey | null {
  for (const type of PIN_DRAW_ORDER) {
    if (pinSourceId(type) === sourceId) return type;
  }
  return null;
}

/**
 * Which marker the Ort-Karte anchors on. A tap says it (`radius` is set).
 * A ref from the URL does not, so it falls back to the first type drawn at
 * the ort and a stack radius when that type clusters and the map is zoomed out.
 */
export function ortAnchor(args: {
  ref: { type?: EntityTypeKey | null; radius?: "pin" | "stapel" };
  spotTypes: ReadonlySet<unknown>;
  clusters: (type: EntityTypeKey) => boolean;
  zoom: number;
}): { type: EntityTypeKey | null; radius: "pin" | "stapel" } {
  const { ref } = args;
  if (ref.radius !== undefined) {
    return { type: ref.type ?? null, radius: ref.radius };
  }
  const type =
    PIN_DRAW_ORDER.find((candidate) => args.spotTypes.has(candidate)) ?? null;
  const stapel = type !== null && args.clusters(type) && args.zoom <= 14;
  return { type, radius: stapel ? "stapel" : "pin" };
}

type MapFocusTarget = {
  focus(options?: FocusOptions): void;
  querySelector?(
    selector: string,
  ): { focus(options?: FocusOptions): void } | null;
};

/**
 * A closed strip or hero map is hidden from screen readers and the tab order.
 * Opened full screen (with a mouse or touch), it comes back.
 */
export function setSmallMapHidden(
  wrap: HTMLElement | null,
  hidden: boolean,
): void {
  if (!wrap) return;
  if (hidden) wrap.setAttribute("aria-hidden", "true");
  else wrap.removeAttribute("aria-hidden");
  const info = wrap.querySelector<HTMLElement>(".karte-attribution__info");
  if (!info) return;
  if (hidden) info.tabIndex = -1;
  else info.removeAttribute("tabindex");
}

/** Closed strip and hero maps disable keyboard gestures, so the canvas leaves the tab order. */
export function canvasTabIndex(keyboardOn: boolean): 0 | -1 {
  return keyboardOn ? 0 : -1;
}

/**
 * Enter or Space on the map itself opens the pin at the centre.
 * Keys on a link or button keep their own action.
 */
export function mapKeyShouldActivate(
  key: string,
  fullscreen: boolean,
  onControl: boolean,
): boolean {
  if (!fullscreen || onControl) return false;
  return key === "Enter" || key === " ";
}

/** The canvas is the only tab stop. */
export function focusMapCanvas(container: MapFocusTarget): void {
  const canvas = container.querySelector?.("canvas");
  (canvas ?? container).focus({ preventScroll: true });
}

/**
 * Closing a card on a map without fullscreen has no handle that moves focus.
 * The card's title link is gone by then, so the canvas takes it.
 */
export function dismissCards(args: {
  vollbild: { closeAuswahl(): void } | null;
  container: MapFocusTarget;
  closeCards: () => void;
}): void {
  if (args.vollbild) {
    args.vollbild.closeAuswahl();
    return;
  }
  args.closeCards();
  focusMapCanvas(args.container);
}

/**
 * `circle-translate` moves the painted pin in screen pixels. The popup has to
 * follow that point, not the geographic coordinate underneath.
 */
export function offsetLngLat(
  coordinates: [number, number],
  offset: [number, number],
  project: (lngLat: [number, number]) => { x: number; y: number },
  unproject: (point: { x: number; y: number }) => { lng: number; lat: number },
): [number, number] {
  if (offset[0] === 0 && offset[1] === 0) return coordinates;
  const point = project(coordinates);
  const shifted = unproject({
    x: point.x + offset[0],
    y: point.y + offset[1],
  });
  return [shifted.lng, shifted.lat];
}

export function zoomForDefaultView(fittedZoom: number): number {
  return Math.max(0, fittedZoom - DEFAULT_VIEW_ZOOM_PULLBACK);
}

export function zoomAfterFit(fittedZoom: number, mode: KarteMode): number {
  return mode === "browse" ? zoomForDefaultView(fittedZoom) : fittedZoom;
}

export function fitBoundsThenApplyModeZoom(
  map: {
    fitBounds(
      bounds: maplibregl.LngLatBoundsLike,
      options: { padding: number; maxZoom: number; duration: number },
    ): unknown;
    getZoom(): number;
    setZoom(zoom: number): unknown;
  },
  bounds: maplibregl.LngLatBoundsLike,
  mode: KarteMode,
): void {
  map.fitBounds(bounds, { ...FIT_BOUNDS, duration: 0 });
  map.setZoom(zoomAfterFit(map.getZoom(), mode));
}

function scrollMapTarget(element: HTMLElement): void {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({
    block: "start",
    behavior: reduce ? "auto" : "smooth",
  });
}

function jumpToDefaultBounds(
  map: maplibregl.Map,
  bounds: maplibregl.LngLatBoundsLike,
  mode: KarteMode,
): void {
  const camera = map.cameraForBounds(bounds, FIT_BOUNDS);
  if (camera && typeof camera.zoom === "number") {
    map.jumpTo({ ...camera, zoom: zoomAfterFit(camera.zoom, mode) });
    return;
  }
  fitBoundsThenApplyModeZoom(map, bounds, mode);
}

export function initialCameraOptions(
  initialBounds?: [[number, number], [number, number]],
): {
  center?: [number, number];
  zoom?: number;
  bounds?: [[number, number], [number, number]];
  fitBoundsOptions?: { padding: number; maxZoom: number; duration: number };
} {
  if (initialBounds) {
    return {
      bounds: initialBounds,
      fitBoundsOptions: { ...FIT_BOUNDS, duration: 0 },
    };
  }
  return { center: [0, 0], zoom: 1 };
}

/** Quartier fill is primary-light at 40%. The line is ink at 1.6px. */
export function quartierOutlinePaint(colors: { fill: string; line: string }): {
  fillColor: string;
  fillOpacity: number;
  lineColor: string;
  lineWidth: number;
} {
  return {
    fillColor: colors.fill,
    fillOpacity: 0.4,
    lineColor: colors.line,
    lineWidth: 1.6,
  };
}

export function mountKarte(opts: {
  container: HTMLElement;
  features: FeatureCollection;
  styleUrl: string;
  attribution?: string;
  initialBounds?: [[number, number], [number, number]];
  zoomOutBounds?: [[number, number], [number, number]];
  list?: HTMLElement | null;
  emptyNote?: HTMLElement | null;
  back?: HTMLElement | null;
  mode?: KarteMode;
  layout?: string;
  kreis?: number | null;
  quartier?: string | null;
  kamera?: CameraConfig;
}): maplibregl.Map {
  const mode: KarteMode = opts.mode ?? "browse";
  const layout = resolveKarteLayout(mode, opts.layout);
  const strip = layout === "streifen";
  const heroLayout =
    layout === "hero-start" || layout === "hero-kreis" ? layout : null;
  const hero = heroLayout !== null;
  const reducedMotion =
    (strip || hero) &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let flat = reducedMotion;
  const kreis = opts.kreis ?? null;
  const quartier = opts.quartier ?? null;
  const kamera = opts.kamera ?? { stadt: null, kreis: new Map() };
  const canvasPx = () => opts.container.clientWidth || window.innerWidth;
  const wrapEl = opts.container.closest<HTMLElement>("[data-karte-wrap]");
  /** The filter sentence over a strip. The fade ends 16px under it. */
  const satzKopf = strip
    ? document.querySelector<HTMLElement>('.satz-kopf[data-mount="karte"]')
    : null;
  const fadePx = (): number => {
    if (!satzKopf || satzKopf.offsetParent === null) {
      delete opts.container.dataset.karteFade;
      return 0;
    }
    const mapTop = opts.container.getBoundingClientRect().top;
    const fade = fadeBelowText(mapTop, satzKopf.getBoundingClientRect().bottom);
    // The cards and the viewport list read it back from here.
    opts.container.dataset.karteFade = String(fade);
    return fade;
  };
  /** The filter bar lies over the bottom of the full-screen map. It is fixed, so offsetParent is null. */
  const filterBarPx = (): number => {
    const bar = document.querySelector<HTMLElement>(".filter-leiste");
    return filterBarInset(
      bar ? bar.getBoundingClientRect() : null,
      opts.container.getBoundingClientRect().bottom,
    );
  };
  const stripCamera = () =>
    stripCameraFor({
      kreis,
      quartier,
      canvasPx: canvasPx(),
      config: kamera,
      reducedMotion: false,
      flat,
      fadePx: fadePx(),
    });
  const heroCamera = () => {
    if (heroLayout === null) {
      throw new Error("hero camera");
    }
    return heroCameraFor({
      layout: heroLayout,
      kreis,
      quartier,
      canvasPx: canvasPx(),
      config: kamera,
      reducedMotion,
      flat,
    });
  };
  const vollbildCamera = () =>
    vollbildCameraFor({
      kreis,
      quartier,
      canvasPx: canvasPx(),
      config: kamera,
      reducedMotion: false,
      flat,
      fadePx: fadePx(),
      coverBottomPx: filterBarPx(),
    });
  let areaBounds: [[number, number], [number, number]] | null = null;
  let cityBox: [[number, number], [number, number]] | null = null;
  let vollbild: ReturnType<typeof bindKarteVollbild> | null = null;
  /** Set where the cards are bound. The fullscreen map calls it once it is framed. */
  let showAuswahl: (ref: AuswahlRef | null) => void = () => {};
  const sole = soleEntityType(opts.features.features);
  maplibregl.setWorkerUrl(workerUrl);
  registerPmtilesProtocol();

  const rootStyle = getComputedStyle(document.documentElement);
  const { fill: pinFill, stroke: pinStroke } = resolveMapPinColors(
    opts.container.dataset.pinColor,
    opts.container.dataset.pinStrokeColor,
    rootStyle.getPropertyValue("--color-type-treffpunkt"),
    rootStyle.getPropertyValue("--color-ink"),
  );
  const markerColors = typeMarkerColors(
    (property) => rootStyle.getPropertyValue(property),
    pinFill,
    pinStroke,
  );
  const primary =
    rootStyle.getPropertyValue("--color-primary").trim() || "#7DC8E6";

  // The canvas is still the closed strip here. Fullscreen padding is taller
  // than that strip, so the first fit would miss and leave the world view.
  const openingCamera = strip ? stripCamera() : hero ? heroCamera() : null;
  const map = new maplibregl.Map({
    container: opts.container,
    style: { version: 8, sources: {}, layers: [] },
    ...((strip || hero) && openingCamera
      ? {
          ...(opts.initialBounds
            ? {
                bounds: opts.initialBounds,
                fitBoundsOptions: stripFitBoundsOptions(openingCamera),
              }
            : { center: [0, 0] as [number, number], zoom: 1 }),
          // MapLibre clamps pitch to 60 unless maxPitch is raised. The wide strip is 62.
          maxPitch: STRIP_MAX_PITCH,
          ...STRIP_MAP_GESTURES,
          boxZoom: false,
          dragRotate: false,
          touchPitch: false,
          attributionControl: false,
        }
      : {
          ...initialCameraOptions(opts.initialBounds),
          attributionControl: {
            compact: true,
            customAttribution: opts.attribution,
          },
        }),
  });

  if (strip || hero) map.getCanvas().tabIndex = canvasTabIndex(false);

  if (!strip && !hero && opts.initialBounds) {
    jumpToDefaultBounds(map, opts.initialBounds, mode);
  }

  const zoomLimit = opts.zoomOutBounds ?? opts.initialBounds;
  // After the map is fullscreen-sized. The closed strip is shorter and would be clamped.
  const limitZoomOut = (open: boolean) => {
    if (strip || hero) {
      map.getCanvas().tabIndex = canvasTabIndex(open);
      setSmallMapHidden(wrapEl, !open);
    }
    if (!zoomLimit) return;
    if (!open) {
      map.setMaxBounds(null);
      return;
    }
    map.resize();
    const canvas = map.getContainer();
    const camera = vollbildCamera();
    map.setMaxBounds(
      zoomOutLimit(
        zoomLimit,
        {
          width: canvas.clientWidth || window.innerWidth,
          height: Math.max(canvas.clientHeight, window.innerHeight),
        },
        camera.padding,
        camera.bearing,
      ),
    );
  };

  map.setStyle(opts.styleUrl, {
    transformStyle: styleWithLocalPmtiles(opts.styleUrl),
  });
  if (karteShowsNavigationControl(layout)) {
    map.addControl(new maplibregl.NavigationControl(), "top-right");
    const controlLabels: Record<string, string> = {
      "maplibregl-ctrl-zoom-in": "Hineinzoomen",
      "maplibregl-ctrl-zoom-out": "Herauszoomen",
      "maplibregl-ctrl-compass": "Norden",
    };
    for (const [className, label] of Object.entries(controlLabels)) {
      const button = map.getContainer().querySelector(`.${className}`);
      if (!(button instanceof HTMLElement)) {
        continue;
      }
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
    }
  }

  const bindSteuerung = (wrap: Element) => {
    const header = wrap.closest(".page-shell")?.querySelector(".site-header");
    const controls = wrap.querySelector<HTMLElement>("[data-karte-steuerung]");
    if (header instanceof HTMLElement && controls) {
      const place = () => {
        // bottom, not height: the header starts below the body margin.
        const below = Math.round(header.getBoundingClientRect().bottom) + 12;
        controls.style.setProperty("--karte-steuerung-top", `${below}px`);
      };
      place();
      window.addEventListener("resize", place);
      if (typeof ResizeObserver !== "undefined") {
        new ResizeObserver(place).observe(header);
      }
      // Fullscreen drops the body margin without resizing the header.
      new MutationObserver(place).observe(wrap, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }
    wrap
      .querySelector("[data-karte-zoom='in']")
      ?.addEventListener("click", () => {
        map.zoomIn();
      });
    wrap
      .querySelector("[data-karte-zoom='out']")
      ?.addEventListener("click", () => {
        map.zoomOut();
      });
    const neigung = wrap.querySelector<HTMLButtonElement>(
      "[data-karte-neigung]",
    );
    if (neigung) {
      neigung.setAttribute("aria-pressed", flat ? "true" : "false");
      neigung.setAttribute("aria-label", neigungToggleName(flat));
      neigung.addEventListener("click", () => {
        flat = neigung.getAttribute("aria-pressed") !== "true";
        neigung.setAttribute("aria-pressed", flat ? "true" : "false");
        neigung.setAttribute("aria-label", neigungToggleName(flat));
        const closed = hero ? heroCamera() : stripCamera();
        const pitch = (vollbild?.isOpen() ? vollbildCamera() : closed).pitch;
        if (reducedMotion) map.jumpTo({ pitch });
        else map.easeTo({ pitch });
      });
    }
  };

  if (strip) {
    const wrap = opts.container.closest("[data-karte-wrap]");
    if (wrap) bindSteuerung(wrap);
    const vergroessern = wrap?.querySelector<HTMLButtonElement>(
      "[data-karte-vergroessern]",
    );
    if (vergroessern && wrap instanceof HTMLElement) {
      vollbild = bindKarteVollbild({
        win: window,
        wrap,
        container: opts.container,
        button: vergroessern,
        map,
        cameraFor: (context) =>
          context === "vollbild" ? vollbildCamera() : stripCamera(),
        bounds: () => areaBounds,
        onOpenChange: limitZoomOut,
        toggleGestures: strip,
        reducedMotion: () =>
          window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        onAuswahl: (ref) => {
          showAuswahl(ref);
        },
      });
    }
    map.getCanvasContainer().addEventListener(
      "touchmove",
      (event) => {
        stripForwardsTouchMove(event);
      },
      { passive: true },
    );
  }

  if (hero) {
    const wrap = opts.container.closest("[data-karte-wrap]");
    if (wrap) bindSteuerung(wrap);
    const vergroessern = wrap?.querySelector<HTMLButtonElement>(
      "[data-karte-vergroessern]",
    );
    if (vergroessern && wrap instanceof HTMLElement) {
      vollbild = bindKarteVollbild({
        win: window,
        wrap,
        container: opts.container,
        button: vergroessern,
        map,
        cameraFor: (context) =>
          context === "vollbild" ? vollbildCamera() : heroCamera(),
        bounds: () => areaBounds,
        onOpenChange: limitZoomOut,
        toggleGestures: true,
        reducedMotion: () =>
          window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        onAuswahl: (ref) => {
          showAuswahl(ref);
        },
      });
    }
    map.getCanvasContainer().addEventListener(
      "touchmove",
      (event) => {
        stripForwardsTouchMove(event);
      },
      { passive: true },
    );
  }

  // The Filterleiste link loads the fullscreen URL; on this page it opens the map in place.
  if (vollbild) {
    const handle = vollbild;
    const vergroessern = opts.container
      .closest("[data-karte-wrap]")
      ?.querySelector<HTMLButtonElement>("[data-karte-vergroessern]");
    for (const link of document.querySelectorAll<HTMLAnchorElement>(
      "[data-karte-voll-oeffnen]",
    )) {
      link.addEventListener("click", (event) => {
        if (!vergroessern || handle.isOpen()) return;
        if (new URL(link.href).pathname !== window.location.pathname) return;
        event.preventDefault();
        vergroessern.click();
      });
    }
  }

  const list = opts.list;
  const emptyNote = opts.emptyNote;
  const back = opts.back;
  const bindViewportCards =
    list != null && emptyNote != null
      ? () => {
          const container = map.getContainer();
          const ring = viewportRing(map, viewportFadePx(container));
          if (
            !ring.every(
              ([lon, lat]) => Number.isFinite(lon) && Number.isFinite(lat),
            )
          ) {
            return;
          }
          const pinIds = new Set<string>();
          for (const feature of opts.features.features) {
            const id = feature.properties?.id;
            if (typeof id === "string") pinIds.add(id);
          }
          applyViewportCardFilter({
            list,
            pinIds,
            inBoundsIds: idsInPolygon(opts.features, ring),
            emptyNote,
          });
          if (back) dismissPinnedCardIfHidden(list, back);
        }
      : null;

  map.on("load", () => {
    const canvasName = mapCanvasName(opts.container.getAttribute("aria-label"));
    if (canvasName) map.getCanvas().setAttribute("aria-label", canvasName);
    if (
      (strip || hero) &&
      opts.container.getAttribute("data-karte-vollbild") !== "true"
    ) {
      map.getCanvas().tabIndex = canvasTabIndex(false);
    }
    if (hero) opts.container.dataset.karteGeladen = "true";
    let outlineBounds: [[number, number], [number, number]] | null = null;
    const quartierRaw = opts.container.dataset.quartier;
    if (quartierRaw) {
      try {
        const collection = JSON.parse(quartierRaw) as FeatureCollection;
        if (
          collection.type === "FeatureCollection" &&
          collection.features.length > 0
        ) {
          outlineBounds = featureCollectionBounds(collection);
          const paint = quartierOutlinePaint({
            fill:
              rootStyle.getPropertyValue("--color-primary-light").trim() ||
              "#cbe9f5",
            line: rootStyle.getPropertyValue("--color-ink").trim() || "#000000",
          });
          map.addSource("quartier-outline", {
            type: "geojson",
            data: collection,
          });
          map.addLayer({
            id: "quartier-outline-fill",
            type: "fill",
            source: "quartier-outline",
            paint: {
              "fill-color": paint.fillColor,
              "fill-opacity": paint.fillOpacity,
            },
          });
          map.addLayer({
            id: "quartier-outline-line",
            type: "line",
            source: "quartier-outline",
            paint: {
              "line-color": paint.lineColor,
              "line-width": paint.lineWidth,
            },
          });
        }
      } catch {
        // A bad embed leaves the basemap in place.
      }
    }
    let stackBeforeId: string | undefined;
    let narrow = cameraWidthFor(canvasPx()) === "schmal";
    const clusteredTypes: EntityTypeKey[] = [];
    for (const type of PIN_DRAW_ORDER) {
      const sourceId = pinSourceId(type);
      map.addSource(
        sourceId,
        pinSourceOptions(featuresOfType(opts.features, type), mode),
      );
      const offset = viewPinOffset(type, mode, sole);
      const { fill, stroke } = markerColors[type];
      const clustered = karteAddsClusterUi(
        mode,
        featuresOfType(opts.features, type).features.length,
      );
      map.addLayer(selectedRingLayerSpec(type, primary, offset));
      if (clustered) {
        clusteredTypes.push(type);
        // Both widths' discs, so a resize across 1024px only swaps layout.
        for (const marker of [
          ...clusterMarkerImages(type, fill, stroke, false),
          ...clusterMarkerImages(type, fill, stroke, true),
        ]) {
          if (!map.hasImage(marker.id)) {
            map.addImage(marker.id, marker.image, {
              pixelRatio: CLUSTER_MARKER_PIXEL_RATIO,
            });
          }
        }
        const cluster = clusterMarkerLayer(type, stroke, offset, false, narrow);
        if (stackBeforeId === undefined) stackBeforeId = cluster.id;
        map.addLayer(cluster);
        map.addLayer(clusterMarkerLayer(type, stroke, offset, true, narrow));
      }
      const pins = unclusteredPinLayerSpec(
        type,
        fill,
        stroke,
        offset,
        clustered,
      );
      if (stackBeforeId === undefined) stackBeforeId = pins.id;
      map.addLayer(pins);
    }
    if (clusteredTypes.length > 0) {
      map.on("resize", () => {
        const next = cameraWidthFor(canvasPx()) === "schmal";
        if (next === narrow) return;
        narrow = next;
        for (const type of clusteredTypes) {
          for (const selected of [false, true]) {
            const spec = clusterMarkerLayer(type, "", [0, 0], selected, narrow);
            map.setLayoutProperty(
              spec.id,
              "icon-image",
              spec.layout?.["icon-image"],
            );
            map.setLayoutProperty(
              spec.id,
              "text-size",
              spec.layout?.["text-size"],
            );
          }
        }
      });
    }
    map.addSource("stacks", {
      type: "geojson",
      data: stackPoints(opts.features.features),
    });
    const [nearRing, farRing] = stackRingLayers(
      [
        "match",
        ["get", "entitaet"],
        "aktivitaet",
        markerColors.aktivitaet.fill,
        "ressource",
        markerColors.ressource.fill,
        "treffpunkt",
        markerColors.treffpunkt.fill,
        markerColors.treffpunkt.fill,
      ],
      markerColors.treffpunkt.stroke,
    );
    // Farther ring first: both insert under the front pin, near ring in front.
    map.addLayer(farRing, stackBeforeId);
    map.addLayer(nearRing, stackBeforeId);

    const pins: Array<[number, number]> = [];
    const bounds = new maplibregl.LngLatBounds();
    for (const feature of opts.features.features) {
      if (feature.geometry?.type === "Point") {
        const [lon, lat] = feature.geometry.coordinates;
        if (typeof lon === "number" && typeof lat === "number") {
          pins.push([lon, lat]);
          bounds.extend([lon, lat]);
        }
      }
    }
    // Hero Kreis: the polygon passed as initialBounds. A drawn outline wins
    // on a filtered strip. Otherwise the pins inside the zoom-out city.
    cityBox = opts.zoomOutBounds ?? opts.initialBounds ?? null;
    areaBounds = fullscreenFrameBounds({
      kreisBounds: hero && kreis !== null ? (opts.initialBounds ?? null) : null,
      outlineBounds,
      pins,
      city: cityBox,
    });
    const fitClosedStrip = () => {
      const framed = areaBounds ?? opts.initialBounds;
      if (!framed) return;
      map.fitBounds(framed, stripFitBoundsOptions(stripCamera()));
    };
    if (!bounds.isEmpty()) {
      if (strip && vollbild?.isOpen()) {
        vollbild.frame(false);
      } else if (strip) {
        fitClosedStrip();
      } else if (hero) {
        // Start: the pins inside the city. Kreis: its outline.
        const area = areaBounds ?? opts.initialBounds ?? bounds;
        if (vollbild?.isOpen()) vollbild.frame(false);
        else map.fitBounds(area, stripFitBoundsOptions(heroCamera()));
      } else {
        const camera = map.cameraForBounds(bounds, FIT_BOUNDS);
        if (camera && typeof camera.zoom === "number") {
          map.easeTo({ ...camera, zoom: zoomAfterFit(camera.zoom, mode) });
        } else {
          fitBoundsThenApplyModeZoom(map, bounds, mode);
        }
      }
    } else if (opts.initialBounds) {
      if (strip && vollbild?.isOpen()) {
        vollbild.frame(false);
      } else if (strip) {
        fitClosedStrip();
      } else if (hero) {
        if (vollbild?.isOpen()) vollbild.frame(false);
        else {
          map.fitBounds(
            opts.initialBounds,
            stripFitBoundsOptions(heroCamera()),
          );
        }
      } else {
        jumpToDefaultBounds(map, opts.initialBounds, mode);
      }
    }

    if (strip) {
      let bucket = cameraWidthFor(
        opts.container.clientWidth || window.innerWidth,
      );
      map.on("resize", () => {
        const next = cameraWidthFor(
          opts.container.clientWidth || window.innerWidth,
        );
        if (next === bucket) return;
        bucket = next;
        if (vollbild?.isOpen()) {
          vollbild.frame(false);
          return;
        }
        fitClosedStrip();
      });
    }

    if (hero) {
      let bucket = cameraWidthFor(
        opts.container.clientWidth || window.innerWidth,
      );
      map.on("resize", () => {
        const next = cameraWidthFor(
          opts.container.clientWidth || window.innerWidth,
        );
        if (next === bucket) return;
        bucket = next;
        if (vollbild?.isOpen()) {
          vollbild.frame(false);
          return;
        }
        const area =
          areaBounds ??
          opts.initialBounds ??
          (bounds.isEmpty() ? null : bounds);
        if (area) map.fitBounds(area, stripFitBoundsOptions(heroCamera()));
      });
    }

    if (bindViewportCards) {
      map.once("idle", () => {
        bindViewportCards();
        map.on("moveend", bindViewportCards);
        map.on("resize", bindViewportCards);
      });
    }
  });

  if (mode !== "locator" && (kartePinsClickable(layout) || strip || hero)) {
    const fullscreenNow = () =>
      opts.container.getAttribute("data-karte-vollbild") === "true";
    const clusterLayerIds = PIN_DRAW_ORDER.flatMap((type) =>
      karteAddsClusterUi(
        mode,
        featuresOfType(opts.features, type).features.length,
      )
        ? [pinClusterLayerId(type), pinClusterSelectedLayerId(type)]
        : [],
    );
    const pointLayerIds = PIN_DRAW_ORDER.map((type) => pinPointLayerId(type));
    const ringLayerIds = PIN_DRAW_ORDER.map((type) =>
      selectedRingLayerId(type),
    );
    let openingPopup = false;
    let selectedMarker: MarkerFeatureRef | null = null;
    let stackIdle: (() => void) | null = null;
    const clearStackIdle = () => {
      if (!stackIdle) return;
      map.off("idle", stackIdle);
      stackIdle = null;
    };
    const paintSelection = (next: MarkerFeatureRef | null) => {
      selectedMarker = applyMarkerSelection(map, selectedMarker, next);
    };
    const paintOrtFromLink = (
      marker: MarkerFeatureRef | null,
      type: EntityTypeKey | null,
      coordinates: [number, number] | null,
    ) => {
      const clustered =
        type !== null &&
        karteAddsClusterUi(
          mode,
          featuresOfType(opts.features, type).features.length,
        );
      if (!clustered || type === null || coordinates === null) {
        paintSelection(marker);
        return;
      }
      const layerId = pinClusterLayerId(type);
      const read = () =>
        queryStackCluster({
          layerId,
          hasLayer: (id) => map.getLayer(id) !== undefined,
          query: (layers) => map.queryRenderedFeatures({ layers }),
          coordinates,
        });
      const clusterId = read();
      if (clusterId !== null) {
        paintSelection({ source: pinSourceId(type), id: clusterId });
        return;
      }
      paintSelection(marker);
      const handler = () => {
        stackIdle = null;
        const stillFront =
          marker === null
            ? selectedMarker === null
            : selectedMarker?.source === marker.source &&
              selectedMarker?.id === marker.id;
        if (!stillFront) return;
        const later = read();
        if (later === null) return;
        paintSelection({ source: pinSourceId(type), id: later });
      };
      stackIdle = handler;
      map.once("idle", handler);
    };
    const dismiss = () =>
      dismissCards({
        vollbild,
        container: opts.container,
        closeCards: () => {
          clearStackIdle();
          auswahl?.close();
          ortKarte?.close();
          paintSelection(null);
        },
      });
    const auswahl = bindAuswahl({
      map,
      container: opts.container,
      list: list ?? null,
      onDismiss: dismiss,
    });
    const ortKarte = bindOrtKarte({
      map,
      container: opts.container,
      features: opts.features,
      onDismiss: dismiss,
    });
    const cardOpen = () =>
      vollbild
        ? vollbild.auswahl() !== null
        : Boolean(auswahl?.isOpen() || ortKarte?.isOpen());
    const markerOffset = (type: EntityTypeKey | null): [number, number] =>
      type ? viewPinOffset(type, mode, sole) : [0, 0];
    const entityTypeOf = (value: unknown): EntityTypeKey | null =>
      PIN_DRAW_ORDER.find((type) => type === value) ?? null;

    const pointOf = (
      features: typeof opts.features.features,
      id: string | number | undefined,
    ): [number, number] | null => {
      const match =
        (id === undefined
          ? undefined
          : features.find((feature) => feature.properties?.id === id)) ??
        features.find((feature) => feature.geometry?.type === "Point");
      if (match?.geometry?.type !== "Point") return null;
      const coords = match.geometry.coordinates;
      if (!Array.isArray(coords)) return null;
      const lon = coords[0];
      const lat = coords[1];
      if (typeof lon !== "number" || typeof lat !== "number") return null;
      return [lon, lat];
    };
    showAuswahl = (ref) => {
      clearStackIdle();
      if (ref === null) {
        auswahl?.close();
        ortKarte?.close();
        paintSelection(null);
        return;
      }
      if (ref.kind === "ort") {
        const spot = opts.features.features.filter(
          (feature) => feature.properties?.ort === ref.ort,
        );
        const { type, radius } = ortAnchor({
          ref,
          spotTypes: new Set(spot.map((f) => f.properties?.entitaet)),
          clusters: (candidate) =>
            karteAddsClusterUi(
              mode,
              featuresOfType(opts.features, candidate).features.length,
            ),
          zoom: map.getZoom(),
        });
        auswahl?.close();
        const opened =
          ortKarte?.openOrt({
            ort: ref.ort,
            offset: markerOffset(type),
            radius,
          }) ?? false;
        if (opened) {
          if (ref.marker) paintSelection(ref.marker);
          else {
            const marker = markerForOrtLink({
              ort: ref.ort,
              features: spot,
              type,
            });
            paintOrtFromLink(marker, type, pointOf(spot, marker?.id));
          }
        } else if (!ortKarte?.isOpen()) paintSelection(null);
        return;
      }
      const pin = opts.features.features.find(
        (feature) => feature.properties?.id === ref.id,
      );
      if (pin?.geometry.type !== "Point") return;
      const [lon, lat] = pin.geometry.coordinates;
      if (typeof lon !== "number" || typeof lat !== "number") return;
      const pinType = entityTypeOf(pin.properties?.entitaet);
      ortKarte?.close();
      auswahl?.open(pin.properties, [lon, lat], markerOffset(pinType));
      paintSelection(
        pinType === null ? null : { source: pinSourceId(pinType), id: ref.id },
      );
    };
    /** In fullscreen the URL follows the card. Elsewhere the card just shows. */
    const selectAuswahl = (ref: AuswahlRef) => {
      if (vollbild) vollbild.selectAuswahl(ref);
      else showAuswahl(ref);
    };

    if (!vollbild) {
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && cardOpen()) dismiss();
      });
    }
    bindLeereKarteSchliesst({
      map,
      layerIds: [...clusterLayerIds, ...pointLayerIds, ...ringLayerIds],
      hitKeepsCard: markerClickKeepsCard,
      cardOpen,
      dismiss,
    });

    if (list && back) {
      back.querySelector("a")?.addEventListener("click", (event) => {
        event.preventDefault();
        dismissPinnedCard(list, back);
        scrollMapTarget(opts.container);
        focusMapCanvas(opts.container);
      });
      list.addEventListener("click", (event) => {
        const target = event.target;
        const clickTarget =
          target instanceof Element
            ? target
            : target instanceof Node
              ? target.parentElement
              : null;
        if (!clickLeavesPinnedCard(list, clickTarget)) return;
        event.preventDefault();
        dismissPinnedCard(list, back);
      });
    }

    let clusterClick = false;
    const openCluster = async (feature: MapGeoJSONFeature) => {
      if (feature.geometry.type !== "Point") return;
      if (clusterClick) return;
      clusterClick = true;
      queueMicrotask(() => {
        clusterClick = false;
      });
      const action = pinClickAction({
        strip: strip || hero,
        fullscreen: fullscreenNow(),
        hasCardTarget: false,
      });
      if (action === "vollbild" && !vollbild) return;
      const clusterId = feature.properties?.cluster_id;
      const sourceId = feature.source;
      if (typeof clusterId !== "number" || typeof sourceId !== "string") {
        return;
      }

      const source = map.getSource(sourceId) as GeoJSONSource;
      // A cluster of pins at one spot never splits: it is a stack.
      const ort = await ortKarte?.ortOfCluster({ source, clusterId });
      if (ort) {
        selectAuswahl({
          kind: "ort",
          ort,
          type: typeFromPinSource(sourceId),
          radius: "stapel",
          marker: { source: sourceId, id: clusterId },
        });
        return;
      }
      // The closed strip has no gesture for a cluster of different places.
      if (action === "vollbild") return;
      if (cardOpen()) dismiss();
      const zoom = await source.getClusterExpansionZoom(clusterId);
      revealCluster(
        map,
        {
          center: feature.geometry.coordinates as [number, number],
          zoom,
        },
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      );
    };
    /** A click on empty small map opens it full screen, centred on that spot. */
    const openFullscreenAt = (point: { x: number; y: number }) => {
      vollbild?.openCentredOn(map.unproject([point.x, point.y]));
    };
    const openAt = (point: { x: number; y: number }, fromKeyboard: boolean) => {
      const hasLayer = (id: string) => map.getLayer(id) !== undefined;
      const clusters = presentLayerIds(clusterLayerIds, hasLayer);
      const points = presentLayerIds(pointLayerIds, hasLayer);
      const rings = presentLayerIds(ringLayerIds, hasLayer);
      const at = [point.x, point.y] as [number, number];
      const clusterHit =
        clusters.length === 0
          ? undefined
          : map
              .queryRenderedFeatures(at, { layers: clusters })
              .find(
                (candidate) =>
                  candidate.geometry.type === "Point" &&
                  markerClickKeepsCard(candidate),
              );
      if (clusterHit) {
        // A pointer click is handled by the cluster layer. The keyboard has no layer event.
        if (fromKeyboard) void openCluster(clusterHit);
        return;
      }
      if (openingPopup) return;
      if (points.length === 0 && rings.length === 0) return;
      const hits = map
        .queryRenderedFeatures(pinHitQueryBox(point), {
          layers: [...points, ...rings],
        })
        .filter(markerClickKeepsCard);
      const clicked = hits.find(
        (candidate) => candidate.geometry.type === "Point",
      );
      if (clicked?.geometry.type !== "Point") {
        if (!fromKeyboard && (strip || hero) && !fullscreenNow()) {
          openFullscreenAt(point);
        }
        return;
      }
      openingPopup = true;
      queueMicrotask(() => {
        openingPopup = false;
      });
      const [lon, lat] = clicked.geometry.coordinates;
      if (typeof lon !== "number" || typeof lat !== "number") return;

      const pinId = clicked.properties?.id;
      const layerId = clicked.layer?.id;
      const action = pinClickAction({
        strip: strip || hero,
        fullscreen: fullscreenNow(),
        hasCardTarget: Boolean(list && back && typeof pinId === "string"),
      });
      if (action === "vollbild" && !vollbild) return;
      const pinType = typeFromPointLayer(
        typeof layerId === "string" ? layerId : "",
      );
      if (typeof pinId === "string") {
        const ort = ortKarte?.ortOfPin({ pinId, type: pinType });
        if (ort) {
          selectAuswahl({
            kind: "ort",
            ort,
            type: pinType,
            radius: "pin",
            marker:
              pinType === null
                ? undefined
                : { source: pinSourceId(pinType), id: pinId },
          });
          return;
        }
        if (auswahl && isSinglePin(clicked.properties)) {
          selectAuswahl({ kind: "pin", id: pinId });
          return;
        }
      }
      if (action === "vollbild") return;
      if (action === "card" && list && back && typeof pinId === "string") {
        const card = revealPinnedCard({ list, id: pinId, back });
        if (!card) return;
        scrollMapTarget(card);
        card.querySelector("a")?.focus({ preventScroll: true });
        return;
      }

      const type = typeFromPointLayer(
        typeof layerId === "string" ? layerId : "",
      );
      const entries = popupEntries(hits);
      if (entries.length === 0) return;
      const popup = document.createElement("div");
      const popupList = document.createElement("ul");
      for (const entry of entries) {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = entry.href;
        link.textContent = entry.titel;
        item.append(link);
        popupList.append(item);
      }
      popup.append(popupList);

      const anchor = offsetLngLat(
        [lon, lat],
        type === null ? [0, 0] : viewPinOffset(type, mode, sole),
        (lngLat) => map.project(lngLat),
        (point) => {
          const lngLat = map.unproject([point.x, point.y]);
          return { lng: lngLat.lng, lat: lngLat.lat };
        },
      );
      new maplibregl.Popup().setLngLat(anchor).setDOMContent(popup).addTo(map);
    };
    for (const layerId of clusterLayerIds) {
      map.on("click", layerId, (event) => {
        const feature = event.features?.find(
          (candidate) =>
            candidate.geometry.type === "Point" &&
            markerClickKeepsCard(candidate),
        );
        // The hidden disc still hits. Ignore it so the visible one can run.
        if (!feature) return;
        void openCluster(feature);
      });
    }

    map.on("click", (event) => {
      openAt(event.point, false);
    });
    opts.container.addEventListener("keydown", (event) => {
      const target = event.target;
      const onControl =
        target instanceof Element &&
        target.closest("a, button, input, select, textarea, summary") !== null;
      if (!mapKeyShouldActivate(event.key, fullscreenNow(), onControl)) return;
      event.preventDefault();
      const canvas = map.getCanvas();
      openAt({ x: canvas.clientWidth / 2, y: canvas.clientHeight / 2 }, true);
    });

    let pointerToken = 0;
    const syncPointer = (point: maplibregl.PointLike) => {
      const token = ++pointerToken;
      const layers = presentLayerIds(
        [...clusterLayerIds, ...pointLayerIds],
        (id) => map.getLayer(id) !== undefined,
      );
      const hits =
        layers.length === 0
          ? []
          : map
              .queryRenderedFeatures(point, { layers })
              .filter(markerClickKeepsCard);
      const clusterHits = hits.filter((feature) => {
        const id = feature.layer?.id;
        return typeof id === "string" && clusterLayerIds.includes(id);
      });
      const action = pinClickAction({
        strip: strip || hero,
        fullscreen: fullscreenNow(),
        hasCardTarget: false,
      });
      const decision = pointerForHits({
        clusterHits: clusterHits.length,
        otherHits: hits.length - clusterHits.length,
        vollbild: action === "vollbild",
      });
      if (decision === "pointer") {
        map.getCanvas().style.cursor = "pointer";
        return;
      }
      if (decision === "clear") {
        map.getCanvas().style.cursor = "";
        return;
      }
      void (async () => {
        let stack = false;
        for (const feature of clusterHits) {
          const clusterId = feature.properties?.cluster_id;
          const sourceId = feature.source;
          if (
            typeof clusterId !== "number" ||
            typeof sourceId !== "string" ||
            ortKarte === null
          ) {
            continue;
          }
          const source = map.getSource(sourceId) as GeoJSONSource;
          const ort = await ortKarte.ortOfCluster({ source, clusterId });
          if (pointerToken !== token) return;
          if (ort) {
            stack = true;
            break;
          }
        }
        if (pointerToken !== token) return;
        map.getCanvas().style.cursor = clusterHoverPointer({
          action,
          stack,
        })
          ? "pointer"
          : "";
      })();
    };
    for (const layer of [...clusterLayerIds, ...pointLayerIds]) {
      map.on("mouseenter", layer, (event) => {
        if (
          clusterLayerIds.includes(layer) &&
          !event.features?.some(markerClickKeepsCard)
        ) {
          return;
        }
        syncPointer(event.point);
      });
      map.on("mouseleave", layer, (event) => {
        const sibling = clusterSiblingLayerId(layer);
        const siblingStill =
          sibling !== null &&
          map.getLayer(sibling) !== undefined &&
          map
            .queryRenderedFeatures(event.point, { layers: [sibling] })
            .some(markerClickKeepsCard);
        if (!pointerLeaveClearsCursor(siblingStill)) return;
        syncPointer(event.point);
      });
    }
  }

  return map;
}

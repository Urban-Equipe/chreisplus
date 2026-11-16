import type { FeatureCollection } from "geojson";
import type { Map as MapLibreMap } from "maplibre-gl";
import { bindAuswahl, bindOrtKarte } from "../src/scripts/karte-auswahl";
import {
  type AuswahlRef,
  bindKarteVollbild,
  bindLeereKarteSchliesst,
} from "../src/scripts/karte-vollbild";

type LngLatBox = [[number, number], [number, number]];

type Call =
  | {
      type: "easeTo" | "jumpTo";
      pitch: number;
      center?: { lng: number; lat: number };
    }
  | {
      type: "fit";
      pitch: number;
      paddingTop: number;
      duration: number;
      bearing: number;
      bounds: LngLatBox;
      zoom: number;
      visible: LngLatBox;
    };

/** Pixels per degree. The mock map is flat and unrotated. */
const SCALE = 20000;
const TILE_SIZE = 512;
const center = { lng: 8.5, lat: 47.3 };
let zoom = 0;
let visible: LngLatBox | null = null;

/** Kreis 2, the published polygon. The fullscreen fit frames this, not the pins. */
const KREIS_2: LngLatBox = [
  [8.5006, 47.3202],
  [8.5539, 47.3695],
];
const clicks: Array<(event: { point: unknown }) => void> = [];
let hits = 0;

function size() {
  const box = document.querySelector("[data-karte]")?.getBoundingClientRect();
  return { width: box?.width ?? 0, height: box?.height ?? 0 };
}

function pin(
  id: string,
  titel: string,
  entitaet: string,
  ort: string,
  lng: number,
  lat: number,
) {
  return {
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: [lng, lat] },
    properties: { id, titel, entitaet, ort, href: `/${entitaet}/${id}/` },
  };
}

const features: FeatureCollection = {
  type: "FeatureCollection",
  features: [
    pin("p1", "Muraltengut", "treffpunkt", "p1", 8.5, 47.3),
    // Near the top edge: the card needs a pan to bring the marker into view.
    pin("p-top", "Obenauf", "aktivitaet", "p-top", 8.5, 47.312),
    pin("p2", "Werkstatt", "ressource", "p2", 8.51, 47.3),
    pin("gz", "GZ Wollishofen", "treffpunkt", "gz", 8.49, 47.29),
    pin("a1", "Yoga", "aktivitaet", "gz", 8.49, 47.29),
    pin("a2", "Malen", "aktivitaet", "gz", 8.49, 47.29),
    pin("g1", "Werkbank", "ressource", "geo:47.31,8.52", 8.52, 47.31),
    pin("g2", "Pinsel", "ressource", "geo:47.31,8.52", 8.52, 47.31),
  ],
};

const calls: Call[] = [];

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

function asBox(value: unknown): LngLatBox | null {
  if (!Array.isArray(value) || value.length !== 2) return null;
  const sw = value[0];
  const ne = value[1];
  if (!Array.isArray(sw) || !Array.isArray(ne)) return null;
  const west = sw[0];
  const south = sw[1];
  const east = ne[0];
  const north = ne[1];
  if (
    typeof west !== "number" ||
    typeof south !== "number" ||
    typeof east !== "number" ||
    typeof north !== "number"
  ) {
    return null;
  }
  return [
    [west, south],
    [east, north],
  ];
}

/**
 * One Mercator zoom, the tighter axis, same idea as zoomOutLimit.
 * Bearing rotates the bounds. Returns null when the canvas cannot hold the padding.
 */
function mercatorFit(
  bounds: LngLatBox,
  viewport: { width: number; height: number },
  padding: { top: number; right: number; bottom: number; left: number },
  bearing: number,
  maxZoom: number,
): { zoom: number; visible: LngLatBox } | null {
  const [[west, south], [east, north]] = bounds;
  const innerW = viewport.width - padding.left - padding.right;
  const innerH = viewport.height - padding.top - padding.bottom;
  if (innerW < 80 || innerH < 80 || east <= west || north <= south) return null;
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
  const fitted = Math.min(
    Math.log2(innerW / (fittedW * TILE_SIZE)),
    Math.log2(innerH / (fittedH * TILE_SIZE)),
    maxZoom,
  );
  const world = TILE_SIZE * 2 ** fitted;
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
  return {
    zoom: fitted,
    visible: [
      [
        longitudeFromMercator(Math.min(...viewXs)),
        latitudeFromMercator(Math.max(...viewYs)),
      ],
      [
        longitudeFromMercator(Math.max(...viewXs)),
        latitudeFromMercator(Math.min(...viewYs)),
      ],
    ],
  };
}

function handler() {
  return {
    enabled: false,
    enable() {
      this.enabled = true;
    },
    disable() {
      this.enabled = false;
    },
  };
}

const map = {
  loaded: () => true,
  resize() {},
  fitBounds(
    bounds: unknown,
    options: {
      pitch: number;
      padding: { top: number; right: number; bottom: number; left: number };
      bearing: number;
      duration: number;
      maxZoom: number;
    },
  ) {
    const { height, width } = size();
    // A fit while the canvas is still the strip is not the fullscreen frame.
    if (height < window.innerHeight - 1) return;
    const box = asBox(bounds);
    if (!box) return;
    const fitted = mercatorFit(
      box,
      { width, height },
      options.padding,
      options.bearing,
      options.maxZoom,
    );
    if (!fitted) return;
    zoom = fitted.zoom;
    visible = fitted.visible;
    calls.push({
      type: "fit",
      pitch: options.pitch,
      paddingTop: options.padding.top,
      duration: options.duration,
      bearing: options.bearing,
      bounds: box,
      zoom: fitted.zoom,
      visible: fitted.visible,
    });
  },
  getZoom: () => zoom,
  visibleBounds: () => visible,
  easeTo(camera: { pitch?: number; center?: { lng: number; lat: number } }) {
    calls.push({
      type: "easeTo",
      pitch: camera.pitch ?? -1,
      center: camera.center,
    });
    if (camera.center) Object.assign(center, camera.center);
  },
  jumpTo(camera: { pitch?: number; center?: { lng: number; lat: number } }) {
    calls.push({
      type: "jumpTo",
      pitch: camera.pitch ?? -1,
      center: camera.center,
    });
    if (camera.center) Object.assign(center, camera.center);
  },
  getCanvas: () => {
    const { width, height } = size();
    return { width, height, clientWidth: width, clientHeight: height };
  },
  getCenter: () => ({ ...center }),
  project(lngLat: [number, number]) {
    const { width, height } = size();
    return {
      x: width / 2 + (lngLat[0] - center.lng) * SCALE,
      y: height / 2 - (lngLat[1] - center.lat) * SCALE,
    };
  },
  unproject(point: [number, number]) {
    const { width, height } = size();
    return {
      lng: center.lng + (point[0] - width / 2) / SCALE,
      lat: center.lat - (point[1] - height / 2) / SCALE,
    };
  },
  on(type: string, listener: (event: { point: unknown }) => void) {
    if (type === "click") clicks.push(listener);
  },
  off() {},
  getLayer: () => ({}),
  queryRenderedFeatures: () => new Array(hits).fill({}),
  dragPan: handler(),
  scrollZoom: handler(),
  touchZoomRotate: handler(),
  keyboard: handler(),
  doubleClickZoom: handler(),
  boxZoom: handler(),
  dragRotate: handler(),
  touchPitch: handler(),
};

declare global {
  interface Window {
    __karteCalls: Call[];
    __karteMap: typeof map;
    __boot: number;
    /** What the click handlers of the client do for a pin of this id and type. */
    __tapPin(id: string, type: string): void;
    /** A click on the map. `onPin` says a pin sits under it. */
    __tapMap(onPin: boolean): void;
  }
}

window.__karteCalls = calls;
window.__karteMap = map;
window.__boot = 1;

const wrap = document.querySelector<HTMLElement>("[data-karte-wrap]");
const container = document.querySelector<HTMLElement>("[data-karte]");
const button = document.querySelector<HTMLButtonElement>(
  "[data-karte-vergroessern]",
);
if (wrap && container && button) {
  const auswahl = bindAuswahl({
    map,
    container,
    list: null,
    onDismiss: () => vollbild.closeAuswahl(),
  });
  const ortKarte = bindOrtKarte({
    map: map as unknown as MapLibreMap,
    container,
    features,
    onDismiss: () => vollbild.closeAuswahl(),
  });
  const vollbild = bindKarteVollbild({
    onAuswahl(ref) {
      if (ref === null) {
        auswahl?.close();
        ortKarte?.close();
      } else if (ref.kind === "ort") {
        auswahl?.close();
        ortKarte?.openOrt({ ort: ref.ort, offset: [0, 0], radius: "pin" });
      } else {
        const found = features.features.find(
          (f) => f.properties?.id === ref.id,
        );
        if (found?.geometry.type !== "Point") return;
        const [lng, lat] = found.geometry.coordinates;
        ortKarte?.close();
        auswahl?.open(found.properties, [lng ?? 0, lat ?? 0], [0, 0]);
      }
    },
    win: window,
    wrap,
    container,
    button,
    map,
    cameraFor(context) {
      if (context === "vollbild") {
        return {
          bearing: 78,
          pitch: 45,
          padding: { top: 290, right: 160, bottom: 230, left: 160 },
        };
      }
      return {
        bearing: 78,
        pitch: 62,
        padding: { top: 200, right: 24, bottom: 24, left: 24 },
      };
    },
    bounds: () => KREIS_2,
    toggleGestures: true,
    reducedMotion: () =>
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  });

  bindLeereKarteSchliesst({
    map,
    layerIds: ["unclustered-treffpunkt"],
    cardOpen: () => vollbild.auswahl() !== null,
    dismiss: () => vollbild.closeAuswahl(),
  });
  window.__tapPin = (id, type) => {
    const ort = ortKarte?.ortOfPin({ pinId: id, type });
    const ref: AuswahlRef = ort ? { kind: "ort", ort } : { kind: "pin", id };
    vollbild.selectAuswahl(ref);
  };
  window.__tapMap = (onPin) => {
    hits = onPin ? 1 : 0;
    for (const listener of clicks) listener({ point: { x: 1, y: 1 } });
  };
}

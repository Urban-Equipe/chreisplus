import type { FeatureCollection } from "geojson";
import type { Map as MapLibreMap } from "maplibre-gl";
import { bindAuswahl, bindOrtKarte } from "../src/scripts/karte-auswahl";
import {
  type AuswahlRef,
  bindKarteVollbild,
  bindLeereKarteSchliesst,
} from "../src/scripts/karte-vollbild";

type Call =
  | {
      type: "easeTo" | "jumpTo";
      pitch: number;
      center?: { lng: number; lat: number };
    }
  | { type: "fit"; pitch: number; paddingTop: number; duration: number };

/** Pixels per degree. The mock map is flat and unrotated. */
const SCALE = 20000;
const center = { lng: 8.5, lat: 47.3 };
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
    _bounds: unknown,
    options: {
      pitch: number;
      padding: { top: number };
      bearing: number;
      duration: number;
    },
  ) {
    calls.push({
      type: "fit",
      pitch: options.pitch,
      paddingTop: options.padding.top,
      duration: options.duration,
    });
  },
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
  on(_type: "click", listener: (event: { point: unknown }) => void) {
    clicks.push(listener);
  },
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
    bounds: () => ({ ok: true }),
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

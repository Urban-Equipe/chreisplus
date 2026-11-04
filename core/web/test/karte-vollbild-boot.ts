import { bindKarteVollbild } from "../src/scripts/karte-vollbild";

type Call =
  | { type: "easeTo" | "jumpTo"; pitch: number }
  | { type: "fit"; pitch: number; paddingTop: number };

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
  cameraForBounds(
    _bounds: unknown,
    options: { pitch: number; padding: { top: number }; bearing: number },
  ) {
    calls.push({
      type: "fit",
      pitch: options.pitch,
      paddingTop: options.padding.top,
    });
    return {
      center: [8.54, 47.37],
      zoom: 12,
      bearing: options.bearing,
      pitch: options.pitch,
    };
  },
  easeTo(camera: { pitch?: number }) {
    calls.push({ type: "easeTo", pitch: camera.pitch ?? -1 });
  },
  jumpTo(camera: { pitch?: number }) {
    calls.push({ type: "jumpTo", pitch: camera.pitch ?? -1 });
  },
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
  bindKarteVollbild({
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
}

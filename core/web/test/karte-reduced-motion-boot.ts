import type { CameraConfig } from "../src/lib/karte/camera";
import { mountKarte } from "../src/scripts/karte-client";

declare global {
  interface Window {
    __kartePitch: number;
    __karteReady: boolean;
  }
}

const kamera: CameraConfig = {
  stadt: { breit: -10, schmal: -10 },
  kreis: new Map([[2, { breit: 78, schmal: -12 }]]),
};

const container = document.querySelector<HTMLElement>("[data-karte]");
if (container) {
  const map = mountKarte({
    container,
    features: {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          geometry: { type: "Point", coordinates: [8.54, 47.37] },
          properties: {
            id: "park",
            entitaet: "treffpunkt",
            titel: "Park",
          },
        },
      ],
    },
    styleUrl: "/style.json",
    initialBounds: [
      [8.5, 47.3],
      [8.6, 47.4],
    ],
    mode: "browse",
    layout: "streifen",
    kreis: 2,
    kamera,
  });
  map.once("idle", () => {
    window.__kartePitch = map.getPitch();
    window.__karteReady = true;
  });
}

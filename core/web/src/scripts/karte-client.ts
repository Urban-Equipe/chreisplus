import type { FeatureCollection } from "geojson";
import type { GeoJSONSource, StyleSpecification } from "maplibre-gl";
import * as maplibregl from "maplibre-gl";
// MapLibre derives its worker URL from import.meta.url at runtime, which no
// bundler can discover, so point it at a worker Vite actually emits.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { Protocol } from "pmtiles";
import { resolveMapPinColors } from "../lib/karte/pin-colors";
import { popupEntries } from "../lib/karte/popup";
import {
  applyViewportCardFilter,
  idsInBounds,
} from "../lib/karte/viewport-cards";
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
    layers: [...next.layers, ...runtimeLayers],
  };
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
const DEFAULT_VIEW_ZOOM_PULLBACK = 2;

export type KarteMode = "browse" | "locator";

export function pinSourceOptions(
  features: FeatureCollection,
  mode: KarteMode,
): {
  type: "geojson";
  data: FeatureCollection;
  cluster: boolean;
  clusterMaxZoom?: number;
  clusterRadius?: number;
} {
  if (mode === "locator") {
    return { type: "geojson", data: features, cluster: false };
  }
  return {
    type: "geojson",
    data: features,
    cluster: true,
    clusterMaxZoom: 14,
    clusterRadius: 40,
  };
}

export function karteAddsClusterUi(mode: KarteMode): boolean {
  return mode === "browse";
}

export function zoomForDefaultView(fittedZoom: number): number {
  return Math.max(0, fittedZoom - DEFAULT_VIEW_ZOOM_PULLBACK);
}

export function zoomAfterFit(fittedZoom: number, mode: KarteMode): number {
  return mode === "locator" ? fittedZoom : zoomForDefaultView(fittedZoom);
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

export function mountKarte(opts: {
  container: HTMLElement;
  features: FeatureCollection;
  styleUrl: string;
  attribution?: string;
  initialBounds?: [[number, number], [number, number]];
  list?: HTMLElement | null;
  emptyNote?: HTMLElement | null;
  mode?: KarteMode;
}): maplibregl.Map {
  const mode: KarteMode = opts.mode ?? "browse";
  maplibregl.setWorkerUrl(workerUrl);
  registerPmtilesProtocol();

  const rootStyle = getComputedStyle(document.documentElement);
  const { fill: pinFill, stroke: pinStroke } = resolveMapPinColors(
    opts.container.dataset.pinColor,
    opts.container.dataset.pinStrokeColor,
    rootStyle.getPropertyValue("--color-type-treffpunkt-marker"),
    rootStyle.getPropertyValue("--color-type-treffpunkt-marker-text"),
  );

  const map = new maplibregl.Map({
    container: opts.container,
    style: { version: 8, sources: {}, layers: [] },
    ...initialCameraOptions(opts.initialBounds),
    attributionControl: {
      compact: true,
      customAttribution: opts.attribution,
    },
  });

  if (opts.initialBounds) jumpToDefaultBounds(map, opts.initialBounds, mode);

  map.setStyle(opts.styleUrl, {
    transformStyle: styleWithLocalPmtiles(opts.styleUrl),
  });
  map.addControl(new maplibregl.NavigationControl(), "top-right");

  const list = opts.list;
  const emptyNote = opts.emptyNote;
  const bindViewportCards =
    list != null && emptyNote != null
      ? () => {
          const box = map.getBounds();
          const west = box.getWest();
          const south = box.getSouth();
          const east = box.getEast();
          const north = box.getNorth();
          if (
            !Number.isFinite(west) ||
            !Number.isFinite(south) ||
            !Number.isFinite(east) ||
            !Number.isFinite(north)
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
            inBoundsIds: idsInBounds(opts.features, {
              west,
              south,
              east,
              north,
            }),
            emptyNote,
          });
        }
      : null;

  map.on("load", () => {
    map.addSource("pins", pinSourceOptions(opts.features, mode));

    if (karteAddsClusterUi(mode)) {
      map.addLayer({
        id: "clusters",
        type: "circle",
        source: "pins",
        filter: ["has", "point_count"],
        paint: {
          "circle-color": pinFill,
          "circle-radius": ["step", ["get", "point_count"], 18, 10, 24, 40, 30],
          "circle-stroke-color": pinStroke,
          "circle-stroke-width": 2,
        },
      });
    }

    const unclusteredLayer: maplibregl.CircleLayerSpecification = {
      id: "unclustered-point",
      type: "circle",
      source: "pins",
      paint: {
        "circle-color": pinFill,
        "circle-radius": 7,
        "circle-stroke-width": 2,
        "circle-stroke-color": pinStroke,
      },
    };
    if (karteAddsClusterUi(mode)) {
      unclusteredLayer.filter = ["!", ["has", "point_count"]];
    }
    map.addLayer(unclusteredLayer);

    const bounds = new maplibregl.LngLatBounds();
    for (const feature of opts.features.features) {
      if (feature.geometry?.type === "Point") {
        const [lon, lat] = feature.geometry.coordinates;
        if (typeof lon === "number" && typeof lat === "number")
          bounds.extend([lon, lat]);
      }
    }
    if (!bounds.isEmpty()) {
      const camera = map.cameraForBounds(bounds, FIT_BOUNDS);
      if (camera && typeof camera.zoom === "number") {
        map.easeTo({ ...camera, zoom: zoomAfterFit(camera.zoom, mode) });
      } else {
        fitBoundsThenApplyModeZoom(map, bounds, mode);
      }
    } else if (opts.initialBounds) {
      jumpToDefaultBounds(map, opts.initialBounds, mode);
    }

    if (bindViewportCards) {
      map.once("idle", () => {
        bindViewportCards();
        map.on("moveend", bindViewportCards);
        map.on("resize", bindViewportCards);
      });
    }
  });

  if (karteAddsClusterUi(mode)) {
    map.on("click", "clusters", async (event) => {
      const feature = map.queryRenderedFeatures(event.point, {
        layers: ["clusters"],
      })[0];
      const clusterId = feature?.properties?.cluster_id;
      if (typeof clusterId !== "number" || feature.geometry.type !== "Point")
        return;

      const source = map.getSource("pins") as GeoJSONSource;
      const zoom = await source.getClusterExpansionZoom(clusterId);
      map.easeTo({
        center: feature.geometry.coordinates as [number, number],
        zoom,
      });
    });

    map.on("click", "unclustered-point", (event) => {
      const feature = event.features?.find(
        (candidate) => candidate.geometry.type === "Point",
      );
      if (feature?.geometry.type !== "Point") return;

      const entries = popupEntries(event.features);
      if (entries.length === 0) return;
      const popup = document.createElement("div");
      const list = document.createElement("ul");
      for (const entry of entries) {
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.href = entry.href;
        link.textContent = entry.titel;
        item.append(link);
        list.append(item);
      }
      popup.append(list);

      new maplibregl.Popup()
        .setLngLat(feature.geometry.coordinates as [number, number])
        .setDOMContent(popup)
        .addTo(map);
    });

    for (const layer of ["clusters", "unclustered-point"]) {
      map.on("mouseenter", layer, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", layer, () => {
        map.getCanvas().style.cursor = "";
      });
    }
  }

  return map;
}

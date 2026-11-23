import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { staticFilterPathsWithHits } from "../src/lib/filter/enumerate";
import { buildMapFeatures } from "../src/lib/karte/features";
import { kartePageTitle } from "../src/lib/karte/heading";
import {
  karteFilterPath,
  karteHubPath,
  toggleKarteHref,
  toggleListeHref,
} from "../src/lib/karte/paths";
import { popupEntries } from "../src/lib/karte/popup";
import { resolveMapPin } from "../src/lib/karte/resolve-pin";
import { karteLocs } from "../src/lib/karte/sitemap";
import type { JoinedEntity } from "../src/lib/types";
import {
  applyMarkerSelection,
  canvasTabIndex,
  clusterMarkerImage,
  clusterMarkerLayer,
  clusterSiblingLayerId,
  mapCanvasName,
  mapKeyShouldActivate,
  markerClickKeepsCard,
  markerForOrtLink,
  pinHitQueryBox,
  pinPointUsesSymbolLayer,
  pointerForHits,
  pointerLeaveClearsCursor,
  presentLayerIds,
  queryStackCluster,
  revealCluster,
  selectedRingLayerId,
  selectedRingLayerSpec,
  stackPoints,
  stackRingLayers,
  typeFromPointLayer,
  unclusteredPinLayerSpec,
} from "../src/scripts/karte-client";
import { webRoot } from "./helpers/build-harness";

function ent(partial: Record<string, unknown>): JoinedEntity {
  return {
    id: "x",
    external_id: "x",
    source: "s",
    last_seen: null,
    first_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "treffpunkt",
    slug: "x",
    titel: { de: "X" },
    ...partial,
  } as JoinedEntity;
}

describe("resolveMapPin", () => {
  const park = ent({
    id: "tp_park",
    entitaet: "treffpunkt",
    slug: "park",
    titel: { de: "Park" },
    lat: 47.38,
    lon: 8.54,
  });
  const byId = new Map<string, JoinedEntity>([[park.id, park]]);

  it("uses own coordinates", () => {
    const pin = resolveMapPin(
      ent({
        id: "ak_own",
        entitaet: "aktivitaet",
        slug: "own",
        lat: 47.4,
        lon: 8.5,
        treffpunkt_id: null,
      }),
      byId,
      "/",
    );
    expect(pin).toMatchObject({
      lat: 47.4,
      lon: 8.5,
      href: "/de/aktivitaet/own/",
    });
  });

  it("inherits treffpunkt coordinates", () => {
    const pin = resolveMapPin(
      ent({
        id: "ak_woche",
        entitaet: "aktivitaet",
        slug: "woche",
        treffpunkt_id: "tp_park",
        lat: null,
        lon: null,
      }),
      byId,
      "/",
    );
    expect(pin).toMatchObject({
      lat: 47.38,
      lon: 8.54,
      href: "/de/aktivitaet/woche/",
    });
  });

  it("inherits organisation coordinates", () => {
    const haus = ent({
      id: "og_haus",
      entitaet: "organisation",
      slug: "haus",
      name: "Haus",
      lat: 47.39,
      lon: 8.55,
      titel: undefined,
    });
    const pin = resolveMapPin(
      ent({
        id: "ak_kurs",
        entitaet: "aktivitaet",
        slug: "kurs",
        organisation_id: "og_haus",
        treffpunkt_id: null,
        lat: null,
        lon: null,
      }),
      new Map([[haus.id, haus]]),
      "/",
    );
    expect(pin).toMatchObject({
      lat: 47.39,
      lon: 8.55,
      href: "/de/aktivitaet/kurs/",
    });
  });

  it("does not pin at the organisation seat when a treffpunkt is linked", () => {
    const park = ent({
      id: "tp_park",
      entitaet: "treffpunkt",
      slug: "park",
      titel: { de: "Park" },
    });
    const haus = ent({
      id: "og_haus",
      entitaet: "organisation",
      slug: "haus",
      name: "Haus",
      lat: 47.39,
      lon: 8.55,
      titel: undefined,
    });
    expect(
      resolveMapPin(
        ent({
          id: "ak_kurs",
          entitaet: "aktivitaet",
          slug: "kurs",
          organisation_id: "og_haus",
          treffpunkt_id: "tp_park",
          lat: null,
          lon: null,
        }),
        new Map([
          [park.id, park],
          [haus.id, haus],
        ]),
        "/",
      ),
    ).toBeNull();
  });

  it("inherits og_{source} organisation coordinates when organisation_id is absent", () => {
    const haus = ent({
      id: "og_haus",
      entitaet: "organisation",
      slug: "haus",
      source: "haus",
      name: "Haus",
      lat: 47.39,
      lon: 8.55,
      titel: undefined,
    });
    const pin = resolveMapPin(
      ent({
        id: "ak_kurs",
        entitaet: "aktivitaet",
        slug: "kurs",
        source: "haus",
        treffpunkt_id: null,
        lat: null,
        lon: null,
      }),
      new Map([[haus.id, haus]]),
      "/",
    );
    expect(pin).toMatchObject({ lat: 47.39, lon: 8.55 });
  });

  it("returns null for web-only aktivitaet", () => {
    expect(
      resolveMapPin(
        ent({
          id: "ak_kurs",
          entitaet: "aktivitaet",
          slug: "kurs",
          weblokalisierung: "https://example.org",
          treffpunkt_id: null,
          lat: null,
          lon: null,
        }),
        byId,
        "/",
      ),
    ).toBeNull();
  });

  it("pins ressource with own coords and no treffpunkt", () => {
    const pin = resolveMapPin(
      ent({
        id: "rs_raum",
        entitaet: "ressource",
        slug: "raum",
        treffpunkt_id: null,
        lat: 47.39,
        lon: 8.55,
      }),
      byId,
      "/",
    );
    expect(pin?.href).toBe("/de/ressource/raum/");
  });
});

describe("buildMapFeatures", () => {
  it("features are a subset of input and hrefs are detail paths", () => {
    const park = ent({
      id: "tp_park",
      entitaet: "treffpunkt",
      slug: "park",
      lat: 47.38,
      lon: 8.54,
      kategorien: ["treffen", "essen"],
    });
    const kurs = ent({
      id: "ak_kurs",
      entitaet: "aktivitaet",
      slug: "kurs",
      weblokalisierung: "https://example.org",
      treffpunkt_id: null,
    });
    const byId = new Map([[park.id, park]]);
    const fc = buildMapFeatures([park, kurs], byId, "/");
    expect(fc.features).toHaveLength(1);
    expect(fc.features[0]?.properties?.id).toBe("tp_park");
    expect(fc.features[0]?.properties?.href).toBe("/de/treffpunkt/park/");
    expect(fc.features[0]?.properties?.kategorie).toBe("treffen");
  });
});

describe("popupEntries", () => {
  it("keeps every valid coincident pin with the type before the title", () => {
    const entries = popupEntries([
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [8.54, 47.38] },
        properties: {
          href: "/de/treffpunkt/a/",
          titel: "A",
          entitaet: "treffpunkt",
        },
      },
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [8.54, 47.38] },
        properties: {
          href: "/de/aktivitaet/b/",
          titel: "B",
          entitaet: "aktivitaet",
        },
      },
    ]);
    expect(entries).toEqual([
      { href: "/de/treffpunkt/a/", titel: "Treffpunkt: A" },
      { href: "/de/aktivitaet/b/", titel: "Aktivität: B" },
    ]);
  });
});

describe("typed circle pin layers", () => {
  const fill = "#F9A70D";
  const ink = "#000000";
  const primary = "#7DC8E6";
  const offset: [number, number] = [0, 0];

  function whenSelected(selected: number, rest: unknown) {
    return [
      "case",
      ["boolean", ["feature-state", "selected"], false],
      selected,
      rest,
    ];
  }

  it("draws unclustered pins as 18px type circles with an ink ring", () => {
    // why: unselected stays radius 9 and stroke 2; selected is a feature-state case.
    expect(
      unclusteredPinLayerSpec("treffpunkt", fill, ink, offset, true),
    ).toMatchObject({
      id: "unclustered-treffpunkt",
      type: "circle",
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": fill,
        "circle-radius": whenSelected(14, 9),
        "circle-stroke-width": whenSelected(3, 2),
        "circle-stroke-color": ink,
        "circle-pitch-alignment": "viewport",
      },
    });
    expect(
      unclusteredPinLayerSpec("treffpunkt", fill, ink, offset, true),
    ).not.toHaveProperty("layout");
  });

  it("treats a click on the selected ring as a hit on that pin", () => {
    expect(selectedRingLayerId("treffpunkt")).toBe("selected-ring-treffpunkt");
    expect(typeFromPointLayer("selected-ring-treffpunkt")).toBe("treffpunkt");
    expect(typeFromPointLayer("unclustered-treffpunkt")).toBe("treffpunkt");
    expect(
      markerClickKeepsCard({
        layer: { id: "selected-ring-treffpunkt" },
        state: { selected: true },
      }),
    ).toBe(true);
    expect(
      markerClickKeepsCard({
        layer: { id: "selected-ring-treffpunkt" },
        state: { selected: false },
      }),
    ).toBe(false);
    expect(
      markerClickKeepsCard({ layer: { id: "unclustered-treffpunkt" } }),
    ).toBe(true);
    // why: opacity 0 leaves the hidden cluster disc in the hit test.
    expect(
      markerClickKeepsCard({
        layer: { id: "clusters-treffpunkt" },
        state: { selected: true },
      }),
    ).toBe(false);
    expect(
      markerClickKeepsCard({
        layer: { id: "clusters-treffpunkt" },
        state: { selected: false },
      }),
    ).toBe(true);
    expect(
      markerClickKeepsCard({
        layer: { id: "clusters-selected-treffpunkt" },
        state: { selected: false },
      }),
    ).toBe(false);
    expect(
      markerClickKeepsCard({
        layer: { id: "clusters-selected-treffpunkt" },
        state: { selected: true },
      }),
    ).toBe(true);
    expect(clusterSiblingLayerId("clusters-treffpunkt")).toBe(
      "clusters-selected-treffpunkt",
    );
    expect(clusterSiblingLayerId("clusters-selected-treffpunkt")).toBe(
      "clusters-treffpunkt",
    );
    expect(clusterSiblingLayerId("unclustered-treffpunkt")).toBeNull();
    expect(pointerLeaveClearsCursor(true)).toBe(false);
    expect(pointerLeaveClearsCursor(false)).toBe(true);
    expect(
      pointerForHits({ clusterHits: 0, otherHits: 1, vollbild: true }),
    ).toBe("pointer");
    expect(
      pointerForHits({ clusterHits: 1, otherHits: 0, vollbild: false }),
    ).toBe("pointer");
    expect(
      pointerForHits({ clusterHits: 1, otherHits: 0, vollbild: true }),
    ).toBe("ask-clusters");
    expect(
      pointerForHits({ clusterHits: 0, otherHits: 0, vollbild: true }),
    ).toBe("clear");
    expect(
      presentLayerIds(
        ["unclustered-treffpunkt", "selected-ring-treffpunkt"],
        (id) => id === "selected-ring-treffpunkt",
      ),
    ).toEqual(["selected-ring-treffpunkt"]);
    const client = readFileSync(
      join(webRoot, "src/scripts/karte-client.ts"),
      "utf8",
    );
    expect(client).toContain("...ringLayerIds");
    expect(client).toContain("...points, ...rings");
  });

  it("gives each pin a 24px hit target without growing the drawn circle", () => {
    // why: the 18px circle is the drawing; the click target was the same size.
    expect(pinHitQueryBox({ x: 10, y: 20 })).toEqual([
      [7, 17],
      [13, 23],
    ]);
    // why: a click before the style load must not query layers that are not there yet.
    expect(presentLayerIds(["pin", "cluster"], (id) => id === "pin")).toEqual([
      "pin",
    ]);
    expect(presentLayerIds(["pin"], () => false)).toEqual([]);
    expect(
      unclusteredPinLayerSpec("treffpunkt", fill, ink, offset, true).paint?.[
        "circle-radius"
      ],
    ).toEqual(whenSelected(14, 9));
  });

  it("draws the selected marker at radius 14 with a 3px ink stroke and a 21px primary ring", () => {
    const pin = unclusteredPinLayerSpec(
      "treffpunkt",
      fill,
      ink,
      offset,
      true,
    ).paint;
    expect(pin?.["circle-radius"]).toEqual(whenSelected(14, 9));
    expect(pin?.["circle-stroke-width"]).toEqual(whenSelected(3, 2));
    expect(selectedRingLayerSpec("treffpunkt", primary, offset)).toMatchObject({
      id: "selected-ring-treffpunkt",
      type: "circle",
      source: "pins-treffpunkt",
      paint: {
        "circle-color": primary,
        "circle-radius": 21,
        "circle-stroke-width": 0,
        "circle-opacity": whenSelected(1, 0),
        "circle-translate": offset,
        "circle-pitch-alignment": "viewport",
      },
    });
    const cluster = clusterMarkerLayer("aktivitaet", ink, [30, -22]);
    const selected = clusterMarkerLayer("aktivitaet", ink, [30, -22], true);
    expect(cluster.paint?.["icon-opacity"]).toEqual(whenSelected(0, 1));
    expect(cluster.paint?.["text-opacity"]).toEqual(whenSelected(0, 1));
    expect(selected.id).toBe("clusters-selected-aktivitaet");
    expect(selected.layout?.["icon-image"]).toBe("cluster-aktivitaet-selected");
    expect(selected.paint?.["icon-opacity"]).toEqual(whenSelected(1, 0));
    expect(selected.paint?.["text-opacity"]).toEqual(whenSelected(1, 0));
    expect(selected.paint?.["icon-translate"]).toEqual([30, -22]);
  });

  it("resolves an ort link without a marker to the Treffpunkt", () => {
    // why: ?auswahl=ort- does not carry the clicked feature, so the head pin is the marker.
    const features = [
      {
        properties: { id: "ak-1", entitaet: "aktivitaet", ort: "gz-kopf" },
      },
      {
        properties: { id: "gz-kopf", entitaet: "treffpunkt", ort: "gz-kopf" },
      },
    ];
    expect(
      markerForOrtLink({
        ort: "gz-kopf",
        features,
        type: "treffpunkt",
      }),
    ).toEqual({ source: "pins-treffpunkt", id: "gz-kopf" });
    expect(
      markerForOrtLink({
        ort: "geo:8.5,47.3",
        features: [
          {
            properties: {
              id: "ak-9",
              entitaet: "aktivitaet",
              ort: "geo:8.5,47.3",
            },
          },
        ],
        type: "aktivitaet",
      }),
    ).toEqual({ source: "pins-aktivitaet", id: "ak-9" });
    expect(
      markerForOrtLink({
        ort: "gz-kopf",
        features,
        type: "treffpunkt",
        marker: { source: "pins-aktivitaet", id: 4 },
      }),
    ).toEqual({ source: "pins-aktivitaet", id: 4 });
  });

  it("reads the cluster at the stack coordinate and does not query a missing layer", () => {
    let queried = false;
    expect(
      queryStackCluster({
        layerId: "clusters-treffpunkt",
        hasLayer: () => false,
        query: () => {
          queried = true;
          return [];
        },
        coordinates: [8.5, 47.3],
      }),
    ).toBeNull();
    expect(queried).toBe(false);
    expect(
      queryStackCluster({
        layerId: "clusters-treffpunkt",
        hasLayer: () => true,
        query: () => [
          {
            geometry: { type: "Point", coordinates: [8.51, 47.31] },
            properties: { cluster_id: 3 },
          },
          {
            geometry: { type: "Point", coordinates: [8.5, 47.3] },
            properties: { cluster_id: 9 },
          },
        ],
        coordinates: [8.5, 47.3],
      }),
    ).toBe(9);
  });

  it("clears the previous feature-state when another marker is selected or the card closes", () => {
    const calls: Array<{
      source: string;
      id: string | number;
      selected: boolean;
    }> = [];
    const map = {
      setFeatureState(
        feature: { source: string; id: string | number },
        state: { selected: boolean },
      ) {
        calls.push({
          source: feature.source,
          id: feature.id,
          selected: state.selected,
        });
      },
    };
    let current = applyMarkerSelection(map, null, {
      source: "pins-treffpunkt",
      id: "pin-a",
    });
    current = applyMarkerSelection(map, current, {
      source: "pins-treffpunkt",
      id: 7,
    });
    applyMarkerSelection(map, current, null);
    expect(calls).toEqual([
      { source: "pins-treffpunkt", id: "pin-a", selected: true },
      { source: "pins-treffpunkt", id: "pin-a", selected: false },
      { source: "pins-treffpunkt", id: 7, selected: true },
      { source: "pins-treffpunkt", id: 7, selected: false },
    ]);
  });

  it("steps cluster radius with point_count and keeps the count on that symbol", () => {
    // why: a separate text layer sorts and fades apart from the disc.
    expect(clusterMarkerLayer("aktivitaet", ink, [30, -22])).toMatchObject({
      id: "clusters-aktivitaet",
      type: "symbol",
      source: "pins-aktivitaet",
      filter: ["has", "point_count"],
      layout: {
        "icon-image": [
          "step",
          ["get", "point_count"],
          "cluster-aktivitaet-14",
          10,
          "cluster-aktivitaet-18",
          50,
          "cluster-aktivitaet-22",
          200,
          "cluster-aktivitaet-26",
        ],
        "text-field": "{point_count}",
        "symbol-z-order": "source",
      },
      paint: {
        "text-color": ink,
        "icon-translate": [30, -22],
        "text-translate": [30, -22],
        "icon-translate-anchor": "viewport",
        "text-translate-anchor": "viewport",
      },
    });
    const image = clusterMarkerImage({
      fill: "#ff0000",
      stroke: "#0000ff",
      radius: 14,
      strokeWidth: 2,
    });
    const at = (x: number, y: number) => {
      const index = (y * image.width + x) * 4;
      return [
        image.data[index],
        image.data[index + 1],
        image.data[index + 2],
        image.data[index + 3],
      ];
    };
    expect(image.width).toBe(64);
    expect(at(32, 32)).toEqual([255, 0, 0, 255]);
    expect(at(0, 0)).toEqual([0, 0, 0, 0]);
    expect(at(62, 32)).toEqual([0, 0, 255, 255]);
  });

  it("names the canvas in German and jumps a cluster when motion is reduced", () => {
    // why: the canvas announced “Map”, and opening a cluster always animated.
    expect(mapCanvasName("Karte: 21 Treffpunkte")).toBe(
      "Karte: 21 Treffpunkte",
    );
    expect(mapCanvasName("  ")).toBeNull();
    const calls: string[] = [];
    const map = {
      easeTo() {
        calls.push("ease");
      },
      jumpTo() {
        calls.push("jump");
      },
    };
    revealCluster(map, { center: [8.5, 47.3], zoom: 14 }, false);
    revealCluster(map, { center: [8.5, 47.3], zoom: 14 }, true);
    expect(calls).toEqual(["ease", "jump"]);
  });

  it("keeps cluster counts on the marker symbol but not on pin points", () => {
    expect(clusterMarkerLayer("treffpunkt", ink, offset).type).toBe("symbol");
    expect(
      clusterMarkerLayer("treffpunkt", ink, offset).layout?.["text-field"],
    ).toBe("{point_count}");
    expect(pinPointUsesSymbolLayer()).toBe(false);
  });

  it("draws two offset rings behind a stack, not the selected primary ring", () => {
    // why: coincident pins are often not a cluster, so the rings are their own layers.
    const layers = stackRingLayers(fill, ink);
    expect(layers.map((layer) => layer.paint?.["circle-translate"])).toEqual([
      [4, -4],
      [8, -8],
    ]);
    expect(
      layers.map((layer) => layer.paint?.["circle-translate-anchor"]),
    ).toEqual(["viewport", "viewport"]);
    for (const layer of layers) {
      expect(layer.paint?.["circle-stroke-width"]).toBe(2);
      expect(layer.paint?.["circle-color"]).toBe(fill);
      expect(layer.paint?.["circle-stroke-color"]).toBe(ink);
      expect(layer.paint?.["circle-radius"]).toBe(9);
    }
    expect(JSON.stringify(layers)).not.toContain("feature-state");
  });
});

describe("stackPoints", () => {
  function pin(ort: string, entitaet: string, coordinates: [number, number]) {
    return {
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates },
      properties: { ort, entitaet },
    };
  }

  it("returns one stack point when several pins share an ort", () => {
    // why: the rings follow the data, and a Treffpunkt is the front of the stack.
    expect(
      stackPoints([
        pin("gz", "aktivitaet", [8.1, 47.1]),
        pin("gz", "treffpunkt", [8.2, 47.2]),
      ]).features,
    ).toEqual([
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [8.2, 47.2] },
        properties: { ort: "gz", anzahl: 2, entitaet: "treffpunkt" },
      },
    ]);
    expect(
      stackPoints([pin("gz", "treffpunkt", [8.2, 47.2])]).features,
    ).toEqual([]);
    expect(
      stackPoints([
        pin("a", "treffpunkt", [8.2, 47.2]),
        pin("b", "aktivitaet", [8.3, 47.3]),
      ]).features,
    ).toEqual([]);
    expect(
      stackPoints([
        pin("geo", "aktivitaet", [8.4, 47.4]),
        pin("geo", "ressource", [8.5, 47.5]),
      ]).features,
    ).toEqual([
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [8.4, 47.4] },
        properties: { ort: "geo", anzahl: 2, entitaet: "aktivitaet" },
      },
    ]);
  });
});

describe("Karte legend markup", () => {
  it("shows a 20px type dot, plural heading, and count per present type", () => {
    const astro = readFileSync(
      join(webRoot, "src/components/Karte.astro"),
      "utf8",
    );
    expect(astro).toContain("karte-legende__punkt--");
    expect(astro).toContain("--color-type-");
    expect(astro).toContain("LIST_HEADING");
    expect(astro).toContain("mapContainerAriaLabel");
    expect(astro).not.toContain("karte-legende__punkt--icon");
    expect(astro).not.toContain("--color-primary");
    expect(astro).not.toContain("({typeCounts");
  });
});

describe("karte paths", () => {
  const state = {
    typ: "treffpunkt" as const,
    kategorien: ["food"],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 3,
  };
  it("hub and filter paths use de/karte and ignore page", () => {
    expect(karteHubPath("/")).toBe("/de/karte/");
    expect(karteFilterPath(state, "/")).toBe(
      "/de/karte/treffpunkt/kategorie/food/",
    );
    expect(toggleListeHref(state, "/")).toBe(
      "/de/liste/treffpunkt/kategorie/food/",
    );
    expect(toggleKarteHref(state, "/")).toBe(
      "/de/karte/treffpunkt/kategorie/food/",
    );
  });
  it("titles mark the map view", () => {
    const labels = new Map([["food", "Essen"]]);
    expect(kartePageTitle(state, labels, new Map())).toBe(
      "Treffpunkte – Essen – Karte",
    );
  });
});

describe("karteLocs", () => {
  it("includes karte hub and simple facets, never page 2", () => {
    const park = ent({
      id: "tp_park",
      entitaet: "treffpunkt",
      slug: "park",
      lat: 47.38,
      lon: 8.54,
      kategorien: ["meet"],
      quartier: "Testquartier",
    });
    const locs = karteLocs(
      [park],
      "/",
      null,
      [{ key: "meet", labelDe: "Treffen", satzDe: "zum Treffen" }],
      [{ name: "Testquartier", slug: "testquartier", kreis: 1 }],
    );
    expect(locs[0]).toBe("/de/karte/");
    expect(locs).toContain("/de/karte/treffpunkt/");
    expect(locs).toContain("/de/karte/treffpunkt/kategorie/meet/");
    expect(locs).toContain("/de/karte/treffpunkt/quartier/testquartier/");
    expect(locs).toContain("/de/karte/treffpunkt/kreis/1/");
    expect(locs.some((l) => /\/de\/karte\/.*\/2\/$/.test(l))).toBe(false);
  });

  it("includes only non-empty simple zeit facets", () => {
    const now = new Date("2026-09-01T10:00:00+02:00");
    const today = ent({
      id: "ak_today",
      entitaet: "aktivitaet",
      start: "2026-09-01T18:00:00+02:00",
    });
    const park = ent({
      id: "tp_park",
      entitaet: "treffpunkt",
    });
    const locs = karteLocs([today, park], "/", null, [], [], now);

    expect(locs).toContain("/de/karte/zeit/heute/");
    expect(locs).toContain("/de/karte/aktivitaet/zeit/heute/");
    expect(locs).not.toContain("/de/karte/treffpunkt/zeit/heute/");
    expect(locs).not.toContain("/de/karte/ressource/zeit/heute/");
    expect(locs).not.toContain("/de/karte/zeit/wochenende/");
  });

  it("keeps the Aktivität type URL when remaining is empty", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const past = ent({
      id: "ak_past",
      entitaet: "aktivitaet",
      start: "2026-08-01T18:00:00+02:00",
      ende: "2026-08-01T19:00:00+02:00",
    });
    const locs = karteLocs([past], "/", null, [], [], now);
    expect(locs).toContain("/de/karte/aktivitaet/");
  });
});

describe("staticMapFilterPaths", () => {
  it("never emits page segments", () => {
    const park = ent({
      id: "tp_park",
      entitaet: "treffpunkt",
      slug: "park",
      lat: 47.38,
      lon: 8.54,
      kategorien: ["meet"],
    });
    const paths = staticFilterPathsWithHits(
      [park],
      ["meet"],
      [{ name: "Testquartier", slug: "testquartier", kreis: 1 }],
      "karte",
    );
    expect(paths.some((p) => /(^|\/)\d+$/.test(p.params.pfad))).toBe(false);
    expect(paths.some((p) => p.params.pfad === "treffpunkt")).toBe(true);
  });
});

describe("map keyboard", () => {
  it("drops the canvas from the tab order until keyboard gestures are on", () => {
    expect(canvasTabIndex(false)).toBe(-1);
    expect(canvasTabIndex(true)).toBe(0);
  });

  it("activates the centred pin only from Enter or Space in fullscreen", () => {
    expect(mapKeyShouldActivate("Enter", true, false)).toBe(true);
    expect(mapKeyShouldActivate(" ", true, false)).toBe(true);
    expect(mapKeyShouldActivate("Enter", false, false)).toBe(false);
    expect(mapKeyShouldActivate("Enter", true, true)).toBe(false);
    expect(mapKeyShouldActivate("ArrowUp", true, false)).toBe(false);
  });
});

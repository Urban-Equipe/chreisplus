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
  it("keeps every valid coincident pin", () => {
    const entries = popupEntries([
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [8.54, 47.38] },
        properties: { href: "/de/treffpunkt/a/", titel: "A" },
      },
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [8.54, 47.38] },
        properties: { href: "/de/aktivitaet/b/", titel: "B" },
      },
    ]);
    expect(entries).toEqual([
      { href: "/de/treffpunkt/a/", titel: "A" },
      { href: "/de/aktivitaet/b/", titel: "B" },
    ]);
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

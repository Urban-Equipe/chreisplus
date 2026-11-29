import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { indexById } from "../src/lib/detail/related";
import {
  buildExports,
  exportHref,
  exportManifest,
} from "../src/lib/export/build";
import { buildLizenzTxt, LICENSE_SCOPE } from "../src/lib/export/constants";
import { buildTreffpunkteGeojson } from "../src/lib/export/geojson";
import { buildCalendarIcs } from "../src/lib/export/ics";
import {
  kreisNumbers,
  loadKategorien,
  loadQuartierBounds,
  loadQuartiere,
} from "../src/lib/export/load-config";
import { slugifyQuartier } from "../src/lib/export/slug";
import { loadEntities, resetEntityCache } from "../src/lib/load-entities";
import type { JoinedEntity } from "../src/lib/types";

const mini = fileURLToPath(
  new URL("./fixtures/mini-instance", import.meta.url),
);
const dataLicense = fileURLToPath(
  new URL("../../../DATA-LICENSE.md", import.meta.url),
);

describe("slugifyQuartier", () => {
  it("lowercases Testquartier", () => {
    expect(slugifyQuartier("Testquartier")).toBe("testquartier");
  });

  it("maps umlauts and spaces", () => {
    expect(slugifyQuartier(" Fluntern Höhe ")).toBe("fluntern-hoehe");
  });
});

describe("loadKategorien", () => {
  it("reads keys and label.de from the mini-instance", () => {
    expect(loadKategorien(mini)).toEqual([
      { key: "food", labelDe: "Essen", satzDe: "zum Essen" },
      { key: "make", labelDe: "Machen", satzDe: "zum Machen" },
      { key: "meet", labelDe: "Treffen", satzDe: "zum Treffen" },
    ]);
  });

  it("throws when kategorien.yml is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-kat-"));
    expect(() => loadKategorien(dir)).toThrow(/kategorien\.yml/);
  });

  it("throws on a key that is not URL-safe", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-katbad-"));
    writeFileSync(
      join(dir, "kategorien.yml"),
      "Essen:\n  label:\n    de: Essen\n",
      "utf8",
    );
    expect(() => loadKategorien(dir)).toThrow(/Essen/);
  });
});

describe("loadQuartiere", () => {
  it("slugs Testquartier", () => {
    expect(loadQuartiere(mini)).toEqual([
      { name: "Testquartier", slug: "testquartier", kreis: 1 },
    ]);
  });

  it("reads integer kreis and lists distinct knr sorted", () => {
    expect(kreisNumbers(loadQuartiere(mini))).toEqual([1]);
  });

  it("throws when properties.kreis is present but not a non-negative integer", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-kreis-bad-"));
    mkdirSync(join(dir, "geo"), { recursive: true });
    writeFileSync(
      join(dir, "geo", "quartiere.geojson"),
      JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "Bad", kreis: "4" },
            geometry: { type: "Point", coordinates: [0, 0] },
          },
        ],
      }),
      "utf8",
    );
    expect(() => loadQuartiere(dir)).toThrow(/kreis/);
  });

  it("kreisNumbers omits null and sorts numerically", () => {
    expect(
      kreisNumbers([
        { name: "A", slug: "a", kreis: 12 },
        { name: "B", slug: "b", kreis: null },
        { name: "C", slug: "c", kreis: 2 },
        { name: "D", slug: "d", kreis: 12 },
      ]),
    ).toEqual([2, 12]);
  });

  it("loads the combined geometry bounds", () => {
    expect(loadQuartierBounds(mini)).toEqual([
      [8.53, 47.37],
      [8.55, 47.39],
    ]);
  });

  it("throws when two names slug to the same value", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-q-"));
    mkdirSync(join(dir, "geo"), { recursive: true });
    writeFileSync(
      join(dir, "geo", "quartiere.geojson"),
      JSON.stringify({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            properties: { name: "Seefeld" },
            geometry: { type: "Point", coordinates: [0, 0] },
          },
          {
            type: "Feature",
            properties: { name: "seefeld" },
            geometry: { type: "Point", coordinates: [1, 1] },
          },
        ],
      }),
      "utf8",
    );
    expect(() => loadQuartiere(dir)).toThrow(/slug/);
  });
});

describe("license", () => {
  it("names Chreis+ and the scope on lizenz.txt", () => {
    const text = buildLizenzTxt();
    expect(text).toContain("Chreis+");
    expect(text).toContain("CC BY-SA 4.0");
    expect(text).toContain("https://creativecommons.org/licenses/by-sa/4.0/");
    expect(text).toContain(LICENSE_SCOPE);
  });

  it("updates DATA-LICENSE.md", () => {
    const text = readFileSync(dataLicense, "utf8");
    expect(text).toContain("Chreis+");
    expect(text).toContain(LICENSE_SCOPE);
    expect(text).not.toContain("Atlas Soziokultur");
  });
});

function tp(over: Partial<JoinedEntity> & { id: string }): JoinedEntity {
  return {
    external_id: "src-a:x",
    source: "src-a",
    last_seen: "2026-08-28T12:00:00+02:00",
    first_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "treffpunkt",
    slug: over.id.replace("tp_", ""),
    adresse: "A",
    kategorien: ["meet"],
    lat: 47.38,
    lon: 8.54,
    lizenz: "cc0",
    titel: { de: "Park" },
    ...over,
  };
}

describe("buildTreffpunkteGeojson", () => {
  it("emits only treffpunkte with [lon, lat] and a license object", () => {
    const json = JSON.parse(
      buildTreffpunkteGeojson([
        tp({ id: "tp_park", lat: 47.38, lon: 8.54 }),
        tp({ id: "tp_none", lat: null, lon: null }),
        {
          id: "ak_kurs",
          external_id: "src-a:event-1",
          source: "src-a",
          last_seen: null,
          first_seen: "2026-08-28T12:00:00+02:00",
          entitaet: "aktivitaet",
          lat: 47.38,
          lon: 8.54,
          titel: { de: "Kurs" },
        },
      ]),
    );
    expect(json.type).toBe("FeatureCollection");
    expect(json.license.attribution).toBe("Chreis+");
    expect(json.license.scope).toContain("nicht für Bilder");
    expect(json.license.scope).toContain("Volltexte");
    expect(json.features).toHaveLength(1);
    expect(json.features[0].id).toBe("tp_park");
    expect(json.features[0].geometry.coordinates).toEqual([8.54, 47.38]);
    expect(json.features[0].properties.titel).toBe("Park");
    expect(json.features[0].properties).not.toHaveProperty("beschreibung");
    expect(json.features[0].properties).not.toHaveProperty("entitaet");
  });

  it("does not export kontakt, oeffnungszeiten, merkmale or bilder", () => {
    const json = JSON.parse(
      buildTreffpunkteGeojson([
        tp({
          id: "tp_full",
          kontakt: {
            website: "https://example.org",
            email: "park@example.org",
            telefonnummern: ["+41 44 111 22 33"],
          },
          oeffnungszeiten: [
            {
              bezeichnung: { de: "Gebäude" },
              wochentage: { montag: "09:00–17:00" },
            },
          ],
          merkmale: [
            {
              gruppe: "ausstattung",
              bezeichnung: { de: "Spielgeräte" },
              werte: ["Schaukel"],
            },
          ],
          bilder: [{ bild_url: "/bilder/src-a/park.jpg" }],
        }),
      ]),
    );
    const properties = json.features[0].properties as Record<string, unknown>;
    expect(properties).not.toHaveProperty("kontakt");
    expect(properties).not.toHaveProperty("oeffnungszeiten");
    expect(properties).not.toHaveProperty("merkmale");
    expect(properties).not.toHaveProperty("bilder");
  });

  it("copies quellen onto properties when present", () => {
    const quellen = [
      {
        source: "a",
        source_url: "https://a.example/ds",
        external_id: "a:1",
        lizenz: "cc0",
      },
      {
        source: "b",
        source_url: "https://b.example/ds",
        external_id: "b:9",
        lizenz: "cc0",
      },
    ];
    const withQuellen = JSON.parse(
      buildTreffpunkteGeojson([tp({ id: "tp_merged", quellen })]),
    );
    expect(withQuellen.features[0].properties.quellen).toEqual(quellen);
    const without = JSON.parse(
      buildTreffpunkteGeojson([tp({ id: "tp_park" })]),
    );
    expect(without.features[0].properties).not.toHaveProperty("quellen");
  });

  it("keeps feed source_url on GeoJSON when weblokalisierung is set", () => {
    const json = JSON.parse(
      buildTreffpunkteGeojson([
        {
          id: "tp_park",
          external_id: "src-a:park-1",
          source: "src-a",
          last_seen: "2026-08-28T12:00:00+02:00",
          first_seen: "2026-08-28T12:00:00+02:00",
          entitaet: "treffpunkt",
          slug: "park",
          titel: { de: "Park" },
          lat: 47.38,
          lon: 8.54,
          source_url: "https://data.example.org/dataset/geo_park",
          weblokalisierung: "https://stadt.example/park-letten",
        },
      ]),
    ) as { features: { properties: { source_url: string } }[] };
    expect(json.features[0]?.properties.source_url).toBe(
      "https://data.example.org/dataset/geo_park",
    );
  });
});

describe("buildCalendarIcs", () => {
  const oneOff: JoinedEntity = {
    id: "ak_kurs",
    external_id: "src-a:event-1",
    source: "src-a",
    last_seen: "2026-08-28T10:00:00Z",
    entitaet: "aktivitaet",
    titel: { de: "Kurs" },
    start: "2026-09-01T18:00:00+02:00",
    source_url: "https://example.org/kurs",
    first_seen: "2026-08-28T12:00:00+02:00",
  };
  const weekly: JoinedEntity = {
    id: "ak_woche",
    external_id: "src-a:event-2",
    source: "src-a",
    last_seen: null,
    entitaet: "aktivitaet",
    titel: { de: "Wöchentlich" },
    start: "2026-09-02T18:00:00+02:00",
    wiederholung: "FREQ=WEEKLY;BYDAY=WE",
    adresse: "Teststrasse 1",
    source_url: "https://example.org/woche",
    first_seen: "2026-08-28T12:00:00+02:00",
  };
  const rruleOnly: JoinedEntity = {
    id: "ak_bare",
    external_id: "src-a:event-3",
    source: "src-a",
    last_seen: null,
    entitaet: "aktivitaet",
    titel: { de: "Ohne Start" },
    wiederholung: "FREQ=WEEKLY;BYDAY=MO",
    first_seen: "2026-08-28T12:00:00+02:00",
    source_url: "https://example.org/bare",
  };

  it("writes a VCALENDAR with Zurich TZ and one-off without RRULE", () => {
    const ics = buildCalendarIcs([oneOff], "Aktivitäten");
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics).toContain("VERSION:2.0");
    expect(ics).toContain("Europe/Zurich");
    expect(ics).toContain("X-WR-CALNAME:Aktivitäten");
    expect(ics).toContain("UID:ak_kurs@chreisplus");
    expect(ics).toContain("SUMMARY:Kurs");
    expect(ics).toContain("DTSTART;TZID=Europe/Zurich:20260901T180000");
    expect(ics).not.toMatch(/UID:ak_kurs@chreisplus[\s\S]*RRULE:/);
    expect(ics.replace(/\r\n /g, "")).toContain("nicht für Bilder");
  });

  it("copies RRULE as stored and skips events without start", () => {
    const ics = buildCalendarIcs([weekly, rruleOnly], "Essen");
    expect(ics).toContain("UID:ak_woche@chreisplus");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=WE");
    expect(ics).toContain("LOCATION:Teststrasse 1");
    expect(ics).not.toContain("ak_bare@chreisplus");
  });

  it("writes a multi-day span with daily hours as the first day plus a DAILY rule", () => {
    const ics = buildCalendarIcs(
      [
        {
          ...oneOff,
          id: "ak_kerzen",
          start: "2026-11-25T14:00:00+01:00",
          ende: "2026-11-29T19:00:00+01:00",
        },
      ],
      "Aktivitäten",
    );
    expect(ics).toContain("DTSTART;TZID=Europe/Zurich:20261125T140000");
    expect(ics).toContain("DTEND;TZID=Europe/Zurich:20261125T190000");
    expect(ics).toContain("RRULE:FREQ=DAILY;COUNT=5");
  });

  it("uses organisation adresse as LOCATION fallback", () => {
    const haus: JoinedEntity = {
      ...oneOff,
      id: "og_haus",
      external_id: "haus:haus",
      entitaet: "organisation",
      adresse: "Langmauerstrasse 7, 8006 Zürich",
    };
    const kurs: JoinedEntity = {
      ...oneOff,
      id: "ak_haus",
      organisation_id: "og_haus",
    };
    const ics = buildCalendarIcs([kurs, haus], "Aktivitäten");
    expect(ics).toContain("LOCATION:Langmauerstrasse 7\\, 8006 Zürich");
  });

  it("uses treffpunkt adresse as LOCATION before organisation", () => {
    const park: JoinedEntity = {
      ...oneOff,
      id: "tp_park",
      external_id: "src-a:park",
      entitaet: "treffpunkt",
      titel: { de: "Park" },
      adresse: "Parkweg 1, 8005 Zürich",
    };
    const haus: JoinedEntity = {
      ...oneOff,
      id: "og_haus",
      external_id: "haus:haus",
      entitaet: "organisation",
      adresse: "Langmauerstrasse 7, 8006 Zürich",
    };
    const kurs: JoinedEntity = {
      ...oneOff,
      id: "ak_park",
      treffpunkt_id: "tp_park",
      organisation_id: "og_haus",
    };
    const ics = buildCalendarIcs([kurs, park, haus], "Aktivitäten");
    expect(ics).toContain("LOCATION:Parkweg 1\\, 8005 Zürich");
    expect(ics).not.toContain("Langmauerstrasse");
  });

  it("uses treffpunkt title as LOCATION when the treffpunkt has no adresse", () => {
    const park: JoinedEntity = {
      ...oneOff,
      id: "tp_park",
      external_id: "src-a:park",
      entitaet: "treffpunkt",
      titel: { de: "Park" },
    };
    const haus: JoinedEntity = {
      ...oneOff,
      id: "og_haus",
      external_id: "haus:haus",
      entitaet: "organisation",
      adresse: "Langmauerstrasse 7, 8006 Zürich",
    };
    const kurs: JoinedEntity = {
      ...oneOff,
      id: "ak_park",
      treffpunkt_id: "tp_park",
      organisation_id: "og_haus",
    };
    const ics = buildCalendarIcs([kurs, park, haus], "Aktivitäten");
    expect(ics).toContain("LOCATION:Park");
    expect(ics).not.toContain("Langmauerstrasse");
  });

  it("skips naive and date-only starts; keeps offset/Z DTSTART", () => {
    const naive: JoinedEntity = {
      ...weekly,
      id: "ak_naive",
      start: "2026-09-02T18:00:00",
    };
    const dateOnly: JoinedEntity = {
      ...oneOff,
      id: "ak_date",
      start: "2026-08-12",
    };
    const withZ: JoinedEntity = {
      ...oneOff,
      id: "ak_z",
      start: "2026-09-01T16:00:00Z",
    };
    const ics = buildCalendarIcs(
      [naive, dateOnly, withZ, oneOff, weekly],
      "Aktivitäten",
    );
    expect(ics).not.toContain("ak_naive@chreisplus");
    expect(ics).not.toContain("ak_date@chreisplus");
    expect(ics).toContain("UID:ak_z@chreisplus");
    expect(ics).toContain("UID:ak_kurs@chreisplus");
    expect(ics).toContain("UID:ak_woche@chreisplus");
    expect(ics).toContain("DTSTART;TZID=Europe/Zurich:20260901T180000");
    expect(ics).toContain("DTSTART;TZID=Europe/Zurich:20260902T180000");
  });

  it("does not copy German wiederholung as RRULE", () => {
    const display: JoinedEntity = {
      ...oneOff,
      id: "ak_gz",
      wiederholung: "montags 10:15–11:15 | 3 Termine",
    };
    const seriesNoStart: JoinedEntity = {
      ...rruleOnly,
      id: "ak_gz_serie",
      wiederholung: "montags 10:15–11:15 | 3 Termine",
    };
    const padded: JoinedEntity = {
      ...weekly,
      id: "ak_pad",
      wiederholung: "  FREQ=WEEKLY;BYDAY=FR",
    };

    const withDisplay = buildCalendarIcs([display], "Aktivitäten");
    const displayEvent = withDisplay
      .split("BEGIN:VEVENT")
      .find((block) => block.includes("UID:ak_gz@chreisplus"));
    expect(displayEvent).toBeDefined();
    expect(displayEvent).not.toContain("RRULE:");
    expect(withDisplay).not.toContain("RRULE:montags");

    const noStart = buildCalendarIcs([seriesNoStart], "Aktivitäten");
    expect(noStart).not.toContain("ak_gz_serie@chreisplus");

    const withPad = buildCalendarIcs([padded], "Aktivitäten");
    expect(withPad).toContain("UID:ak_pad@chreisplus");
    expect(withPad).toContain("RRULE:FREQ=WEEKLY;BYDAY=FR");
  });

  it("writes URL from weblokalisierung, not an ics source_url", () => {
    const event: JoinedEntity = {
      ...oneOff,
      weblokalisierung: "https://8004.example/events/ping",
      source_url: "https://8004.example/api/events.ics",
    };
    const ics = buildCalendarIcs([event], "Aktivitäten");
    expect(ics).toContain("URL:https://8004.example/events/ping");
    expect(ics).not.toContain("events.ics");
  });

  it("omits URL when only an ics source_url exists", () => {
    const event: JoinedEntity = {
      ...oneOff,
      source_url: "https://8004.example/api/events.ics",
    };
    const ics = buildCalendarIcs([event], "Aktivitäten");
    const block = ics
      .split("BEGIN:VEVENT")
      .find((part) => part.includes("UID:ak_kurs@chreisplus"));
    expect(block).toBeDefined();
    expect(block).not.toContain("URL:");
  });

  it("falls back to organisation website when the feed is not a page", () => {
    const org: JoinedEntity = {
      id: "og_src-a",
      external_id: "src-a:src-a",
      source: "src-a",
      last_seen: null,
      first_seen: "2026-08-28T12:00:00+02:00",
      entitaet: "organisation",
      slug: "src-a",
      name: "Quelle A",
      website: "https://verein.example",
    };
    const event: JoinedEntity = {
      ...oneOff,
      source_url: "file:kalender.ics",
      organisation_id: "og_src-a",
    };
    const ics = buildCalendarIcs(
      [event],
      "Aktivitäten",
      indexById([event, org]),
    );
    expect(ics).toContain("URL:https://verein.example");
  });
});

describe("buildExports", () => {
  const oneOff: JoinedEntity = {
    id: "ak_kurs",
    external_id: "src-a:event-1",
    source: "src-a",
    last_seen: "2026-08-28T10:00:00Z",
    entitaet: "aktivitaet",
    titel: { de: "Kurs" },
    start: "2026-09-01T18:00:00+02:00",
    source_url: "https://example.org/kurs",
    first_seen: "2026-08-28T12:00:00+02:00",
  };

  const quartierDefs = [
    { name: "Testquartier", slug: "testquartier", kreis: 1 },
    { name: "Anderes Quartier", slug: "anderes-quartier", kreis: null },
  ];

  function quartierIcs(
    entities: JoinedEntity[],
    slug = "testquartier",
  ): string {
    return (
      buildExports({
        entities,
        kategorien: [],
        quartiere: quartierDefs,
      }).get(`export/quartier/${slug}.ics`) ?? ""
    );
  }

  it("inherits organisation quartier in quartier ICS slices", () => {
    const haus = {
      ...oneOff,
      id: "og_haus",
      external_id: "haus:haus",
      entitaet: "organisation" as const,
      titel: undefined,
      quartier: "Testquartier",
    };
    const inherited = {
      ...oneOff,
      id: "ak_org",
      external_id: "haus:event-1",
      organisation_id: "og_haus",
      quartier: null,
    };
    const ics = quartierIcs([inherited, haus]);
    expect(ics).toContain("ak_org@chreisplus");
  });

  it("inherits Treffpunkt quartier in quartier ICS slices", () => {
    const place = tp({ id: "tp_q", quartier: "Testquartier" });
    const inherited = {
      ...oneOff,
      id: "ak_inherited",
      external_id: "src:event-inherited",
      quartier: null,
      treffpunkt_id: "tp_q",
    };
    const ownElsewhere = {
      ...oneOff,
      id: "ak_own",
      external_id: "src:event-own",
      quartier: "Anderes Quartier",
      treffpunkt_id: "tp_q",
    };
    const entities = [place, inherited, ownElsewhere];

    const testquartier = quartierIcs(entities);
    expect(testquartier).toContain("ak_inherited@chreisplus");
    expect(testquartier).not.toContain("ak_own@chreisplus");

    const anderes = quartierIcs(entities, "anderes-quartier");
    expect(anderes).toContain("ak_own@chreisplus");
    expect(anderes).not.toContain("ak_inherited@chreisplus");
  });

  it("excludes activities with missing Treffpunkt from quartier ICS", () => {
    const orphaned = {
      ...oneOff,
      id: "ak_orphan",
      external_id: "src:event-orphan",
      quartier: null,
      treffpunkt_id: "tp_missing",
    };

    const testquartier = quartierIcs([orphaned]);
    expect(testquartier).not.toContain("ak_orphan@chreisplus");
  });

  it("moves inherited activity when Treffpunkt quartier changes", () => {
    const place = tp({ id: "tp_q", quartier: "Testquartier" });
    const inherited = {
      ...oneOff,
      id: "ak_inherited",
      external_id: "src:event-inherited",
      quartier: null,
      treffpunkt_id: "tp_q",
    };
    const entities = [place, inherited];

    expect(quartierIcs(entities)).toContain("ak_inherited@chreisplus");
    expect(quartierIcs(entities, "anderes-quartier")).not.toContain(
      "ak_inherited@chreisplus",
    );

    place.quartier = "Anderes Quartier";
    expect(quartierIcs(entities)).not.toContain("ak_inherited@chreisplus");
    expect(quartierIcs(entities, "anderes-quartier")).toContain(
      "ak_inherited@chreisplus",
    );
  });

  it("keeps aktivitaeten.ics free of treffpunkt Zusatzangaben", () => {
    const files = buildExports({
      entities: loadEntities(mini),
      kategorien: loadKategorien(mini),
      quartiere: loadQuartiere(mini),
    });
    const all = files.get("export/aktivitaeten.ics") ?? "";
    expect(all).toContain("ak_kurs@chreisplus");
    expect(all).toContain("ak_woche@chreisplus");
    expect(all).not.toContain("park@example.org");
    expect(all).not.toContain("kontakt");
    expect(all).not.toContain("RRULE:montag");
  });

  it("writes geojson, all ICS slices, and lizenz.txt", () => {
    const files = buildExports({
      entities: loadEntities(mini),
      kategorien: loadKategorien(mini),
      quartiere: loadQuartiere(mini),
    });
    expect(files.get("export/lizenz.txt")).toContain("Chreis+");
    const geo = JSON.parse(files.get("export/treffpunkte.geojson") ?? "{}");
    expect(
      geo.features.every((f: { id: string }) => String(f.id).startsWith("tp_")),
    ).toBe(true);

    const all = files.get("export/aktivitaeten.ics") ?? "";
    expect(all).toContain("ak_kurs@chreisplus");
    expect(all).toContain("ak_woche@chreisplus");

    const quartier = files.get("export/quartier/testquartier.ics") ?? "";
    expect(quartier).toContain("ak_woche@chreisplus");
    expect(quartier).not.toContain("ak_kurs@chreisplus");

    const food = files.get("export/kategorie/food.ics") ?? "";
    const make = files.get("export/kategorie/make.ics") ?? "";
    const meet = files.get("export/kategorie/meet.ics") ?? "";
    expect(food).toContain("ak_woche@chreisplus");
    expect(food).not.toContain("ak_kurs@chreisplus");
    expect(meet).toContain("ak_kurs@chreisplus");
    expect(meet).toContain("ak_woche@chreisplus");
    expect(make).toContain("BEGIN:VCALENDAR");
    expect(make).not.toContain("BEGIN:VEVENT");
  });

  it("omits records whose source is off in the snapshot", () => {
    resetEntityCache();
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-export-off-"));
    cpSync(mini, dir, { recursive: true });
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "quellen_aktiv.json"),
      JSON.stringify({ instance: "mini", quellen: { "src-a": false } }),
      "utf8",
    );
    const files = buildExports({
      entities: loadEntities(dir),
      kategorien: loadKategorien(mini),
      quartiere: loadQuartiere(mini),
    });
    const all = files.get("export/aktivitaeten.ics") ?? "";
    expect(all).not.toContain("ak_kurs@chreisplus");
    const geo = JSON.parse(files.get("export/treffpunkte.geojson") ?? "{}");
    expect(geo.features ?? []).toEqual([]);
  });
});

describe("exportManifest", () => {
  it("lists stable paths without a trailing slash", () => {
    const paths = exportManifest(loadKategorien(mini), loadQuartiere(mini)).map(
      (x) => x.relPath,
    );
    expect(paths[0]).toBe("export/treffpunkte.geojson");
    expect(paths).toContain("export/aktivitaeten.ics");
    expect(paths).toContain("export/quartier/testquartier.ics");
    expect(paths).toContain("export/kategorie/make.ics");
    expect(paths.at(-1)).toBe("export/lizenz.txt");
    expect(exportHref("/", "export/aktivitaeten.ics")).toBe(
      "/export/aktivitaeten.ics",
    );
    expect(exportHref("/chreisplus/", "export/aktivitaeten.ics")).toBe(
      "/chreisplus/export/aktivitaeten.ics",
    );
  });

  it("stays in lockstep with buildExports keys on the mini-instance", () => {
    const kategorien = loadKategorien(mini);
    const quartiere = loadQuartiere(mini);
    const built = new Set(
      buildExports({
        entities: loadEntities(mini),
        kategorien,
        quartiere,
      }).keys(),
    );
    const listed = new Set(
      exportManifest(kategorien, quartiere).map((l) => l.relPath),
    );
    expect(built).toEqual(listed);
  });
});

import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { indexById } from "../src/lib/detail/related";
import { loadQuartiere } from "../src/lib/export/load-config";
import { applyFilter } from "../src/lib/filter/apply";
import {
  buildFilterIndex,
  countMatches,
  type FilterIndexEntry,
} from "../src/lib/filter/count-index";
import type { FilterState } from "../src/lib/filter/state";
import { loadEntities } from "../src/lib/load-entities";
import {
  BUILD_TEST_TIMEOUT,
  build,
  clientDist,
  mini,
} from "./helpers/build-harness";

function writeJson(path: string, value: Record<string, unknown>): void {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

function prepareParityFixture(): string {
  const dir = mkdtempSync(join(tmpdir(), "chreisplus-filter-count-"));
  cpSync(mini, dir, { recursive: true });

  const parkPath = join(dir, "data", "treffpunkte", "src-a", "tp_park.json");
  const park = JSON.parse(readFileSync(parkPath, "utf8")) as Record<
    string,
    unknown
  >;
  park.quartier = "Testquartier";
  writeJson(parkPath, park);

  writeJson(join(dir, "data", "aktivitaeten", "src-a", "ak_morning.json"), {
    external_id: "src-a:morning",
    first_seen: "2026-08-28T12:00:00+02:00",
    id: "ak_morning",
    kategorien: ["food"],
    lizenz: "cc0",
    manuell_bearbeitet: false,
    quartier: "Testquartier",
    slug: "morning",
    source: "src-a",
    source_url: "https://example.org/morning",
    start: "2026-09-01T09:00:00+02:00",
    ende: "2026-09-01T10:00:00+02:00",
    titel: { de: "Morgenslot" },
    weblokalisierung: "https://example.org/morning",
  });

  const kursPath = join(dir, "data", "aktivitaeten", "src-a", "ak_kurs.json");
  const kurs = JSON.parse(readFileSync(kursPath, "utf8")) as Record<
    string,
    unknown
  >;
  kurs.quartier = "Testquartier";
  writeJson(kursPath, kurs);

  const vereinPath = join(
    dir,
    "data",
    "aktivitaeten",
    "src-a",
    "ak_verein.json",
  );
  const verein = JSON.parse(readFileSync(vereinPath, "utf8")) as Record<
    string,
    unknown
  >;
  verein.quartier = "Testquartier";
  writeJson(vereinPath, verein);

  writeJson(join(dir, "data", "aktivitaeten", "src-a", "ak_today.json"), {
    external_id: "src-a:today",
    first_seen: "2026-08-28T12:00:00+02:00",
    id: "ak_today",
    kategorien: ["make"],
    lizenz: "cc0",
    manuell_bearbeitet: false,
    quartier: "Testquartier",
    slug: "today",
    source: "src-a",
    source_url: "https://example.org/today",
    start: "2026-09-01T18:00:00+02:00",
    titel: { de: "Heute Abend" },
    weblokalisierung: "https://example.org/today",
  });

  writeJson(join(dir, "data", "treffpunkte", "src-a", "tp_hard.json"), {
    adresse: "Hardstrasse 1",
    ausserhalb_perimeter: false,
    external_id: "src-a:hard",
    first_seen: "2026-08-28T12:00:00+02:00",
    id: "tp_hard",
    kategorien: ["make"],
    lat: 47.39,
    lon: 8.51,
    lizenz: "cc0",
    manuell_bearbeitet: false,
    quartier: "Hard",
    slug: "hard",
    source: "src-a",
    source_url: "https://example.org/hard",
    titel: { de: "Hard-Ort" },
  });

  const geoPath = join(dir, "geo", "quartiere.geojson");
  const geo = JSON.parse(readFileSync(geoPath, "utf8")) as {
    features: unknown[];
  };
  geo.features.push({
    type: "Feature",
    properties: { name: "Hard", kreis: 4 },
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [8.5, 47.38],
          [8.52, 47.38],
          [8.52, 47.4],
          [8.5, 47.4],
          [8.5, 47.38],
        ],
      ],
    },
  });
  writeFileSync(geoPath, `${JSON.stringify(geo)}\n`);

  return dir;
}

const nowIso = "2026-09-01T15:00:00+02:00";
const now = new Date(nowIso);

const parityStates: FilterState[] = [
  {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: "treffpunkt",
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: "aktivitaet",
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: "ressource",
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: null,
    kategorien: [],
    quartier: "testquartier",
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis: 4,
    zeit: null,
    page: 1,
  },
  {
    typ: null,
    kategorien: ["meet"],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: null,
    kategorien: ["food", "meet"],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: "heute",
    page: 1,
  },
  {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: "woche",
    page: 1,
  },
  {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: "wochenende",
    page: 1,
  },
  {
    typ: "treffpunkt",
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: "heute",
    page: 1,
  },
  {
    typ: "aktivitaet",
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: "heute",
    page: 1,
  },
  {
    typ: "aktivitaet",
    kategorien: ["meet"],
    quartier: "testquartier",
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: "treffpunkt",
    kategorien: ["meet"],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: null,
    kategorien: ["make"],
    quartier: null,
    kreis: 4,
    zeit: null,
    page: 1,
  },
  {
    typ: "aktivitaet",
    kategorien: ["food"],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: null,
    kategorien: ["food"],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: "ressource",
    kategorien: [],
    quartier: "testquartier",
    kreis: null,
    zeit: null,
    page: 1,
  },
  {
    typ: null,
    kategorien: ["meet"],
    quartier: null,
    kreis: null,
    zeit: "woche",
    page: 1,
  },
];

describe("filter count index", () => {
  it("countMatches matches applyFilter on karte for 20 sample states", () => {
    const instanceDir = prepareParityFixture();
    try {
      const entities = loadEntities(instanceDir);
      const quartiere = loadQuartiere(instanceDir);
      const byId = indexById(entities);
      const index = buildFilterIndex(entities, byId, now);

      expect(index.length).toBeGreaterThan(5);

      for (const state of parityStates) {
        const expected = applyFilter(entities, state, byId, {
          mount: "karte",
          now,
          quartiere,
        }).length;
        const counted = countMatches(index, state, nowIso, quartiere);
        expect(counted, JSON.stringify(state)).toBe(expected);
      }
    } finally {
      rmSync(instanceDir, { recursive: true, force: true });
    }
  });

  it("buildFilterIndex skips organisations and entities without quartier", () => {
    const instanceDir = prepareParityFixture();
    try {
      const entities = loadEntities(instanceDir);
      const byId = indexById(entities);
      const index = buildFilterIndex(entities, byId, now);
      const types = new Set(index.map((e) => e.t));
      expect(types.has("treffpunkt")).toBe(true);
      expect(types.has("aktivitaet")).toBe(true);
      expect(index.every((e) => e.q.length > 0)).toBe(true);
      expect(entities.some((e) => e.entitaet === "organisation")).toBe(true);
    } finally {
      rmSync(instanceDir, { recursive: true, force: true });
    }
  });

  it("writes karte/filter-index.json during astro build", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    const instanceDir = prepareParityFixture();
    try {
      build(instanceDir);
      const path = join(clientDist, "karte", "filter-index.json");
      const raw = readFileSync(path, "utf8");
      const parsed = JSON.parse(raw) as FilterIndexEntry[];
      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed.length).toBeGreaterThan(0);
      expect(parsed[0]).toMatchObject({
        t: expect.stringMatching(/^(aktivitaet|ressource|treffpunkt)$/),
        k: expect.any(Array),
        q: expect.any(String),
      });
    } finally {
      rmSync(instanceDir, { recursive: true, force: true });
    }
  });
});

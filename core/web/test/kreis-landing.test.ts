import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { agendaFilterPath } from "../src/lib/agenda/paths";
import { slugOf } from "../src/lib/detail/accessors";
import { indexById } from "../src/lib/detail/related";
import { buildSeoFiles } from "../src/lib/detail/seo-files";
import type { QuartierDef } from "../src/lib/export/load-config";
import { karteFilterPath } from "../src/lib/karte/paths";
import {
  ALLE_KREISE_VALUE,
  cityActivityState,
  cityLanding,
  cityLandingJsonLd,
  kreisActivityState,
  kreisChoiceLabel,
  kreisHeaderState,
  kreisLanding,
  kreisLandingJsonLd,
  kreisLandingLocs,
  kreisLandingPath,
  kreisQuartierNames,
  kreisQueryTarget,
  mapAreaState,
  parseKreisKnr,
  selectCityActivities,
  selectCityPlaces,
  selectKreisActivities,
  selectKreisPlaces,
  selectMapEntities,
  startPath,
  treffpunktSampleRank,
} from "../src/lib/kreis/landing";
import type { JoinedEntity } from "../src/lib/types";

describe("parseKreisKnr", () => {
  const allowed = new Set([0, 4]);

  it("accepts a known number and the number 0", () => {
    expect(parseKreisKnr("4", allowed)).toBe(4);
    expect(parseKreisKnr("0", allowed)).toBe(0);
  });

  it("rejects leading zeros, unknown numbers, and non-digits", () => {
    expect(parseKreisKnr("04", allowed)).toBeNull();
    expect(parseKreisKnr("00", allowed)).toBeNull();
    expect(parseKreisKnr("99", allowed)).toBeNull();
    expect(parseKreisKnr("4a", allowed)).toBeNull();
    expect(parseKreisKnr("", allowed)).toBeNull();
    expect(parseKreisKnr(undefined, allowed)).toBeNull();
  });
});

describe("kreisChoiceLabel", () => {
  const named: QuartierDef[] = [
    { name: "Aussersihl", slug: "aussersihl", kreis: 4 },
    { name: "Hard", slug: "hard", kreis: 4 },
    { name: "Altstadt", slug: "altstadt", kreis: 1 },
    { name: "Ohne", slug: "ohne", kreis: null },
  ];

  it("names the Kreis from its Quartiere", () => {
    expect(kreisQuartierNames(4, named)).toEqual(["Aussersihl", "Hard"]);
    expect(kreisQuartierNames(9, named)).toEqual([]);
    expect(kreisChoiceLabel(4, named)).toBe("Kreis 4 | Aussersihl, Hard");
    expect(kreisChoiceLabel(1, named)).toBe("Kreis 1 | Altstadt");
    expect(kreisChoiceLabel(9, named)).toBe("Kreis 9");
  });
});

describe("kreisLandingPath", () => {
  it("builds /de/kreis/{n}/ with the base prefix", () => {
    expect(kreisLandingPath(4, "/")).toBe("/de/kreis/4/");
    expect(kreisLandingPath(4, "/app")).toBe("/app/de/kreis/4/");
  });
});

const quartiere: QuartierDef[] = [
  { name: "Hard", slug: "hard", kreis: 4 },
  { name: "Escher Wyss", slug: "escher-wyss", kreis: 5 },
];

function place(slug: string, quartier = "Hard"): JoinedEntity {
  return {
    id: `tp_${slug}`,
    external_id: slug,
    source: "test",
    last_seen: null,
    first_seen: "2026-01-01T00:00:00+01:00",
    entitaet: "treffpunkt",
    slug,
    titel: { de: slug },
    quartier,
  } as JoinedEntity;
}

describe("selectKreisPlaces", () => {
  const now = new Date("2026-09-24T18:00:00+02:00");
  const publishA = new Date("2026-09-24T08:00:00.000Z");
  const publishB = new Date("2026-01-01T00:00:00.000Z");
  const slugs = ["a", "b", "c", "d", "e", "f", "g", "h"];

  function sample(buildInstant: Date, extra: JoinedEntity[] = []) {
    const entities = [...slugs.map((slug) => place(slug)), ...extra];
    return selectKreisPlaces({
      entities,
      byId: indexById(entities),
      quartiere,
      knr: 4,
      now,
      buildInstant,
    }).map((entity) => entity.slug);
  }

  it("ranks with FNV-1a and keeps at most six, stable for one publish", () => {
    const first = sample(publishA);
    const second = sample(publishA);
    expect(first).toEqual(["b", "c", "a", "f", "g", "d"]);
    expect(second).toEqual(first);
    expect(first).toEqual(
      [...slugs]
        .sort((left, right) => {
          const diff =
            treffpunktSampleRank(publishA, 4, left) -
            treffpunktSampleRank(publishA, 4, right);
          return diff !== 0 ? diff : left.localeCompare(right);
        })
        .slice(0, 6),
    );
  });

  it("can change with the next publish", () => {
    expect(sample(publishB)).toEqual(["h", "e", "d", "g", "f", "a"]);
  });

  it("returns every candidate when the Kreis has fewer than six", () => {
    const entities = [place("a"), place("b")];
    const picked = selectKreisPlaces({
      entities,
      byId: indexById(entities),
      quartiere,
      knr: 4,
      now,
      buildInstant: publishA,
    });
    expect(picked.map((entity) => entity.slug).sort()).toEqual(["a", "b"]);
  });

  it("ignores another Kreis even when entity.kreis is set", () => {
    const outsider = place("other", "Escher Wyss");
    (outsider as Record<string, unknown>).kreis = 4;
    expect(sample(publishA, [outsider])).not.toContain("other");
  });
});

function ak(
  slug: string,
  start: string,
  ende: string | null,
  quartier = "Hard",
): JoinedEntity {
  return {
    id: `ak_${slug}`,
    external_id: slug,
    source: "test",
    last_seen: null,
    first_seen: "2026-01-01T00:00:00+01:00",
    entitaet: "aktivitaet",
    slug,
    titel: { de: slug },
    start,
    ende,
    quartier,
  } as JoinedEntity;
}

describe("selectMapEntities", () => {
  const now = new Date("2026-09-24T18:00:00+02:00");

  it("keeps Aktivitäten, Ressourcen and Treffpunkte in the Kreis and drops the rest", () => {
    const park = place("park");
    const kitchen = {
      ...place("kueche"),
      id: "rs_kueche",
      entitaet: "ressource",
      treffpunkt_id: park.id,
      quartier: undefined,
    } as JoinedEntity;
    const meeting = ak(
      "treffen",
      "2026-09-24T19:00:00+02:00",
      "2026-09-24T20:00:00+02:00",
    );
    const ended = ak(
      "vorbei",
      "2026-09-23T10:00:00+02:00",
      "2026-09-23T11:00:00+02:00",
    );
    const elsewhere = place("wyss", "Escher Wyss");
    const org = {
      ...place("org"),
      id: "og_org",
      entitaet: "organisation",
    } as JoinedEntity;
    const entities = [park, kitchen, meeting, ended, elsewhere, org];
    const picked = selectMapEntities({
      entities,
      byId: indexById(entities),
      quartiere,
      kreis: 4,
      now,
    }).map((entity) => entity.slug);
    expect(picked.sort()).toEqual(["kueche", "park", "treffen"]);
  });

  it("includes every Kreis when kreis is null", () => {
    const entities = [place("hard"), place("wyss", "Escher Wyss")];
    expect(
      selectMapEntities({
        entities,
        byId: indexById(entities),
        quartiere,
        kreis: null,
        now,
      }).map((entity) => entity.slug),
    ).toEqual(["hard", "wyss"]);
  });
});

describe("selectKreisActivities", () => {
  const now = new Date("2026-09-24T18:00:00+02:00");

  function shown(entities: JoinedEntity[]) {
    return selectKreisActivities({
      entities,
      byId: indexById(entities),
      quartiere,
      knr: 4,
      now,
    });
  }

  function slugs(groups: ReturnType<typeof shown>): string[] {
    return [
      ...groups.today.map((row) => slugOf(row.entity)),
      ...groups.laterDays.flatMap((day) =>
        day.rows.map((row) => slugOf(row.entity)),
      ),
    ];
  }

  it("drops an ended occurrence and keeps one still running and one later today", () => {
    const groups = shown([
      ak("ended", "2026-09-24T16:00:00+02:00", "2026-09-24T17:00:00+02:00"),
      ak("running", "2026-09-24T17:00:00+02:00", "2026-09-24T19:00:00+02:00"),
      ak("later", "2026-09-24T20:00:00+02:00", "2026-09-24T21:00:00+02:00"),
    ]);
    expect(slugs(groups)).toEqual(["running", "later"]);
    expect(groups.todayKey).toBe("2026-09-24");
    expect(groups.laterDays).toEqual([]);
  });

  it("keeps an overnight occurrence on today", () => {
    const groups = shown([
      ak("overnight", "2026-09-23T22:00:00+02:00", "2026-09-24T23:00:00+02:00"),
    ]);
    expect(groups.today.map((row) => row.dayKey)).toEqual(["2026-09-24"]);
    expect(slugs(groups)).toEqual(["overnight"]);
  });

  it("shows every remaining card today when that is already nine or more", () => {
    const entities = Array.from({ length: 12 }, (_, index) =>
      ak(
        `tod-${String(index).padStart(2, "0")}`,
        "2026-09-24T19:00:00+02:00",
        "2026-09-24T20:00:00+02:00",
      ),
    );
    entities.push(
      ak("fri", "2026-09-25T10:00:00+02:00", "2026-09-25T11:00:00+02:00"),
    );
    const groups = shown(entities);
    expect(groups.today).toHaveLength(12);
    expect(groups.laterDays).toEqual([]);
    expect(groups.today.every((row) => row.dayKey === "2026-09-24")).toBe(true);
  });

  it("fills from the next day until nine when today has three", () => {
    const entities = [
      ak("tod-0", "2026-09-24T19:00:00+02:00", "2026-09-24T20:00:00+02:00"),
      ak("tod-1", "2026-09-24T19:30:00+02:00", "2026-09-24T20:30:00+02:00"),
      ak("tod-2", "2026-09-24T20:00:00+02:00", "2026-09-24T21:00:00+02:00"),
      ...Array.from({ length: 8 }, (_, index) =>
        ak(
          `fri-${index}`,
          `2026-09-25T${String(8 + index).padStart(2, "0")}:00:00+02:00`,
          `2026-09-25T${String(9 + index).padStart(2, "0")}:00:00+02:00`,
        ),
      ),
    ];
    const groups = shown(entities);
    expect(groups.today.map((row) => row.entity.slug)).toEqual([
      "tod-0",
      "tod-1",
      "tod-2",
    ]);
    expect(groups.laterDays.map((day) => day.dayKey)).toEqual(["2026-09-25"]);
    expect(groups.laterDays[0]?.rows.map((row) => row.entity.slug)).toEqual([
      "fri-0",
      "fri-1",
      "fri-2",
      "fri-3",
      "fri-4",
      "fri-5",
    ]);
  });

  it("shows the whole window when fewer than nine remain", () => {
    const groups = shown([
      ak("tod-0", "2026-09-24T19:00:00+02:00", "2026-09-24T20:00:00+02:00"),
      ak("tod-1", "2026-09-24T19:30:00+02:00", "2026-09-24T20:30:00+02:00"),
      ak("tod-2", "2026-09-24T20:00:00+02:00", "2026-09-24T21:00:00+02:00"),
      ak("fri-0", "2026-09-25T10:00:00+02:00", "2026-09-25T11:00:00+02:00"),
    ]);
    expect(slugs(groups)).toEqual(["tod-0", "tod-1", "tod-2", "fri-0"]);
  });

  it("returns an empty list when the seven-day window has nothing left", () => {
    const groups = shown([
      ak("old", "2026-08-01T10:00:00+02:00", "2026-08-01T11:00:00+02:00"),
    ]);
    expect(groups.today).toEqual([]);
    expect(groups.laterDays).toEqual([]);
  });

  it("excludes an Aktivität whose Quartier is in another Kreis", () => {
    const groups = shown([
      ak(
        "elsewhere",
        "2026-09-24T19:00:00+02:00",
        "2026-09-24T20:00:00+02:00",
        "Escher Wyss",
      ),
    ]);
    expect(slugs(groups)).toEqual([]);
  });
});

describe("kreis landing bundle", () => {
  const now = new Date("2026-09-24T18:00:00+02:00");
  const buildInstant = new Date("2026-09-24T08:00:00.000Z");

  it("points Alle anzeigen at Agenda and Karte for that Kreis", () => {
    expect(agendaFilterPath(kreisActivityState(4), "/")).toBe(
      "/de/agenda/aktivitaet/kreis/4/",
    );
    expect(karteFilterPath(mapAreaState(4), "/")).toBe("/de/karte/kreis/4/");
    expect(kreisHeaderState(4)).toEqual({
      typ: null,
      kategorien: [],
      quartier: null,
      kreis: 4,
      zeit: null,
      page: 1,
    });
  });

  it("is indexable when a past Aktivität is the only member", () => {
    const entities = [
      ak("old", "2026-08-01T10:00:00+02:00", "2026-08-01T11:00:00+02:00"),
    ];
    const landing = kreisLanding({
      entities,
      quartiere,
      knr: 4,
      now,
      buildInstant,
    });
    expect(landing.indexable).toBe(true);
    expect(landing.activities.today).toEqual([]);
    expect(
      kreisLandingJsonLd({
        knr: 4,
        landing,
        base: "/",
        site: "https://example.test",
      }),
    ).toBeNull();
  });

  it("lists shown cards in JSON-LD, activities first", () => {
    const entities = [
      ak("tod-0", "2026-09-24T19:00:00+02:00", "2026-09-24T20:00:00+02:00"),
      place("park"),
    ];
    const landing = kreisLanding({
      entities,
      quartiere,
      knr: 4,
      now,
      buildInstant,
    });
    expect(landing.indexable).toBe(true);
    const jsonLd = kreisLandingJsonLd({
      knr: 4,
      landing,
      base: "/",
      site: "https://example.test",
    });
    expect(jsonLd).toMatchObject({
      "@type": "CollectionPage",
      "@id": "https://example.test/de/kreis/4/",
      url: "https://example.test/de/kreis/4/",
      name: "Kreis 4",
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: 2,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            item: { "@id": "https://example.test/de/aktivitaet/tod-0/" },
          },
          {
            "@type": "ListItem",
            position: 2,
            item: { "@id": "https://example.test/de/treffpunkt/park/" },
          },
        ],
      },
    });
  });

  it("omits a Kreis with no Treffpunkt and no Aktivität from the sitemap", () => {
    const entities = [place("park"), place("other", "Escher Wyss")];
    expect(kreisLandingLocs(entities, "/", null, quartiere)).toEqual([
      "/de/kreis/4/",
      "/de/kreis/5/",
    ]);
    expect(kreisLandingLocs([place("park")], "/", null, quartiere)).toEqual([
      "/de/kreis/4/",
    ]);
    const files = buildSeoFiles({
      entities: [place("park")],
      base: "/",
      site: null,
      kategorien: [],
      quartiere,
      now,
    });
    const sitemap = files.get("sitemap.xml") ?? "";
    expect(sitemap).toContain("/de/kreis/4/</loc>");
    expect(sitemap).not.toContain("/de/kreis/5/");
  });

  it("is not indexable when the Kreis has neither type", () => {
    const landing = kreisLanding({
      entities: [],
      quartiere,
      knr: 4,
      now,
      buildInstant,
    });
    expect(landing.indexable).toBe(false);
  });
});

describe("city start", () => {
  const now = new Date("2026-09-24T18:00:00+02:00");
  const buildInstant = new Date("2026-09-24T08:00:00.000Z");

  it("points Alle anzeigen at the unfiltered Agenda and Karte", () => {
    expect(startPath("/")).toBe("/de/");
    expect(startPath("/app")).toBe("/app/de/");
    expect(agendaFilterPath(cityActivityState(), "/")).toBe(
      "/de/agenda/aktivitaet/",
    );
    expect(karteFilterPath(mapAreaState(null), "/")).toBe("/de/karte/");
  });

  it("redirects only a known Kreis query", () => {
    const allowed = new Set([4]);
    expect(kreisQueryTarget("4", allowed, "/")).toBe("/de/kreis/4/");
    expect(kreisQueryTarget("4", allowed, "/app")).toBe("/app/de/kreis/4/");
    expect(kreisQueryTarget(null, allowed, "/")).toBeNull();
    expect(kreisQueryTarget("", allowed, "/")).toBeNull();
    expect(kreisQueryTarget("04", allowed, "/")).toBeNull();
    expect(kreisQueryTarget("99", allowed, "/")).toBeNull();
  });

  it("sends Alle Kreise back to the start page", () => {
    const allowed = new Set([4]);
    expect(kreisQueryTarget(ALLE_KREISE_VALUE, allowed, "/")).toBe("/de/");
    expect(kreisQueryTarget(ALLE_KREISE_VALUE, allowed, "/app")).toBe(
      "/app/de/",
    );
  });

  it("includes Aktivitäten from every Kreis", () => {
    const hard = ak(
      "hard",
      "2026-09-24T19:00:00+02:00",
      "2026-09-24T20:00:00+02:00",
      "Hard",
    );
    const wyss = ak(
      "wyss",
      "2026-09-24T19:30:00+02:00",
      "2026-09-24T20:30:00+02:00",
      "Escher Wyss",
    );
    const entities = [hard, wyss];
    const groups = selectCityActivities({
      entities,
      byId: indexById(entities),
      quartiere,
      now,
    });
    expect([
      ...groups.today.map((row) => slugOf(row.entity)),
      ...groups.laterDays.flatMap((day) =>
        day.rows.map((row) => slugOf(row.entity)),
      ),
    ]).toEqual(["hard", "wyss"]);
  });

  it("samples Treffpunkte from the whole city, stable for one publish", () => {
    const entities = [
      place("hard-a"),
      place("hard-b"),
      place("wyss", "Escher Wyss"),
    ];
    const picked = () =>
      selectCityPlaces({
        entities,
        byId: indexById(entities),
        quartiere,
        now,
        buildInstant,
      }).map((entity) => entity.slug);
    const first = picked();
    expect(picked()).toEqual(first);
    expect(first).toContain("wyss");
    expect(first).toHaveLength(3);
  });

  it("lists shown city cards in JSON-LD and omits an empty page", () => {
    const entities = [
      ak("tod-0", "2026-09-24T19:00:00+02:00", "2026-09-24T20:00:00+02:00"),
      place("park"),
      place("wyss", "Escher Wyss"),
    ];
    const landing = cityLanding({ entities, quartiere, now, buildInstant });
    expect(landing.places.map((entity) => entity.slug)).toContain("wyss");
    expect(
      cityLandingJsonLd({
        landing,
        base: "/",
        site: "https://example.test",
      }),
    ).toMatchObject({
      "@type": "CollectionPage",
      "@id": "https://example.test/de/",
      url: "https://example.test/de/",
      name: "Was läuft im",
    });
    expect(
      cityLandingJsonLd({
        landing: cityLanding({
          entities: [],
          quartiere,
          now,
          buildInstant,
        }),
        base: "/",
        site: "https://example.test",
      }),
    ).toBeNull();
  });
});

const webRoot = fileURLToPath(new URL("..", import.meta.url));

describe("DetailHead jsonLd", () => {
  const headProps = {
    title: "Kreis 4",
    description: "Treffpunkte und Aktivitäten in Kreis 4.",
    canonical: "https://example.test/de/kreis/4/",
  };

  it("emits the script only when jsonLd is passed", () => {
    const head = readFileSync(
      join(webRoot, "src/components/DetailHead.astro"),
      "utf8",
    );
    expect(head).toContain("jsonLd?: Record<string, unknown>");
    expect(head).toContain("jsonLd === undefined ? []");
    expect(head).toContain('type="application/ld+json"');
  });

  it("renders JSON-LD only when jsonLd is supplied", async () => {
    const { getViteConfig } = await import("astro/config");
    const { experimental_AstroContainer: AstroContainer } = await import(
      "astro/container"
    );
    const { createServer } = await import("vite");

    const viteConfig = await getViteConfig(
      {},
      {
        configFile: false,
        root: webRoot,
        srcDir: "./src",
      },
    )({ mode: "test", command: "serve" });
    const server = await createServer(viteConfig);
    await server.pluginContainer.buildStart({});
    try {
      const DetailHead = (
        await server.ssrLoadModule("/src/components/DetailHead.astro")
      ).default;
      const container = await AstroContainer.create();

      const withoutJsonLd = await container.renderToString(DetailHead, {
        props: headProps,
      });
      expect(withoutJsonLd).not.toContain("application/ld+json");

      const withJsonLd = await container.renderToString(DetailHead, {
        props: {
          ...headProps,
          jsonLd: {
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: "Kreis 4",
          },
        },
      });
      expect(withJsonLd).toContain("application/ld+json");
      expect(withJsonLd).toContain("CollectionPage");
    } finally {
      await server.close();
    }
  });
});

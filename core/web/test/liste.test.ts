import { describe, expect, it } from "vitest";

import type { FilterState } from "../src/lib/filter/state";
import { cardModel, seasonSlotsForQuartiere } from "../src/lib/liste/card";
import {
  LIST_HEADING,
  listMetaDescription,
  listPageTitle,
  PAGE_SIZE,
} from "../src/lib/liste/constants";
import { buildHubJsonLd, buildListJsonLd } from "../src/lib/liste/jsonld";
import { paginate } from "../src/lib/liste/paginate";
import { listHubPath, listPagePath, parseSeite } from "../src/lib/liste/paths";
import { listLocs } from "../src/lib/liste/sitemap";
import { compareByTitelDe, sortByTitelDe } from "../src/lib/liste/sort";
import type { JoinedEntity } from "../src/lib/types";

function entity(
  over: Partial<JoinedEntity> & Pick<JoinedEntity, "id">,
): JoinedEntity {
  return {
    external_id: "x",
    source: "src-a",
    last_seen: null,
    first_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "treffpunkt",
    slug: "s",
    titel: { de: "T" },
    ...over,
  };
}

const park = entity({
  id: "tp_park",
  slug: "park",
  titel: { de: "Park" },
  adresse: "Teststrasse 1",
  lat: 47.38,
  lon: 8.54,
  kategorien: ["meet"],
  bilder: [{ bild_url: "/park.webp", bild_herkunft: "eigen" }],
  source_url: "https://example.org/park",
});

const org = entity({
  id: "og_src-a",
  external_id: "src-a:src-a",
  entitaet: "organisation",
  slug: "src-a",
  name: "Quelle A",
  website: "https://example.org",
  titel: undefined,
});

const woche = entity({
  id: "ak_woche",
  external_id: "src-a:event-2",
  entitaet: "aktivitaet",
  slug: "woche",
  titel: { de: "Wöchentlich" },
  treffpunkt_id: "tp_park",
  start: "2026-09-02T18:00:00+02:00",
  wiederholung: "FREQ=WEEKLY;BYDAY=WE",
  weblokalisierung: "https://example.org/woche",
});

const verein = entity({
  id: "ak_verein",
  external_id: "src-a:event-3",
  entitaet: "aktivitaet",
  slug: "verein",
  titel: { de: "Vereinsanlass" },
  organisation_id: "og_src-a",
  start: "2026-09-03T19:00:00+02:00",
});

const kueche = entity({
  id: "rs_kueche",
  external_id: "src-a:kueche-1",
  entitaet: "ressource",
  slug: "kueche",
  titel: { de: "Küche" },
  treffpunkt_id: "tp_park",
  ressourcenart: "raeume",
});

describe("sortByTitelDe", () => {
  it("uses de base sensitivity and slug tie-break", () => {
    const a = entity({ id: "1", slug: "b", titel: { de: "Älpler" } });
    const b = entity({ id: "2", slug: "a", titel: { de: "Alpin" } });
    const c = entity({ id: "3", slug: "z", titel: { de: "Alpin" } });
    const sorted = sortByTitelDe([c, a, b]);
    expect(sorted.map((e) => e.id)).toEqual(["2", "3", "1"]);
  });

  it("delegates to compareByTitelDe for deterministic list ordering", () => {
    const a = entity({ id: "1", slug: "b", titel: { de: "Älpler" } });
    const b = entity({ id: "2", slug: "a", titel: { de: "Alpin" } });
    const c = entity({ id: "3", slug: "z", titel: { de: "Alpin" } });
    const unsorted = [c, a, b];
    const fromSort = sortByTitelDe(unsorted);
    const fromCompare = [...unsorted].sort(compareByTitelDe);
    expect(fromSort.map((entry) => entry.id)).toEqual(
      fromCompare.map((entry) => entry.id),
    );
  });
});

describe("paginate", () => {
  it("splits 21 items at size 20", () => {
    const items = Array.from({ length: 21 }, (_, i) => i);
    const p1 = paginate(items, 20, 1);
    const p2 = paginate(items, 20, 2);
    expect(PAGE_SIZE).toBe(20);
    expect(p1.items).toHaveLength(20);
    expect(p1.totalPages).toBe(2);
    expect(p1.totalItems).toBe(21);
    expect(p2.items).toEqual([20]);
    expect(p2.page).toBe(2);
  });

  it("keeps one empty page for zero items", () => {
    const empty = paginate([], 20, 1);
    expect(empty).toEqual({ items: [], page: 1, totalPages: 1, totalItems: 0 });
  });

  it("paginates size 2 and 5 items into 3 pages", () => {
    expect(paginate([1, 2, 3, 4, 5], 2, 3).items).toEqual([5]);
    expect(paginate([1, 2, 3, 4, 5], 2, 1).totalPages).toBe(3);
  });
});

describe("list paths", () => {
  it("never emits /1/", () => {
    expect(listHubPath("/")).toBe("/de/liste/");
    expect(listPagePath("treffpunkt", 1, "/")).toBe("/de/liste/treffpunkt/");
    expect(listPagePath("treffpunkt", 2, "/")).toBe("/de/liste/treffpunkt/2/");
    expect(listPagePath("aktivitaet", 1, "/app/")).toBe(
      "/app/de/liste/aktivitaet/",
    );
    expect(parseSeite("2")).toBe(2);
    expect(parseSeite("1")).toBeNull();
    expect(parseSeite("0")).toBeNull();
    expect(parseSeite("x")).toBeNull();
  });
});

describe("list copy", () => {
  it("puts the page number in the document title, not the h1 word", () => {
    expect(listPageTitle("treffpunkt", 1)).toBe("Treffpunkte");
    expect(listPageTitle("treffpunkt", 2)).toBe("Treffpunkte – Seite 2");
    expect(listMetaDescription("treffpunkt", 1)).toBe("Liste der Treffpunkte.");
    expect(listMetaDescription("aktivitaet", 2)).toBe(
      "Liste der Aktivitäten, Seite 2.",
    );
    expect(LIST_HEADING.ressource).toBe("Ressourcen");
  });
});

describe("cardModel", () => {
  it("builds type-specific cards without lat/lon", () => {
    const labels = new Map([["meet", "Treffen"]]);
    const all = [park, org, woche, verein, kueche];
    const parkCard = cardModel(park, all, labels, "/");
    expect(parkCard.id).toBe("tp_park");
    expect(parkCard.typeLabel).toBe("Treffpunkt");
    expect(parkCard.href).toBe("/de/treffpunkt/park/");
    expect(parkCard.categories).toEqual([
      {
        key: "meet",
        label: "Treffen",
        href: "/de/liste/treffpunkt/kategorie/meet/",
      },
    ]);

    const onMeet = cardModel(park, all, labels, "/", {
      typ: "treffpunkt",
      kategorien: ["meet"],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    });
    expect(onMeet.categories[0]?.href).toBeNull();
    expect(parkCard.place).toEqual({
      kind: "address",
      adresse: "Teststrasse 1",
      quartier: null,
    });
    expect(parkCard.quelleText).toBe("example.org");
    expect(parkCard.quartier).toBeNull();
    expect(JSON.stringify(parkCard)).not.toContain("47.38");
    expect(parkCard.times).toEqual([]);

    const vereinCard = cardModel(verein, all, labels, "/");
    expect(vereinCard.place).toEqual({ kind: "org", name: "Quelle A" });
    expect(vereinCard.href).toBe("/de/aktivitaet/verein/");
    expect(vereinCard.times[0]?.visible).toBe("03.09.2026 19:00");

    const wocheCard = cardModel(woche, all, labels, "/");
    expect(wocheCard.place?.kind).toBe("treffpunkt");
    expect(wocheCard.wiederholung).toBe("FREQ=WEEKLY;BYDAY=WE");

    const kuecheCard = cardModel(kueche, all, labels, "/");
    expect(kuecheCard.categories).toEqual([]);
    expect(kuecheCard.place).toEqual({
      kind: "treffpunkt",
      href: "/de/treffpunkt/park/",
      label: "Park",
    });
  });

  it("uses organisation address before weblokalisierung", () => {
    const haus = entity({
      id: "og_haus",
      entitaet: "organisation",
      slug: "haus",
      name: "Haus",
      adresse: "Langmauerstrasse 7, 8006 Zürich",
      quartier: "Hottingen",
      titel: undefined,
    });
    const kurs = entity({
      id: "ak_kurs",
      entitaet: "aktivitaet",
      slug: "kurs",
      organisation_id: "og_haus",
      weblokalisierung: "https://haus.example/kurs",
      start: "2026-09-01T18:00:00+02:00",
    });
    const card = cardModel(kurs, [kurs, haus], new Map(), "/");
    expect(card.place).toEqual({
      kind: "address",
      adresse: "Langmauerstrasse 7, 8006 Zürich",
      quartier: "Hottingen",
    });
    expect(card.quartier).toBe("Hottingen");
    expect(card.quartierSeason).toBeGreaterThanOrEqual(1);
    expect(card.quartierSeason).toBeLessThanOrEqual(3);
    expect(
      cardModel(kurs, [kurs, haus], new Map(), "/", null, undefined, "card", [
        { name: "Hottingen", slug: "hottingen", kreis: 7 },
      ]).quartierSeason,
    ).toBe(1);
  });

  it("deals the three season colours evenly and stably", () => {
    const quartiere = ["a", "b", "c", "d", "e", "f", "g"].map((slug) => ({
      name: slug,
      slug,
      kreis: 1,
    }));
    const slots = seasonSlotsForQuartiere(quartiere);
    const counts = [1, 2, 3].map(
      (slot) => [...slots.values()].filter((value) => value === slot).length,
    );
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
    expect(seasonSlotsForQuartiere(quartiere)).toEqual(slots);
  });

  it("adds themed type, image, and icon fields", () => {
    const labels = new Map([["meet", "Treffen"]]);
    const all = [park, woche, kueche];
    const assets = {
      icons: { meet: "theme/assets/icons/meet.svg" },
      fallbacks: { meet: "theme/assets/fallbacks/meet.svg" },
    };

    const parkCard = cardModel(park, all, labels, "/", null, assets);
    expect(parkCard.typeKey).toBe("treffpunkt");
    expect(parkCard.image).toEqual({
      kind: "url",
      src: "/park.webp",
      alt: "Park",
    });
    expect(parkCard.categoryIcons[0]?.src).toBe("/theme-assets/icons/meet.svg");

    const activityCard = cardModel(
      woche,
      all,
      labels,
      "/portal/",
      null,
      assets,
    );
    expect(activityCard.typeKey).toBe("aktivitaet");
    expect(activityCard.image).toEqual({
      kind: "url",
      src: "/park.webp",
      alt: "Wöchentlich",
    });
    expect(activityCard.categoryIcons).toEqual([]);

    const resourceCard = cardModel(kueche, all, labels, "/", null, assets);
    expect(resourceCard.typeKey).toBe("ressource");
    expect(resourceCard.image).toEqual({ kind: "tint" });
  });

  it("uses card tint for cards but preserves detail none for Ressource and image-less Treffpunkt", () => {
    const labels = new Map<string, string>();
    const imagelessTreffpunkt = entity({
      id: "tp_plain",
      slug: "plain",
      titel: { de: "Plain" },
    });
    const all = [imagelessTreffpunkt, kueche];

    expect(
      cardModel(kueche, all, labels, "/", null, undefined, "card").image,
    ).toEqual({ kind: "tint" });
    expect(
      cardModel(kueche, all, labels, "/", null, undefined, "detail").image,
    ).toEqual({ kind: "none" });
    expect(
      cardModel(imagelessTreffpunkt, all, labels, "/", null, undefined, "card")
        .image,
    ).toEqual({ kind: "tint" });
    expect(
      cardModel(
        imagelessTreffpunkt,
        all,
        labels,
        "/",
        null,
        undefined,
        "detail",
      ).image,
    ).toEqual({ kind: "none" });
  });

  it("does not link category keys absent from kategorien.yml", () => {
    const labels = new Map([["meet", "Treffen"]]);
    const rogue = entity({
      id: "tp_rogue",
      slug: "rogue",
      titel: { de: "Rogue" },
      kategorien: ["nonesuch", "meet"],
    });
    expect(cardModel(rogue, [rogue], labels, "/").categories).toEqual([
      { key: "nonesuch", label: "nonesuch", href: null },
      {
        key: "meet",
        label: "Treffen",
        href: "/de/liste/treffpunkt/kategorie/meet/",
      },
    ]);
    expect(
      cardModel(rogue, [rogue], labels, "/", {
        typ: "treffpunkt",
        kategorien: ["meet"],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      }).categories,
    ).toEqual([
      { key: "nonesuch", label: "nonesuch", href: null },
      { key: "meet", label: "Treffen", href: null },
    ]);
  });

  it("uses the event page as Quelle, not an ics feed", () => {
    const labels = new Map([["meet", "Treffen"]]);
    const event = entity({
      id: "ak_ics",
      entitaet: "aktivitaet",
      slug: "ics-event",
      titel: { de: "ICS Event" },
      start: "2026-09-03T19:00:00+02:00",
      weblokalisierung: "https://8004.example/events/ping",
      source_url: "https://8004.example/api/events.ics",
      organisation_id: "og_src-a",
    });
    const card = cardModel(event, [event, org], labels, "/");
    expect(card.quelleHref).toBe("https://8004.example/events/ping");
    expect(card.quelleText).toBe("8004.example");
  });
});

describe("list JSON-LD", () => {
  it("builds hub CollectionPage without mainEntity", () => {
    const ld = buildHubJsonLd("/", null);
    expect(ld["@type"]).toBe("CollectionPage");
    expect(ld.name).toBe("Liste");
    expect(ld).not.toHaveProperty("mainEntity");
    expect(ld).not.toHaveProperty("description");
  });

  it("uses global ItemList positions on page 2", () => {
    const items = Array.from({ length: 21 }, (_, i) =>
      entity({
        id: `tp_${i}`,
        slug: `park-${String(i + 1).padStart(2, "0")}`,
        titel: { de: `Park ${String(i + 1).padStart(2, "0")}` },
      }),
    );
    const page2 = items.slice(20);
    const state: FilterState = {
      typ: "treffpunkt",
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 2,
    };
    const ld = buildListJsonLd({
      state,
      heading: "Treffpunkte",
      totalItems: 21,
      items: page2,
      base: "/",
      site: null,
    });
    expect(ld).not.toHaveProperty("description");
    const main = ld.mainEntity as {
      numberOfItems: number;
      itemListElement: { position: number; item: { "@id": string } }[];
    };
    expect(main.numberOfItems).toBe(21);
    expect(Array.isArray(main.itemListElement)).toBe(true);
    expect(main.itemListElement).toHaveLength(1);
    expect(main.itemListElement[0].position).toBe(21);
    expect(main.itemListElement[0].item["@id"]).toBe("/de/treffpunkt/park-21/");
  });

  it("omits itemListElement when empty", () => {
    const state: FilterState = {
      typ: "treffpunkt",
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    };
    const ld = buildListJsonLd({
      state,
      heading: "Treffpunkte",
      totalItems: 0,
      items: [],
      base: "/",
      site: null,
    });
    const main = ld.mainEntity as Record<string, unknown>;
    expect(main.numberOfItems).toBe(0);
    expect(main).not.toHaveProperty("itemListElement");
  });
});

describe("listLocs", () => {
  it("lists hub, empty page 1, and treffpunkt page 2", () => {
    const treffpunkte = Array.from({ length: 21 }, (_, i) =>
      entity({ id: `tp_${i}`, slug: `p${i}`, titel: { de: `P${i}` } }),
    );
    const locs = listLocs(treffpunkte, "/", null, [], []);
    expect(locs[0]).toBe("/de/liste/");
    expect(locs).toContain("/de/liste/treffpunkt/");
    expect(locs).toContain("/de/liste/treffpunkt/2/");
    expect(locs).not.toContain("/de/liste/treffpunkt/1/");
    expect(locs).toContain("/de/liste/aktivitaet/");
    expect(locs).not.toContain("/de/liste/aktivitaet/2/");
  });

  it("keeps Aktivität page 1 when remaining is empty and does not paginate past-only extras", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const past = Array.from({ length: 21 }, (_, i) =>
      entity({
        id: `ak_${i}`,
        entitaet: "aktivitaet",
        slug: `past-${i}`,
        titel: { de: `Past ${i}` },
        start: "2026-08-01T18:00:00+02:00",
        ende: "2026-08-01T19:00:00+02:00",
      }),
    );
    const locs = listLocs(past, "/", null, [], [], now);
    expect(locs).toContain("/de/liste/aktivitaet/");
    expect(locs).not.toContain("/de/liste/aktivitaet/2/");
  });
});

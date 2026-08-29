import { describe, expect, it } from "vitest";

import type { JoinedEntity } from "../src/lib/types";
import { cardModel } from "../src/lib/liste/card";
import { LIST_HEADING, PAGE_SIZE, listMetaDescription, listPageTitle } from "../src/lib/liste/constants";
import { paginate } from "../src/lib/liste/paginate";
import { listHubPath, listPagePath, parseSeite } from "../src/lib/liste/paths";
import { sortByTitelDe } from "../src/lib/liste/sort";

function entity(over: Partial<JoinedEntity> & Pick<JoinedEntity, "id">): JoinedEntity {
  return {
    external_id: "x",
    source: "src-a",
    last_seen: null,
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
    expect(listPagePath("aktivitaet", 1, "/app/")).toBe("/app/de/liste/aktivitaet/");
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
    expect(listMetaDescription("aktivitaet", 2)).toBe("Liste der Aktivitäten, Seite 2.");
    expect(LIST_HEADING.ressource).toBe("Ressourcen");
  });
});

describe("cardModel", () => {
  it("builds type-specific cards without lat/lon", () => {
    const labels = new Map([["meet", "Treffen"]]);
    const all = [park, org, woche, verein, kueche];
    const parkCard = cardModel(park, all, labels, "/");
    expect(parkCard.typeLabel).toBe("Treffpunkt");
    expect(parkCard.href).toBe("/de/treffpunkt/park/");
    expect(parkCard.categories).toEqual(["Treffen"]);
    expect(parkCard.quelleText).toBe("example.org");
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
    expect(kuecheCard.place).toEqual({
      kind: "treffpunkt",
      href: "/de/treffpunkt/park/",
      label: "Park",
    });
  });
});

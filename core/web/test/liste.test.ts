import { describe, expect, it } from "vitest";

import type { JoinedEntity } from "../src/lib/types";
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

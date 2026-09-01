import { describe, expect, it } from "vitest";

import { applyFilter, entityQuartier } from "../src/lib/filter/apply";
import { parseFilterPath, serializeFilterPath } from "../src/lib/filter/parse";
import type { FilterState } from "../src/lib/filter/state";
import { indexById } from "../src/lib/detail/related";
import type { JoinedEntity } from "../src/lib/types";

const keys = new Set(["food", "make", "meet"]);
const slugs = new Set(["testquartier", "2"]);

function roundTrip(state: FilterState): void {
  const segs = serializeFilterPath(state);
  expect(parseFilterPath(segs, keys, slugs)).toEqual(state);
}

describe("parseFilterPath / serializeFilterPath", () => {
  it("round-trips type, paging, sorted keys, mixed quartier, and full combo", () => {
    roundTrip({ typ: "treffpunkt", kategorien: [], quartier: null, page: 1 });
    roundTrip({ typ: "treffpunkt", kategorien: [], quartier: null, page: 2 });
    roundTrip({ typ: null, kategorien: ["food", "meet"], quartier: null, page: 1 });
    roundTrip({ typ: null, kategorien: [], quartier: "testquartier", page: 1 });
    roundTrip({
      typ: "aktivitaet",
      kategorien: ["food", "meet"],
      quartier: "testquartier",
      page: 2,
    });
  });

  it("rejects non-canonical and unknown paths", () => {
    expect(parseFilterPath(["kategorie", "meet+food"], keys, slugs)).toBeNull();
    expect(parseFilterPath(["kategorie", "nonesuch"], keys, slugs)).toBeNull();
    expect(parseFilterPath(["treffpunkt", "1"], keys, slugs)).toBeNull();
    expect(parseFilterPath([], keys, slugs)).toBeNull();
    expect(parseFilterPath(["quartier"], keys, slugs)).toBeNull();
    expect(parseFilterPath(["kategorie", "food", "treffpunkt"], keys, slugs)).toBeNull();
  });

  it("treats trailing 2 after quartier keyword as slug, then optional page", () => {
    expect(parseFilterPath(["quartier", "2"], keys, slugs)).toEqual({
      typ: null,
      kategorien: [],
      quartier: "2",
      page: 1,
    });
    expect(parseFilterPath(["quartier", "2", "2"], keys, slugs)).toEqual({
      typ: null,
      kategorien: [],
      quartier: "2",
      page: 2,
    });
    expect(serializeFilterPath({ typ: "treffpunkt", kategorien: [], quartier: null, page: 1 })).toEqual([
      "treffpunkt",
    ]);
  });
});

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

describe("applyFilter", () => {
  const park = entity({
    id: "tp_park",
    entitaet: "treffpunkt",
    kategorien: ["meet"],
  });
  const parkWithQ = entity({
    id: "tp_q",
    entitaet: "treffpunkt",
    quartier: "Testquartier",
    kategorien: ["food"],
  });
  const child = entity({
    id: "ak_child",
    entitaet: "aktivitaet",
    treffpunkt_id: "tp_q",
    kategorien: ["food", "meet"],
  });
  const ownQ = entity({
    id: "ak_own",
    entitaet: "aktivitaet",
    quartier: "Testquartier",
    kategorien: ["meet"],
  });
  const kueche = entity({
    id: "rs_kueche",
    entitaet: "ressource",
    treffpunkt_id: "tp_q",
    kategorien: [],
  });
  const all = [park, parkWithQ, child, ownQ, kueche];
  const byId = indexById(all);

  it("ORs category keys and ANDs typ and quartier", () => {
    const food = applyFilter(
      all,
      { typ: null, kategorien: ["food"], quartier: null, page: 1 },
      byId,
    );
    expect(food.map((e) => e.id).sort()).toEqual(["ak_child", "tp_q"]);

    const meetOrFood = applyFilter(
      all,
      { typ: null, kategorien: ["food", "meet"], quartier: null, page: 1 },
      byId,
    );
    expect(meetOrFood.map((e) => e.id).sort()).toEqual(["ak_child", "ak_own", "tp_park", "tp_q"]);

    const q = applyFilter(
      all,
      { typ: null, kategorien: [], quartier: "testquartier", page: 1 },
      byId,
    );
    expect(q.map((e) => e.id).sort()).toEqual(["ak_child", "ak_own", "rs_kueche", "tp_q"]);

    const typed = applyFilter(
      all,
      { typ: "treffpunkt", kategorien: [], quartier: null, page: 1 },
      byId,
    );
    expect(typed.map((e) => e.id).sort()).toEqual(["tp_park", "tp_q"]);
  });

  it("inherits Treffpunkt quartier and excludes empty kategorien when filtering by key", () => {
    expect(entityQuartier(child, byId)).toBe("Testquartier");
    expect(entityQuartier(kueche, byId)).toBe("Testquartier");
    expect(entityQuartier(park, byId)).toBeNull();
    const foodOnly = applyFilter(
      all,
      { typ: null, kategorien: ["food"], quartier: null, page: 1 },
      byId,
    );
    expect(foodOnly.map((e) => e.id)).not.toContain("rs_kueche");
    const noQ = applyFilter(
      all,
      { typ: "treffpunkt", kategorien: [], quartier: "testquartier", page: 1 },
      byId,
    );
    expect(noQ.map((e) => e.id)).toEqual(["tp_q"]);
  });
});

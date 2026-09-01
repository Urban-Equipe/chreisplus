import { describe, expect, it } from "vitest";

import { parseFilterPath, serializeFilterPath } from "../src/lib/filter/parse";
import type { FilterState } from "../src/lib/filter/state";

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

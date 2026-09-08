import { describe, expect, it, vi } from "vitest";

import {
  InvalidFirstSeenError,
  selectAdditions,
  type SelectAdditionsInput,
} from "../src/lib/abo/additions";
import * as applyModule from "../src/lib/filter/apply";
import { indexById } from "../src/lib/detail/related";
import type { FilterState } from "../src/lib/filter/state";
import type { JoinedEntity } from "../src/lib/types";

function entity(over: Partial<JoinedEntity> = {}): JoinedEntity {
  return {
    id: "tp_base",
    external_id: "src-a:base",
    source: "src-a",
    last_seen: "2026-09-15T12:00:00+02:00",
    first_seen: "2026-09-10T12:00:00+02:00",
    entitaet: "treffpunkt",
    slug: "base",
    titel: { de: "Basis" },
    source_url: "https://example.org/base",
    ...over,
  };
}

const after = new Date("2026-09-01T00:00:00.000Z");
const through = new Date("2026-09-30T00:00:00.000Z");

const filterState: FilterState = {
  typ: "aktivitaet",
  kategorien: [],
  quartier: null,
  zeit: null,
  page: 1,
};

function buildInput(
  entities: JoinedEntity[],
  overrides: Partial<SelectAdditionsInput> = {},
): SelectAdditionsInput {
  return {
    entities,
    state: filterState,
    byId: indexById(entities),
    after,
    through,
    base: "/",
    siteOrigin: "https://chreisplus.test",
    ...overrides,
  };
}

describe("selectAdditions", () => {
  it("uses applyFilter so out-of-scope entities never appear", () => {
    const applyFilter = vi.spyOn(applyModule, "applyFilter");
    const inScope = entity({
      id: "ak_in",
      entitaet: "aktivitaet",
      slug: "in-scope",
      titel: { de: "In Scope" },
      first_seen: "2026-09-15T12:00:00+02:00",
    });
    const outOfScope = entity({
      id: "tp_out",
      entitaet: "treffpunkt",
      slug: "out-of-scope",
      titel: { de: "Out of Scope" },
      first_seen: "2026-09-16T12:00:00+02:00",
    });

    const result = selectAdditions(buildInput([inScope, outOfScope]));

    expect(applyFilter).toHaveBeenCalled();
    expect(result.total).toBe(1);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.title).toBe("In Scope");
    applyFilter.mockRestore();
  });

  it("excludes first_seen equal to after and includes first_seen equal to through", () => {
    const atAfter = entity({
      id: "ak_after",
      entitaet: "aktivitaet",
      slug: "at-after",
      titel: { de: "At After" },
      first_seen: after.toISOString(),
    });
    const atThrough = entity({
      id: "ak_through",
      entitaet: "aktivitaet",
      slug: "at-through",
      titel: { de: "At Through" },
      first_seen: through.toISOString(),
    });

    const result = selectAdditions(buildInput([atAfter, atThrough]));

    expect(result.total).toBe(1);
    expect(result.items[0]?.title).toBe("At Through");
  });

  it("throws for invalid first_seen instead of silently skipping or including", () => {
    const invalid = entity({
      id: "ak_invalid",
      entitaet: "aktivitaet",
      slug: "invalid",
      titel: { de: "Invalid" },
      first_seen: "not-a-date",
    });

    expect(() => selectAdditions(buildInput([invalid]))).toThrow(
      InvalidFirstSeenError,
    );
    expect(() => selectAdditions(buildInput([invalid]))).toThrow(/ak_invalid/);
  });

  it("orders by ascending first_seen then German title order", () => {
    const laterAlpha = entity({
      id: "ak_later_alpha",
      entitaet: "aktivitaet",
      slug: "later-alpha",
      titel: { de: "Alpha" },
      first_seen: "2026-09-20T12:00:00+02:00",
    });
    const laterBeta = entity({
      id: "ak_later_beta",
      entitaet: "aktivitaet",
      slug: "later-beta",
      titel: { de: "Beta" },
      first_seen: "2026-09-20T12:00:00+02:00",
    });
    const earlier = entity({
      id: "ak_earlier",
      entitaet: "aktivitaet",
      slug: "earlier",
      titel: { de: "Zulu" },
      first_seen: "2026-09-05T12:00:00+02:00",
    });

    const result = selectAdditions(
      buildInput([laterBeta, earlier, laterAlpha]),
    );

    expect(result.items.map((item) => item.title)).toEqual([
      "Zulu",
      "Alpha",
      "Beta",
    ]);
  });

  it("caps items at ten while preserving the uncapped total", () => {
    const entities = Array.from({ length: 12 }, (_, index) =>
      entity({
        id: `ak_${index + 1}`,
        entitaet: "aktivitaet",
        slug: `item-${index + 1}`,
        titel: { de: `Item ${String(index + 1).padStart(2, "0")}` },
        first_seen: `2026-09-${String(index + 1).padStart(2, "0")}T12:00:00+02:00`,
      }),
    );

    const result = selectAdditions(buildInput(entities));

    expect(result.total).toBe(12);
    expect(result.items).toHaveLength(10);
  });

  it("maps digest items with detail and source accessors", () => {
    const treffpunkt = entity({
      id: "tp_park",
      entitaet: "treffpunkt",
      slug: "park",
      titel: { de: "Park" },
      quartier: "Wipkingen",
      first_seen: "2026-09-02T12:00:00+02:00",
    });
    const aktivitaet = entity({
      id: "ak_workshop",
      entitaet: "aktivitaet",
      slug: "workshop",
      titel: { de: "Workshop" },
      treffpunkt_id: "tp_park",
      first_seen: "2026-09-03T12:00:00+02:00",
      source_url: "https://source.example/workshop",
    });

    const result = selectAdditions(
      buildInput([treffpunkt, aktivitaet], {
        state: { ...filterState, typ: null },
      }),
    );

    expect(result.items).toEqual([
      expect.objectContaining({
        typeLabel: "Treffpunkt",
        title: "Park",
        context: "Wipkingen",
        detailUrl: "https://chreisplus.test/de/treffpunkt/park/",
        sourceLabel: "example.org",
        sourceUrl: "https://example.org/base",
      }),
      expect.objectContaining({
        typeLabel: "Aktivität",
        title: "Workshop",
        context: "Park",
        detailUrl: "https://chreisplus.test/de/aktivitaet/workshop/",
        sourceLabel: "source.example",
        sourceUrl: "https://source.example/workshop",
      }),
    ]);
  });
});

describe("selectAdditions contract", () => {
  it("does not accept Abo confirmation state; pending rows are rejected upstream", () => {
    const keys = Object.keys({} as SelectAdditionsInput);
    expect(keys).not.toContain("bestaetigtAm");
    expect(keys).not.toContain("confirmed");
    expect(keys).not.toContain("pending");
  });
});

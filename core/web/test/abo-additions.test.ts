import { describe, expect, it, vi } from "vitest";

import {
  DigestEntityError,
  type SelectAdditionsInput,
  selectAdditions,
} from "../src/lib/abo/additions";
import { indexById } from "../src/lib/detail/related";
import * as applyModule from "../src/lib/filter/apply";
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
  kreis: null,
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
    quartiere: [],
    ...overrides,
  };
}

function expectDigestEntityError(
  action: () => unknown,
  entityId: string,
): void {
  try {
    action();
    expect.unreachable("expected DigestEntityError");
  } catch (error) {
    expect(error).toBeInstanceOf(DigestEntityError);
    const digestError = error as DigestEntityError;
    expect(digestError.entityId).toBe(entityId);
    expect(digestError.name).toBe("DigestEntityError");
    expect(digestError.message).toBe(entityId);
    expect(digestError.message).not.toMatch(/https?:\/\//);
  }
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

  it("ignores in-scope entities outside the addition window", () => {
    const tooEarly = entity({
      id: "ak_early",
      entitaet: "aktivitaet",
      slug: "early",
      titel: { de: "Too Early" },
      first_seen: "2026-08-15T12:00:00+02:00",
    });
    const inWindow = entity({
      id: "ak_window",
      entitaet: "aktivitaet",
      slug: "window",
      titel: { de: "In Window" },
      first_seen: "2026-09-15T12:00:00+02:00",
    });
    const tooLate = entity({
      id: "ak_late",
      entitaet: "aktivitaet",
      slug: "late",
      titel: { de: "Too Late" },
      first_seen: "2026-10-01T12:00:00+02:00",
    });

    const result = selectAdditions(buildInput([tooEarly, inWindow, tooLate]));

    expect(result.total).toBe(1);
    expect(result.items[0]?.title).toBe("In Window");
  });

  it.each([
    ["not-a-date", "ak_invalid_text"],
    ["2026-09-05", "ak_invalid_date_only"],
    ["2026-09-10T12:00:00", "ak_invalid_no_offset"],
    [" 2026-09-10T12:00:00Z", "ak_invalid_leading_space"],
    ["2026-09-10T12:00:00Z ", "ak_invalid_trailing_space"],
  ])(
    "rejects non-strict first_seen %j with a typed entity error",
    (firstSeen, entityId) => {
      const invalid = entity({
        id: entityId,
        entitaet: "aktivitaet",
        slug: "invalid",
        titel: { de: "Secret Title" },
        source_url: "https://secret.example/item",
        first_seen: firstSeen,
      });

      expectDigestEntityError(
        () => selectAdditions(buildInput([invalid])),
        entityId,
      );
    },
  );

  it("accepts strict ISO instants with Z or numeric offset", () => {
    const withOffset = entity({
      id: "ak_offset",
      entitaet: "aktivitaet",
      slug: "offset",
      titel: { de: "Offset" },
      first_seen: "2026-09-15T12:00:00+02:00",
    });
    const withZ = entity({
      id: "ak_zulu",
      entitaet: "aktivitaet",
      slug: "zulu",
      titel: { de: "Zulu" },
      first_seen: "2026-09-16T12:00:00.000Z",
    });

    const result = selectAdditions(buildInput([withOffset, withZ]));

    expect(result.total).toBe(2);
    expect(result.items.map((item) => item.title)).toEqual(["Offset", "Zulu"]);
  });

  it("orders by ascending first_seen then list title order with slug tie-break", () => {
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
    const laterSameTitleA = entity({
      id: "ak_same_a",
      entitaet: "aktivitaet",
      slug: "aaa",
      titel: { de: "Shared" },
      first_seen: "2026-09-20T12:00:00+02:00",
    });
    const laterSameTitleB = entity({
      id: "ak_same_b",
      entitaet: "aktivitaet",
      slug: "bbb",
      titel: { de: "Shared" },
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
      buildInput([
        laterBeta,
        laterSameTitleB,
        earlier,
        laterAlpha,
        laterSameTitleA,
      ]),
    );

    expect(result.items.map((item) => item.title)).toEqual([
      "Zulu",
      "Alpha",
      "Beta",
      "Shared",
      "Shared",
    ]);
    expect(
      result.items
        .filter((item) => item.title === "Shared")
        .map((item) => item.detailUrl),
    ).toEqual([
      "https://chreisplus.test/de/aktivitaet/aaa/",
      "https://chreisplus.test/de/aktivitaet/bbb/",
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

  it("digest Quelle prefers weblokalisierung over an ics source_url", () => {
    const aktivitaet = entity({
      id: "ak_ics",
      entitaet: "aktivitaet",
      slug: "ics-event",
      titel: { de: "ICS Event" },
      first_seen: "2026-09-03T12:00:00+02:00",
      weblokalisierung: "https://8004.example/events/ping",
      source_url: "https://8004.example/api/events.ics",
    });

    const result = selectAdditions(buildInput([aktivitaet]));

    expect(result.items[0]?.sourceUrl).toBe("https://8004.example/events/ping");
    expect(result.items[0]?.sourceLabel).toBe("8004.example");
  });

  it("rejects ics-only source URLs with a typed entity error", () => {
    const invalid = entity({
      id: "ak_ics_only",
      entitaet: "aktivitaet",
      slug: "ics-only",
      titel: { de: "Secret Title" },
      first_seen: "2026-09-04T12:00:00+02:00",
      source_url: "https://8004.example/api/events.ics",
    });
    expectDigestEntityError(
      () => selectAdditions(buildInput([invalid])),
      "ak_ics_only",
    );
  });

  it("uses Ohne Ortsangabe when no place context resolves", () => {
    const noPlace = entity({
      id: "ak_noloc",
      entitaet: "aktivitaet",
      slug: "noloc",
      titel: { de: "No Place" },
      first_seen: "2026-09-04T12:00:00+02:00",
      source_url: "https://example.org/noloc",
    });

    const result = selectAdditions(buildInput([noPlace]));

    expect(result.items[0]?.context).toBe("Ohne Ortsangabe");
  });

  it("omits a finished one-off even when first_seen is in the batch window", () => {
    const finished = entity({
      id: "ak_done",
      entitaet: "aktivitaet",
      slug: "done",
      titel: { de: "Done" },
      start: "2026-09-10T09:00:00+02:00",
      ende: "2026-09-10T10:00:00+02:00",
      first_seen: "2026-09-15T12:00:00+02:00",
    });
    const result = selectAdditions(buildInput([finished]));
    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);
  });

  it.each([
    [undefined, "ak_missing_source"],
    ["javascript:alert(1)", "ak_invalid_source"],
  ])(
    "rejects missing or invalid source URLs with a typed entity error",
    (sourceUrl, entityId) => {
      const invalid = entity({
        id: entityId,
        entitaet: "aktivitaet",
        slug: "bad-source",
        titel: { de: "Secret Title" },
        first_seen: "2026-09-04T12:00:00+02:00",
        ...(sourceUrl === undefined ? {} : { source_url: sourceUrl }),
      });
      if (sourceUrl === undefined) {
        delete invalid.source_url;
      }

      expectDigestEntityError(
        () => selectAdditions(buildInput([invalid])),
        entityId,
      );
    },
  );

  it("dates a weekly series by its next occurrence, not its first start", () => {
    const weekly = entity({
      id: "ak_weekly",
      entitaet: "aktivitaet",
      slug: "weekly",
      titel: { de: "Weekly" },
      start: "2026-09-01T18:00:00+02:00",
      ende: "2026-09-01T20:00:00+02:00",
      wiederholung: "FREQ=WEEKLY",
      first_seen: "2026-09-15T12:00:00+02:00",
    });

    const result = selectAdditions(buildInput([weekly]));

    // through is 2026-09-30 02:00 Zurich; the next Tuesday is 6 October.
    expect(result.items[0]?.start).toBe("2026-10-06T18:00");
  });

  it("keeps a one-off's own start in Zurich wall time", () => {
    const later = entity({
      id: "ak_later",
      entitaet: "aktivitaet",
      slug: "later",
      titel: { de: "Later" },
      start: "2026-10-03T00:00:00+02:00",
      first_seen: "2026-09-15T12:00:00+02:00",
    });

    const result = selectAdditions(buildInput([later]));

    expect(result.items[0]?.start).toBe("2026-10-03T00:00");
    expect(result.items[0]?.typeKey).toBe("aktivitaet");
  });

  it("finds a series' next occurrence even when it is more than a year away", () => {
    const yearly = entity({
      id: "ak_far",
      entitaet: "aktivitaet",
      slug: "far",
      titel: { de: "Far" },
      start: "2026-09-01T18:00:00+02:00",
      ende: "2026-09-01T20:00:00+02:00",
      wiederholung: "FREQ=YEARLY;INTERVAL=2",
      first_seen: "2026-09-15T12:00:00+02:00",
    });

    const result = selectAdditions(buildInput([yearly]));

    expect(result.items[0]?.start).toBe("2028-09-01T18:00");
  });
});

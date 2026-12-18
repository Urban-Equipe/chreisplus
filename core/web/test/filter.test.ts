import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { indexById } from "../src/lib/detail/related";
import { applyFilter, entityQuartier } from "../src/lib/filter/apply";
import {
  enumerateFilterStates,
  staticFilterPathsWithHits,
} from "../src/lib/filter/enumerate";
import {
  agendaPageTitle,
  filterHeading,
  filterMetaDescription,
  filterPageTitle,
} from "../src/lib/filter/heading";
import {
  ensureKategorie,
  forPortalType,
  toggleKategorie,
  withKreis,
  withPage,
  withQuartier,
  withTyp,
  withZeit,
} from "../src/lib/filter/hrefs";
import { parseFilterPath, serializeFilterPath } from "../src/lib/filter/parse";
import { filterPagePath } from "../src/lib/filter/paths";
import {
  browseNeedsRequestClock,
  type FilterState,
  filterIsIndexable,
} from "../src/lib/filter/state";
import { buildListJsonLd } from "../src/lib/liste/jsonld";
import { listLocs } from "../src/lib/liste/sitemap";
import type { JoinedEntity } from "../src/lib/types";

const keys = new Set(["food", "make", "meet"]);
const slugs = new Set(["testquartier", "2"]);
const kreise = new Set([1, 4]);

function roundTrip(state: FilterState): void {
  const segs = serializeFilterPath(state);
  expect(parseFilterPath(segs, keys, slugs, kreise)).toEqual(state);
}

const TAIL =
  "Alle Angebote zum Mitmachen in deinem Quartier, gesammelt auf Chreis+.";

describe("parseFilterPath / serializeFilterPath", () => {
  it("round-trips type, paging, sorted keys, mixed quartier, and full combo", () => {
    roundTrip({
      typ: "treffpunkt",
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    });
    roundTrip({
      typ: "treffpunkt",
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 2,
    });
    roundTrip({
      typ: null,
      kategorien: ["food", "meet"],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    });
    roundTrip({
      typ: null,
      kategorien: [],
      quartier: "testquartier",
      kreis: null,
      zeit: null,
      page: 1,
    });
    roundTrip({
      typ: "aktivitaet",
      kategorien: ["food", "meet"],
      quartier: "testquartier",
      kreis: null,
      zeit: null,
      page: 2,
    });
  });

  it("round-trips zeit facets and zeit-only paths", () => {
    roundTrip({
      typ: null,
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: "heute",
      page: 1,
    });
    roundTrip({
      typ: "aktivitaet",
      kategorien: ["food"],
      quartier: "testquartier",
      kreis: null,
      zeit: "woche",
      page: 2,
    });
  });

  it("rejects unknown zeit tokens and zeit after seite", () => {
    expect(parseFilterPath(["zeit", "morgen"], keys, slugs, kreise)).toBeNull();
    expect(
      parseFilterPath(
        ["aktivitaet", "2", "zeit", "heute"],
        keys,
        slugs,
        kreise,
      ),
    ).toBeNull();
  });

  it("parses zeit before seite", () => {
    expect(
      parseFilterPath(
        ["aktivitaet", "zeit", "wochenende", "2"],
        keys,
        slugs,
        kreise,
      ),
    ).toEqual({
      typ: "aktivitaet",
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: "wochenende",
      page: 2,
    });
  });

  it("rejects empty root by default and accepts it with allowRoot", () => {
    expect(parseFilterPath([], keys, slugs, kreise)).toBeNull();
    expect(
      parseFilterPath([], keys, slugs, kreise, { allowRoot: true }),
    ).toEqual({
      typ: null,
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    });
  });

  it("rejects non-canonical and unknown paths", () => {
    expect(
      parseFilterPath(["kategorie", "meet+food"], keys, slugs, kreise),
    ).toBeNull();
    expect(
      parseFilterPath(["kategorie", "nonesuch"], keys, slugs, kreise),
    ).toBeNull();
    expect(
      parseFilterPath(["treffpunkt", "1"], keys, slugs, kreise),
    ).toBeNull();
    expect(
      parseFilterPath(["treffpunkt", "02"], keys, slugs, kreise),
    ).toBeNull();
    expect(parseFilterPath([], keys, slugs, kreise)).toBeNull();
    expect(parseFilterPath(["quartier"], keys, slugs, kreise)).toBeNull();
    expect(
      parseFilterPath(["kategorie", "food", "treffpunkt"], keys, slugs, kreise),
    ).toBeNull();
  });

  it("treats trailing 2 after quartier keyword as slug, then optional page", () => {
    expect(parseFilterPath(["quartier", "2"], keys, slugs, kreise)).toEqual({
      typ: null,
      kategorien: [],
      quartier: "2",
      kreis: null,
      zeit: null,
      page: 1,
    });
    expect(
      parseFilterPath(["quartier", "2", "2"], keys, slugs, kreise),
    ).toEqual({
      typ: null,
      kategorien: [],
      quartier: "2",
      kreis: null,
      zeit: null,
      page: 2,
    });
    expect(
      serializeFilterPath({
        typ: "treffpunkt",
        kategorien: [],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      }),
    ).toEqual(["treffpunkt"]);
  });

  it("round-trips kreis and rejects padded, unknown, and combined place tokens", () => {
    roundTrip({
      typ: null,
      kategorien: [],
      quartier: null,
      kreis: 4,
      zeit: null,
      page: 1,
    });
    roundTrip({
      typ: "aktivitaet",
      kategorien: [],
      quartier: null,
      kreis: 4,
      zeit: "woche",
      page: 2,
    });
    expect(parseFilterPath(["kreis", "04"], keys, slugs, kreise)).toBeNull();
    expect(parseFilterPath(["kreis", "999"], keys, slugs, kreise)).toBeNull();
    expect(
      parseFilterPath(
        ["kreis", "4", "quartier", "testquartier"],
        keys,
        slugs,
        kreise,
      ),
    ).toBeNull();
    expect(
      serializeFilterPath({
        typ: null,
        kategorien: [],
        quartier: "testquartier",
        kreis: null,
        zeit: null,
        page: 1,
      }),
    ).toEqual(["quartier", "testquartier"]);
  });
});

describe("browseNeedsRequestClock", () => {
  const base: FilterState = {
    typ: "treffpunkt",
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
  };

  it("is true for mixed, Aktivität, and any zeit chip", () => {
    expect(browseNeedsRequestClock({ ...base, typ: null })).toBe(true);
    expect(browseNeedsRequestClock({ ...base, typ: "aktivitaet" })).toBe(true);
    expect(browseNeedsRequestClock({ ...base, zeit: "heute" })).toBe(true);
  });

  it("is false for Treffpunkt and Ressource without zeit", () => {
    expect(browseNeedsRequestClock(base)).toBe(false);
    expect(browseNeedsRequestClock({ ...base, typ: "ressource" })).toBe(false);
  });
});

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

  it("drops an activity whose start has no offset", () => {
    const now = new Date("2026-11-01T10:00:00+01:00");
    const floating = entity({
      id: "ak_float",
      entitaet: "aktivitaet",
      start: "2026-10-25T02:00:00",
    });
    const current = entity({
      id: "ak_now",
      entitaet: "aktivitaet",
      start: "2026-11-02T18:00:00+01:00",
    });
    const allday = entity({
      id: "ak_day",
      entitaet: "aktivitaet",
      start: "2026-11-02",
    });
    const pastDay = entity({
      id: "ak_past_day",
      entitaet: "aktivitaet",
      start: "2026-10-31",
    });
    const spaced = entity({
      id: "ak_space",
      entitaet: "aktivitaet",
      start: "2026-11-02 18:00:00",
    });
    const hits = applyFilter(
      [floating, current, allday, pastDay, spaced],
      {
        typ: "aktivitaet",
        kategorien: [],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      },
      indexById([floating, current, allday, pastDay, spaced]),
      { mount: "liste", now },
    );
    expect(hits.map((e) => e.id)).toEqual(["ak_now", "ak_day"]);
  });

  it("ORs category keys and ANDs typ and quartier", () => {
    const food = applyFilter(
      all,
      {
        typ: null,
        kategorien: ["food"],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      },
      byId,
    );
    expect(food.map((e) => e.id).sort()).toEqual(["ak_child", "tp_q"]);

    const meetOrFood = applyFilter(
      all,
      {
        typ: null,
        kategorien: ["food", "meet"],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      },
      byId,
    );
    expect(meetOrFood.map((e) => e.id).sort()).toEqual([
      "ak_child",
      "ak_own",
      "tp_park",
      "tp_q",
    ]);

    const q = applyFilter(
      all,
      {
        typ: null,
        kategorien: [],
        quartier: "testquartier",
        kreis: null,
        zeit: null,
        page: 1,
      },
      byId,
    );
    expect(q.map((e) => e.id).sort()).toEqual([
      "ak_child",
      "ak_own",
      "rs_kueche",
      "tp_q",
    ]);

    const typed = applyFilter(
      all,
      {
        typ: "treffpunkt",
        kategorien: [],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      },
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
      {
        typ: null,
        kategorien: ["food"],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      },
      byId,
    );
    expect(foodOnly.map((e) => e.id)).not.toContain("rs_kueche");
    const noQ = applyFilter(
      all,
      {
        typ: "treffpunkt",
        kategorien: [],
        quartier: "testquartier",
        kreis: null,
        zeit: null,
        page: 1,
      },
      byId,
    );
    expect(noQ.map((e) => e.id)).toEqual(["tp_q"]);
  });

  it("with zeit drops treffpunkt and keeps overlapping aktivitaet", () => {
    const buildInstant = new Date("2026-09-01T10:00:00+02:00");
    const today = entity({
      id: "ak_today",
      entitaet: "aktivitaet",
      start: "2026-09-01T18:00:00+02:00",
    });
    const tomorrow = entity({
      id: "ak_tomorrow",
      entitaet: "aktivitaet",
      start: "2026-09-02T18:00:00+02:00",
    });
    const entities = [park, today, tomorrow];
    const hits = applyFilter(
      entities,
      {
        typ: null,
        kategorien: [],
        quartier: null,
        kreis: null,
        zeit: "heute",
        page: 1,
      },
      indexById(entities),
      { mount: "liste", now: buildInstant },
    );
    expect(hits.map((e) => e.id)).toEqual(["ak_today"]);
  });

  it("typed Treffpunkte on Liste/Karte keep places when zeit is set", () => {
    const now = new Date("2026-09-01T10:00:00+02:00");
    const today = entity({
      id: "ak_today",
      entitaet: "aktivitaet",
      start: "2026-09-01T18:00:00+02:00",
    });
    const entities = [park, parkWithQ, today];
    const byId = indexById(entities);
    const state: FilterState = {
      typ: "treffpunkt",
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: "heute",
      page: 1,
    };
    expect(
      applyFilter(entities, state, byId, { mount: "liste", now }).map(
        (e) => e.id,
      ),
    ).toEqual(["tp_park", "tp_q"]);
    expect(
      applyFilter(entities, state, byId, { mount: "karte", now }).map(
        (e) => e.id,
      ),
    ).toEqual(["tp_park", "tp_q"]);
    expect(applyFilter(entities, state, byId).map((e) => e.id)).toEqual([
      "tp_park",
      "tp_q",
    ]);
    expect(
      applyFilter(entities, state, byId, { mount: "agenda", now }).map(
        (e) => e.id,
      ),
    ).toEqual([]);
    expect(
      applyFilter(entities, { ...state, kategorien: ["meet"] }, byId, {
        mount: "liste",
        now,
      }).map((e) => e.id),
    ).toEqual(["tp_park"]);
  });

  it("agenda mount without zeit still time-filters", () => {
    const buildInstant = new Date("2026-09-01T10:00:00+02:00");
    const thisWeek = entity({
      id: "ak_this_week",
      entitaet: "aktivitaet",
      start: "2026-09-07T18:00:00+02:00",
    });
    const later = entity({
      id: "ak_later",
      entitaet: "aktivitaet",
      start: "2026-09-08T18:00:00+02:00",
    });
    const entities = [park, thisWeek, later];
    const hits = applyFilter(
      entities,
      {
        typ: null,
        kategorien: [],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      },
      indexById(entities),
      { mount: "agenda", now: buildInstant },
    );
    expect(hits.map((e) => e.id)).toEqual(["ak_this_week"]);
  });

  it("cutPast drops a finished morning activity from heute at 15:00", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const morning = entity({
      id: "ak_morning",
      entitaet: "aktivitaet",
      start: "2026-09-01T09:00:00+02:00",
      ende: "2026-09-01T10:00:00+02:00",
    });
    const entities = [park, morning];
    const state: FilterState = {
      typ: null,
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: "heute",
      page: 1,
    };
    const byId = indexById(entities);
    expect(
      applyFilter(entities, state, byId, {
        mount: "liste",
        now,
        cutPast: true,
      }).map((e) => e.id),
    ).toEqual([]);
    expect(
      applyFilter(entities, state, byId, {
        mount: "liste",
        now,
        cutPast: false,
      }).map((e) => e.id),
    ).toEqual(["ak_morning"]);
  });

  it("without zeit, cutPast drops finished timed Aktivitäten and keeps the rest", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const morning = entity({
      id: "ak_morning",
      entitaet: "aktivitaet",
      start: "2026-09-01T09:00:00+02:00",
      ende: "2026-09-01T10:00:00+02:00",
    });
    const running = entity({
      id: "ak_running",
      entitaet: "aktivitaet",
      start: "2026-09-01T14:00:00+02:00",
      ende: "2026-09-01T17:00:00+02:00",
    });
    const future = entity({
      id: "ak_future",
      entitaet: "aktivitaet",
      start: "2028-06-01T18:00:00+02:00",
    });
    const weekly = entity({
      id: "ak_weekly",
      entitaet: "aktivitaet",
      start: "2026-08-26T18:00:00+02:00",
      wiederholung: "FREQ=WEEKLY;BYDAY=WE",
    });
    const untilLastMonth = entity({
      id: "ak_until",
      entitaet: "aktivitaet",
      start: "2026-07-07T18:00:00+02:00",
      wiederholung: "FREQ=WEEKLY;BYDAY=TU;UNTIL=20260801T000000Z",
    });
    const untimed = entity({
      id: "ak_untimed",
      entitaet: "aktivitaet",
    });
    const naive = entity({
      id: "ak_naive",
      entitaet: "aktivitaet",
      start: "2026-09-01T09:00:00",
    });
    const tooFar = entity({
      id: "ak_2100",
      entitaet: "aktivitaet",
      start: "2100-01-01T00:00:00+01:00",
    });
    const entities = [
      park,
      morning,
      running,
      future,
      weekly,
      untilLastMonth,
      untimed,
      naive,
      tooFar,
    ];
    const byIdLocal = indexById(entities);
    const state: FilterState = {
      typ: null,
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    };
    expect(
      applyFilter(entities, state, byIdLocal, {
        mount: "liste",
        now,
        cutPast: true,
      }).map((e) => e.id),
    ).toEqual([
      "tp_park",
      "ak_running",
      "ak_future",
      "ak_weekly",
      "ak_untimed",
    ]);
    expect(
      applyFilter(entities, state, byIdLocal, {
        mount: "liste",
        now,
        cutPast: false,
      }).map((e) => e.id),
    ).toEqual([
      "tp_park",
      "ak_morning",
      "ak_running",
      "ak_future",
      "ak_weekly",
      "ak_until",
      "ak_untimed",
      "ak_naive",
      "ak_2100",
    ]);
  });

  it("matches Kreis via quartier slugs, not entity.kreis", () => {
    const defs = [
      { name: "Hard", slug: "hard", kreis: 4 },
      { name: "Langstrasse", slug: "langstrasse", kreis: 4 },
      { name: "Escher Wyss", slug: "escher-wyss", kreis: 5 },
    ];
    const hard = entity({
      id: "tp_hard",
      entitaet: "treffpunkt",
      quartier: "Hard",
    });
    const escher = entity({
      id: "tp_escher",
      entitaet: "treffpunkt",
      quartier: "Escher Wyss",
    });
    const child = entity({
      id: "ak_hard",
      entitaet: "aktivitaet",
      treffpunkt_id: "tp_hard",
    });
    const none = entity({
      id: "tp_none",
      entitaet: "treffpunkt",
    });
    const entities = [hard, escher, child, none];
    const byIdLocal = indexById(entities);
    const state: FilterState = {
      typ: null,
      kategorien: [],
      quartier: null,
      kreis: 4,
      zeit: null,
      page: 1,
    };
    expect(
      applyFilter(entities, state, byIdLocal, {
        mount: "liste",
        now: new Date("2026-09-01T10:00:00+02:00"),
        quartiere: defs,
      }).map((e) => e.id),
    ).toEqual(["tp_hard", "ak_hard"]);
    expect(() => applyFilter(entities, state, byIdLocal)).toThrow(/quartiere/);
    expect(() => applyFilter([], state, byIdLocal)).toThrow(/quartiere/);
  });
});

const labels = new Map([
  ["food", "Essen"],
  ["meet", "Treffen"],
  ["make", "Machen"],
]);
const names = new Map([["testquartier", "Testquartier"]]);

describe("filter headings", () => {
  it("builds h1 without page numbers and titles with Seite n", () => {
    const typeFood: FilterState = {
      typ: "treffpunkt",
      kategorien: ["food"],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    };
    expect(filterHeading(typeFood, labels, names)).toBe("Treffpunkte – Essen");
    expect(filterPageTitle({ ...typeFood, page: 2 }, labels, names)).toBe(
      "Treffpunkte – Essen – Seite 2",
    );
    expect(
      filterHeading(
        {
          typ: null,
          kategorien: [],
          quartier: "testquartier",
          kreis: null,
          zeit: null,
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe("In Testquartier");
    expect(
      filterHeading(
        {
          typ: "treffpunkt",
          kategorien: ["food", "meet"],
          quartier: "testquartier",
          kreis: null,
          zeit: null,
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe("Treffpunkte – Essen und Treffen in Testquartier");
    expect(
      filterHeading(
        {
          typ: "treffpunkt",
          kategorien: [],
          quartier: null,
          kreis: null,
          zeit: null,
          page: 2,
        },
        labels,
        names,
      ),
    ).toBe("Treffpunkte");
  });

  it("builds meta descriptions", () => {
    expect(
      filterMetaDescription(
        {
          typ: "treffpunkt",
          kategorien: ["food"],
          quartier: null,
          kreis: null,
          zeit: null,
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe(
      `Treffpunkte und spannende Orte rund um Essen in ganz Zürich. ${TAIL}`,
    );
    expect(
      filterMetaDescription(
        {
          typ: "treffpunkt",
          kategorien: ["food"],
          quartier: "testquartier",
          kreis: null,
          zeit: null,
          page: 2,
        },
        labels,
        names,
      ),
    ).toBe(
      `Treffpunkte und spannende Orte rund um Essen in Testquartier – Seite 2. ${TAIL}`,
    );
    expect(
      filterMetaDescription(
        {
          typ: null,
          kategorien: [],
          quartier: "testquartier",
          kreis: null,
          zeit: null,
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe(`Aktivitäten, Treffpunkte und Ressourcen in Testquartier. ${TAIL}`);
  });

  it("adds zeit labels and a consistent agenda title suffix", () => {
    const state: FilterState = {
      typ: "aktivitaet",
      kategorien: ["meet"],
      quartier: null,
      kreis: null,
      zeit: "wochenende",
      page: 1,
    };
    expect(filterHeading(state, labels, names)).toBe(
      "Aktivitäten – Treffen – Dieses Wochenende",
    );
    expect(agendaPageTitle(state, labels, names)).toBe(
      "Aktivitäten – Treffen – Dieses Wochenende – Agenda",
    );
    expect(
      filterHeading(
        {
          typ: null,
          kategorien: [],
          quartier: null,
          kreis: null,
          zeit: "heute",
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe("Heute");
    expect(
      filterHeading(
        {
          typ: null,
          kategorien: [],
          quartier: "testquartier",
          kreis: null,
          zeit: "heute",
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe("In Testquartier – Heute");
    expect(
      filterMetaDescription(
        {
          typ: null,
          kategorien: [],
          quartier: "testquartier",
          kreis: null,
          zeit: "heute",
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe(
      `Aktivitäten, Treffpunkte und Ressourcen in Testquartier, heute. ${TAIL}`,
    );
    expect(
      filterMetaDescription(
        {
          typ: "aktivitaet",
          kategorien: ["meet"],
          quartier: null,
          kreis: null,
          zeit: "wochenende",
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe(
      `Aktuelle Aktivitäten und Veranstaltungen rund um Treffen in ganz Zürich, dieses Wochenende. ${TAIL}`,
    );
    expect(
      filterMetaDescription(
        {
          typ: null,
          kategorien: [],
          quartier: null,
          kreis: null,
          zeit: "heute",
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe(
      `Aktivitäten, Treffpunkte und Ressourcen in ganz Zürich, heute. ${TAIL}`,
    );
    expect(
      filterMetaDescription(
        {
          typ: null,
          kategorien: [],
          quartier: "testquartier",
          kreis: null,
          zeit: "woche",
          page: 2,
        },
        labels,
        names,
      ),
    ).toBe(
      `Aktivitäten, Treffpunkte und Ressourcen in Testquartier, diese Woche – Seite 2. ${TAIL}`,
    );
  });

  it("uses im for Kreis and in for Quartier", () => {
    const kreis4: FilterState = {
      typ: "treffpunkt",
      kategorien: [],
      quartier: null,
      kreis: 4,
      zeit: null,
      page: 1,
    };
    expect(filterHeading(kreis4, labels, names)).toBe("Treffpunkte im Kreis 4");
    expect(filterHeading({ ...kreis4, typ: null }, labels, names)).toBe(
      "Im Kreis 4",
    );
    expect(
      filterHeading({ ...kreis4, kategorien: ["food"] }, labels, names),
    ).toBe("Treffpunkte – Essen im Kreis 4");
    expect(filterHeading({ ...kreis4, zeit: "woche" }, labels, names)).toBe(
      "Treffpunkte im Kreis 4",
    );
    expect(filterMetaDescription(kreis4, labels, names)).toBe(
      `Treffpunkte und spannende Orte im Kreis 4. ${TAIL}`,
    );
    expect(filterMetaDescription({ ...kreis4, typ: null }, labels, names)).toBe(
      `Aktivitäten, Treffpunkte und Ressourcen im Kreis 4. ${TAIL}`,
    );
    expect(
      filterHeading(
        {
          typ: "treffpunkt",
          kategorien: [],
          quartier: "testquartier",
          kreis: null,
          zeit: null,
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe("Treffpunkte in Testquartier");
    expect(
      filterHeading(
        {
          typ: "treffpunkt",
          kategorien: [],
          quartier: "testquartier",
          kreis: null,
          zeit: "woche",
          page: 1,
        },
        labels,
        names,
      ),
    ).toBe("Treffpunkte in Testquartier");
  });

  it("omits zeit labels for Treffpunkte", () => {
    const state: FilterState = {
      typ: "treffpunkt",
      kategorien: ["meet"],
      quartier: null,
      kreis: null,
      zeit: "woche",
      page: 1,
    };
    expect(filterHeading(state, labels, names)).toBe("Treffpunkte – Treffen");
    expect(filterMetaDescription(state, labels, names)).toBe(
      `Treffpunkte und spannende Orte rund um Treffen in ganz Zürich. ${TAIL}`,
    );
    expect(filterHeading({ ...state, typ: "aktivitaet" }, labels, names)).toBe(
      "Aktivitäten – Treffen – Diese Woche",
    );
  });
});

describe("filter href helpers and paths", () => {
  const base: FilterState = {
    typ: "treffpunkt",
    kategorien: ["meet"],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 2,
  };

  it("resets page on facet changes and toggles keys sorted", () => {
    expect(toggleKategorie(base, "food")).toEqual({
      typ: "treffpunkt",
      kategorien: ["food", "meet"],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    });
    expect(toggleKategorie(base, "meet")).toEqual({
      typ: "treffpunkt",
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    });
    expect(withTyp(base, null)).toEqual({
      typ: null,
      kategorien: ["meet"],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    });
    expect(withQuartier(base, "testquartier").quartier).toBe("testquartier");
    expect(
      withQuartier({ ...base, quartier: "testquartier" }, "testquartier")
        .quartier,
    ).toBe("testquartier");
    expect(withZeit(base, "heute")).toEqual({
      ...base,
      zeit: "heute",
      page: 1,
    });
    expect(withZeit({ ...base, zeit: "woche" }, null)).toEqual({
      ...base,
      zeit: null,
      page: 1,
    });
    expect(withPage(base, 3).page).toBe(3);
    expect(filterPagePath(base, "/")).toBe(
      "/de/liste/treffpunkt/kategorie/meet/2/",
    );
    expect(
      filterPagePath(
        {
          typ: "treffpunkt",
          kategorien: [],
          quartier: null,
          kreis: null,
          zeit: null,
          page: 1,
        },
        "/",
      ),
    ).toBe("/de/liste/treffpunkt/");
    expect(
      filterPagePath(
        {
          typ: null,
          kategorien: [],
          quartier: null,
          kreis: null,
          zeit: null,
          page: 1,
        },
        "/",
      ),
    ).toBe("/de/liste/");
  });

  it("withKreis and withQuartier are exclusive", () => {
    const fromQuartier = withKreis({ ...base, quartier: "testquartier" }, 4);
    expect(fromQuartier).toEqual({
      ...base,
      quartier: null,
      kreis: 4,
      page: 1,
    });
    expect(withQuartier({ ...fromQuartier, page: 3 }, "testquartier")).toEqual({
      ...base,
      quartier: "testquartier",
      kreis: null,
      page: 1,
    });
    expect(withKreis(fromQuartier, null)).toEqual({
      ...base,
      quartier: null,
      kreis: null,
      page: 1,
    });
  });

  it("forPortalType clears categories and keep facets; ensureKategorie never turns a key off", () => {
    const withPlace = {
      ...base,
      quartier: "testquartier",
      kreis: null,
      zeit: "heute" as const,
    };
    expect(forPortalType(withPlace, "aktivitaet")).toEqual({
      typ: "aktivitaet",
      kategorien: [],
      quartier: "testquartier",
      kreis: null,
      zeit: "heute",
      page: 1,
    });
    expect(
      forPortalType({ ...withPlace, kreis: 4, quartier: null }, "aktivitaet"),
    ).toEqual({
      typ: "aktivitaet",
      kategorien: [],
      quartier: null,
      kreis: 4,
      zeit: "heute",
      page: 1,
    });
    expect(ensureKategorie(withPlace, "meet")).toEqual({
      ...withPlace,
      page: 1,
    });
    expect(ensureKategorie(withPlace, "food")).toEqual({
      typ: "treffpunkt",
      kategorien: ["food", "meet"],
      quartier: "testquartier",
      kreis: null,
      zeit: "heute",
      page: 1,
    });
    expect(
      ensureKategorie({ ...withPlace, typ: "aktivitaet", page: 1 }, "meet"),
    ).toEqual({
      typ: "aktivitaet",
      kategorien: ["meet"],
      quartier: "testquartier",
      kreis: null,
      zeit: "heute",
      page: 1,
    });
  });
});

describe("enumerateFilterStates", () => {
  it("omits mixed with no facets and includes empty typed pages", () => {
    const states = enumerateFilterStates(["food"], ["testquartier"]);
    expect(
      states.some(
        (s) =>
          s.typ === null &&
          s.kategorien.length === 0 &&
          s.quartier === null &&
          s.kreis === null &&
          s.zeit === null,
      ),
    ).toBe(false);
    expect(
      states.some(
        (s) =>
          s.typ === "treffpunkt" &&
          s.kategorien.length === 0 &&
          s.quartier === null,
      ),
    ).toBe(true);
    expect(states.every((s) => s.page === 1)).toBe(true);
  });

  it("multiplies every canonical combination by all zeit facets and round-trips them", () => {
    const states = enumerateFilterStates(["food"], ["testquartier"]);
    expect(states).toHaveLength(63);
    for (const zeit of [null, "heute", "wochenende", "woche"] as const) {
      const matching = states.filter((state) => state.zeit === zeit);
      expect(matching).toHaveLength(zeit === null ? 15 : 16);
      for (const state of matching) {
        roundTrip(state);
      }
    }
    expect(
      states.some(
        (state) =>
          state.typ === null &&
          state.kategorien.length === 0 &&
          state.quartier === null &&
          state.zeit === "heute",
      ),
    ).toBe(true);
  });

  it("enumerates Kreis as an alternative place, not a cartesian with quartier", () => {
    const states = enumerateFilterStates(["food"], ["testquartier"], [4]);
    expect(states).toHaveLength(95);
    expect(states.every((s) => s.kreis === null || s.quartier === null)).toBe(
      true,
    );
    expect(
      states.some(
        (s) => s.kreis === 4 && s.quartier === null && s.typ === "treffpunkt",
      ),
    ).toBe(true);
  });
});

describe("staticFilterPathsWithHits", () => {
  it("skips zero-hit states but keeps hit states and pagination", () => {
    const park = entity({
      id: "tp_park",
      entitaet: "treffpunkt",
      kategorien: ["meet"],
    });
    const paths = staticFilterPathsWithHits(
      [park],
      ["food", "meet"],
      [{ name: "Testquartier", slug: "testquartier", kreis: null }],
      "liste",
    );
    const pfads = paths.map((p) => p.params.pfad);
    expect(pfads).toContain("treffpunkt/kategorie/meet");
    expect(pfads).not.toContain("treffpunkt/kategorie/food");
    expect(pfads).not.toContain("treffpunkt/quartier/testquartier");
    expect(pfads.some((pfad) => pfad.includes("zeit/"))).toBe(false);
    expect(pfads).not.toContain("kategorie/meet");
    expect(pfads).not.toContain("aktivitaet");
    expect(pfads.some((pfad) => pfad.startsWith("kategorie/"))).toBe(false);
  });

  it("prerenders Treffpunkt/Ressource type-only page 1 with zero hits; Aktivität is not prerendered", () => {
    const activity = entity({
      id: "ak_only",
      entitaet: "aktivitaet",
      start: "2026-09-01T18:00:00+02:00",
      kategorien: ["meet"],
    });
    const previousBuild = process.env.CHREISPLUS_BUILD_TIME;
    const previousNow = process.env.CHREISPLUS_NOW;
    process.env.CHREISPLUS_BUILD_TIME = "2026-09-01T10:00:00+02:00";
    process.env.CHREISPLUS_NOW = "2026-09-01T10:00:00+02:00";
    try {
      const pfads = staticFilterPathsWithHits(
        [activity],
        ["meet"],
        [],
        "liste",
      ).map((p) => p.params.pfad);
      expect(pfads).toContain("treffpunkt");
      expect(pfads).toContain("ressource");
      expect(pfads).not.toContain("aktivitaet");
      expect(pfads.every((pfad) => !pfad.startsWith("aktivitaet"))).toBe(true);
      expect(pfads).not.toContain("treffpunkt/kategorie/meet");
      expect(pfads.some((pfad) => pfad.includes("zeit/"))).toBe(false);
    } finally {
      if (previousBuild === undefined) {
        delete process.env.CHREISPLUS_BUILD_TIME;
      } else {
        process.env.CHREISPLUS_BUILD_TIME = previousBuild;
      }
      if (previousNow === undefined) {
        delete process.env.CHREISPLUS_NOW;
      } else {
        process.env.CHREISPLUS_NOW = previousNow;
      }
    }
  });
});

describe("filter list JSON-LD", () => {
  it("uses each entity's own type for @id on a mixed page", () => {
    const woche = entity({
      id: "ak_woche",
      entitaet: "aktivitaet",
      slug: "woche",
      titel: { de: "Wöchentlich" },
    });
    const state: FilterState = {
      typ: null,
      kategorien: ["meet"],
      quartier: null,
      kreis: null,
      zeit: null,
      page: 1,
    };
    const ld = buildListJsonLd({
      state,
      heading: "Treffen",
      totalItems: 1,
      items: [woche],
      base: "/",
      site: null,
    });
    expect(ld["@id"]).toBe("/de/liste/kategorie/meet/");
    expect(ld.name).toBe("Treffen");
    const main = ld.mainEntity as {
      itemListElement: { item: { "@id": string } }[];
    };
    expect(main.itemListElement[0].item["@id"]).toBe("/de/aktivitaet/woche/");
  });
});

describe("listLocs simple facets", () => {
  it("sitemap includes simple facets with hits only", () => {
    const park = entity({
      id: "tp_park",
      entitaet: "treffpunkt",
      slug: "park",
      quartier: "Testquartier",
      kategorien: ["meet"],
    });
    const woche = entity({
      id: "ak_woche",
      entitaet: "aktivitaet",
      slug: "woche",
      quartier: "Testquartier",
      kategorien: ["food", "meet"],
    });
    const kats = [
      { key: "food", labelDe: "Essen", satzDe: "zum Essen" },
      { key: "meet", labelDe: "Treffen", satzDe: "zum Treffen" },
    ];
    const quarts = [{ name: "Testquartier", slug: "testquartier", kreis: 1 }];
    const locs = listLocs([park, woche], "/", null, kats, quarts);
    expect(locs).toContain("/de/liste/kategorie/meet/");
    expect(locs).toContain("/de/liste/kategorie/food/");
    // Aktivitäten have no list view: the Agenda sitemap lists them.
    expect(locs).not.toContain("/de/liste/aktivitaet/quartier/testquartier/");
    expect(locs).toContain("/de/liste/treffpunkt/quartier/testquartier/");
    expect(locs).toContain("/de/liste/kreis/1/");
    expect(locs).not.toContain("/de/liste/kategorie/meet/kreis/1/");
    expect(locs).not.toContain("/de/liste/kategorie/food+meet/");
    expect(locs).not.toContain(
      "/de/liste/kategorie/food/quartier/testquartier/",
    );
  });

  it("includes only non-empty simple zeit facets on page one", () => {
    const now = new Date("2026-09-01T10:00:00+02:00");
    const today = entity({
      id: "ak_today",
      entitaet: "aktivitaet",
      start: "2026-09-01T18:00:00+02:00",
    });
    const park = entity({
      id: "tp_park",
      entitaet: "treffpunkt",
    });
    const locs = listLocs([today, park], "/", null, [], [], now);

    expect(locs).toContain("/de/liste/zeit/heute/");
    expect(locs).not.toContain("/de/liste/aktivitaet/zeit/heute/");
    expect(locs).not.toContain("/de/liste/treffpunkt/zeit/heute/");
    expect(locs).not.toContain("/de/liste/zeit/wochenende/");
    expect(locs.some((loc) => loc.endsWith("/2/"))).toBe(false);
  });
});

const webRoot = fileURLToPath(new URL("..", import.meta.url));

function bareFilter(over: Partial<FilterState> = {}): FilterState {
  return {
    typ: null,
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
    ...over,
  };
}

describe("filterIsIndexable", () => {
  it("keeps sitemap shapes and drops filter combinations", () => {
    expect(filterIsIndexable(bareFilter(), "liste")).toBe(true);
    expect(filterIsIndexable(bareFilter({ page: 2 }), "liste")).toBe(false);
    expect(
      filterIsIndexable(bareFilter({ typ: "treffpunkt", page: 3 }), "liste"),
    ).toBe(true);
    expect(
      filterIsIndexable(bareFilter({ typ: "treffpunkt", page: 3 }), "karte"),
    ).toBe(false);
    expect(
      filterIsIndexable(bareFilter({ kategorien: ["food"] }), "liste"),
    ).toBe(true);
    expect(
      filterIsIndexable(bareFilter({ kategorien: ["food"], page: 2 }), "liste"),
    ).toBe(false);
    expect(
      filterIsIndexable(bareFilter({ kategorien: ["food", "meet"] }), "liste"),
    ).toBe(false);
    expect(
      filterIsIndexable(
        bareFilter({ kategorien: ["food"], quartier: "city" }),
        "karte",
      ),
    ).toBe(false);
    expect(filterIsIndexable(bareFilter({ kreis: 4 }), "liste")).toBe(true);
    expect(filterIsIndexable(bareFilter({ zeit: "heute" }), "liste")).toBe(
      true,
    );
    expect(
      filterIsIndexable(
        bareFilter({ typ: "treffpunkt", zeit: "heute" }),
        "liste",
      ),
    ).toBe(false);
    expect(
      filterIsIndexable(
        bareFilter({ typ: "aktivitaet", zeit: "heute" }),
        "karte",
      ),
    ).toBe(true);
    expect(filterIsIndexable(bareFilter({ typ: "aktivitaet" }), "agenda")).toBe(
      true,
    );
    expect(filterIsIndexable(bareFilter({ kreis: 4 }), "agenda")).toBe(false);
  });
});

describe("zero-hit noindex", () => {
  it("DetailHead and filter pages emit noindex when filtered is empty", () => {
    const head = readFileSync(
      join(webRoot, "src/components/DetailHead.astro"),
      "utf8",
    );
    expect(head).toContain('content="noindex"');
    expect(head).toContain("noindex?: boolean");
    for (const [component, mount] of [
      ["ListeSeite", "liste"],
      ["KarteSeite", "karte"],
    ] as const) {
      const src = readFileSync(
        join(webRoot, `src/components/${component}.astro`),
        "utf8",
      );
      expect(src).toContain(
        `filtered.length === 0 || !filterIsIndexable(state, "${mount}")`,
      );
      expect(src).toContain("noindex={noindex}");
    }
    const agenda = readFileSync(
      join(webRoot, "src/components/AgendaSeite.astro"),
      "utf8",
    );
    expect(agenda).toContain(
      'rows.length === 0 || !filterIsIndexable(state, "agenda")',
    );
    expect(agenda).toContain("noindex={noindex}");
  });

  it("sends no-store from browseNeedsRequestClock on Liste and Karte", () => {
    for (const component of ["ListeSeite", "KarteSeite"]) {
      const src = readFileSync(
        join(webRoot, `src/components/${component}.astro`),
        "utf8",
      );
      expect(src).toContain("browseNeedsRequestClock");
      expect(src).toContain('Cache-Control", "private, no-store"');
    }
  });
});

describe("staticFilterPathsWithHits pagination", () => {
  it("emits page 2+ only for liste mount", () => {
    const entities = Array.from({ length: 21 }, (_, i) =>
      entity({
        id: `tp_${i}`,
        entitaet: "treffpunkt",
        slug: `park-${i}`,
        kategorien: ["meet"],
      }),
    );
    const liste = staticFilterPathsWithHits(entities, ["meet"], [], "liste");
    const karte = staticFilterPathsWithHits(entities, ["meet"], [], "karte");
    const listePfads = liste.map((p) => p.params.pfad);
    const kartePfads = karte.map((p) => p.params.pfad);
    expect(listePfads).toContain("treffpunkt/2");
    expect(kartePfads).not.toContain("treffpunkt/2");
    expect(kartePfads.every((pfad) => !/(^|\/)2$/.test(pfad))).toBe(true);
  });
});

describe("karteMetaDescription", () => {
  it("says the page is a map and drops the page number", async () => {
    const { karteMetaDescription } = await import("../src/lib/karte/heading");
    expect(
      karteMetaDescription(
        {
          typ: "aktivitaet",
          kategorien: [],
          quartier: null,
          kreis: 4,
          zeit: null,
          page: 3,
        },
        new Map(),
        new Map(),
      ),
    ).toBe(
      `Aktuelle Aktivitäten und Veranstaltungen im Kreis 4, auf der Karte. ${TAIL}`,
    );
  });
});

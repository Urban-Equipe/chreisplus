import { describe, expect, it } from "vitest";
import type { FilterState } from "../src/lib/filter/state";
import {
  countFilterIndex,
  countSheetMatches,
  customDateAction,
  quartierGroupKreis,
  shouldCheckCustomDate,
  withKarteVoll,
} from "../src/scripts/filter-blatt-client";

const quartiere = [
  { slug: "enge", kreis: 2 },
  { slug: "rathaus", kreis: 1 },
  { slug: "wiedikon", kreis: 3 },
];

const nowIso = "2026-11-04T12:00:00.000Z";

function state(over: Partial<FilterState> = {}): FilterState {
  return {
    typ: "treffpunkt",
    kategorien: [],
    quartier: null,
    kreis: null,
    zeit: null,
    page: 1,
    ...over,
  };
}

describe("countFilterIndex", () => {
  const entries = [
    { t: "treffpunkt", k: ["spielen"], q: "enge" },
    { t: "treffpunkt", k: ["essen"], q: "rathaus" },
    {
      t: "aktivitaet",
      k: ["spielen", "lernen"],
      q: "enge",
      e: "2026-11-05T12:00:00.000Z",
    },
    {
      t: "aktivitaet",
      k: ["spielen"],
      q: "wiedikon",
      e: "2026-11-01T12:00:00.000Z",
    },
    { t: "aktivitaet", k: ["treffen"], q: "enge" },
    {
      t: "ressource",
      k: ["spielen"],
      q: "enge",
      e: "2020-01-01T00:00:00.000Z",
    },
    { t: "aktivitaet", k: ["spielen"], q: "enge", e: "not-a-date" },
  ];

  it("filters by type, ORs categories, and matches quartier or kreis", () => {
    expect(
      countFilterIndex(
        entries,
        state({ typ: "treffpunkt" }),
        nowIso,
        quartiere,
      ),
    ).toBe(2);
    expect(
      countFilterIndex(
        entries,
        state({ typ: "treffpunkt", kategorien: ["spielen", "essen"] }),
        nowIso,
        quartiere,
      ),
    ).toBe(2);
    expect(
      countFilterIndex(
        entries,
        state({ typ: "treffpunkt", kategorien: ["spielen"], quartier: "enge" }),
        nowIso,
        quartiere,
      ),
    ).toBe(1);
    expect(
      countFilterIndex(
        entries,
        state({ typ: null, kreis: 2 }),
        nowIso,
        quartiere,
      ),
    ).toBe(5);
  });

  it("drops an Aktivität whose end is a finite instant strictly before now", () => {
    expect(
      countFilterIndex(
        entries,
        state({ typ: "aktivitaet" }),
        nowIso,
        quartiere,
      ),
    ).toBe(3);
    expect(
      countFilterIndex(entries, state({ typ: "ressource" }), nowIso, quartiere),
    ).toBe(1);
  });

  it("keeps karte=voll and no other query", () => {
    expect(withKarteVoll("/de/karte/treffpunkt/", "")).toBe(
      "/de/karte/treffpunkt/",
    );
    expect(withKarteVoll("/de/karte/treffpunkt/", "?karte=voll")).toBe(
      "/de/karte/treffpunkt/?karte=voll",
    );
    expect(withKarteVoll("/de/karte/treffpunkt/", "?foo=1")).toBe(
      "/de/karte/treffpunkt/",
    );
  });

  it("uses countFilterIndex when count-index.ts is not in this tree", async () => {
    await expect(
      countSheetMatches(
        entries,
        state({ typ: "treffpunkt", quartier: "enge" }),
        nowIso,
        quartiere,
      ),
    ).resolves.toBe(1);
  });

  it("shows the Quartiere of the Kreis that was just chosen", () => {
    const kreisBySlug = new Map([
      ["enge", 2],
      ["rathaus", 1],
    ]);
    expect(quartierGroupKreis("kreis-1", kreisBySlug)).toBe(1);
    expect(quartierGroupKreis("quartier-enge", kreisBySlug)).toBe(2);
    expect(quartierGroupKreis("stadt", kreisBySlug)).toBeNull();
    expect(quartierGroupKreis("quartier-unbekannt", kreisBySlug)).toBeNull();
  });

  it("selects Anderes Datum when the date field has a day", () => {
    // why: the date input is its own label, so filling it has to check that radio.
    expect(shouldCheckCustomDate({ type: "date", value: "2026-11-12" })).toBe(
      true,
    );
    expect(shouldCheckCustomDate({ type: "date", value: "" })).toBe(false);
    expect(shouldCheckCustomDate({ type: "radio", value: "heute" })).toBe(
      false,
    );
  });

  it("selects the custom day on submit and drops it when a preset is chosen", () => {
    // why: a native submit was still sending the previously checked von radio.
    expect(
      customDateAction({ type: "date", name: "datum", value: "2026-11-12" }),
    ).toBe("check-custom");
    expect(customDateAction({ type: "date", name: "datum", value: "" })).toBe(
      "none",
    );
    expect(
      customDateAction({ type: "radio", name: "von", value: "heute" }),
    ).toBe("clear-date");
    expect(customDateAction({ type: "radio", name: "von", value: "" })).toBe(
      "none",
    );
  });
});

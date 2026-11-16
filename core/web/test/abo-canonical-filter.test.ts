import { describe, expect, it } from "vitest";
import {
  aboScopeSentence,
  normalizeAboState,
  parseAboFilter,
  serializeAboFilter,
} from "../src/lib/abo/canonical-filter";
import {
  filterKalenderHref,
  filterKalenderPath,
  filterPathFromKalenderParam,
  webcalHref,
} from "../src/lib/abo/filter-kalender";
import type { FilterState } from "../src/lib/filter/state";

const all: FilterState = {
  typ: null,
  kategorien: [],
  quartier: null,
  kreis: null,
  zeit: null,
  page: 1,
};

describe("Abo canonical filter v1", () => {
  it("stores whole catalog as slash", () => {
    expect(serializeAboFilter(all, "liste")).toEqual({
      filterVersion: 1,
      filterPath: "/",
    });
    expect(
      parseAboFilter(
        1,
        "/",
        new Set(["food"]),
        new Set(["wipkingen"]),
        new Set(),
      ),
    ).toEqual(all);
  });

  it("drops page/time and normalizes typeless Agenda", () => {
    expect(
      normalizeAboState({ ...all, zeit: "woche", page: 3 }, "agenda"),
    ).toEqual({
      ...all,
      typ: "aktivitaet",
    });
  });

  it("serializes a canonical leading/trailing-slash suffix", () => {
    expect(
      serializeAboFilter(
        {
          ...all,
          typ: "aktivitaet",
          kategorien: ["make", "play"],
        },
        "liste",
      ).filterPath,
    ).toBe("/aktivitaet/kategorie/make+play/");
  });

  it("offers a filter calendar for every Aktivitäten scope", () => {
    expect(
      filterKalenderHref({ ...all, typ: "aktivitaet" }, "liste", "/"),
    ).toBe("/de/kalender/filter/aktivitaet/");
    expect(
      filterKalenderHref(
        { ...all, typ: "aktivitaet", kategorien: ["meet", "food"] },
        "liste",
        "/",
      ),
    ).toBe("/de/kalender/filter/aktivitaet/kategorie/food+meet/");
    expect(
      filterKalenderHref(
        { ...all, typ: "aktivitaet", quartier: "wipkingen", zeit: "heute" },
        "karte",
        "/stadt/",
      ),
    ).toBe("/stadt/de/kalender/filter/aktivitaet/quartier/wipkingen/");
    expect(filterKalenderHref(all, "agenda", "/")).toBe(
      "/de/kalender/filter/aktivitaet/",
    );
    expect(filterKalenderHref(all, "liste", "/")).toBeNull();
    expect(
      filterKalenderHref({ ...all, typ: "treffpunkt" }, "karte", "/"),
    ).toBeNull();
  });

  it("maps calendar route params back to canonical filter paths", () => {
    expect(filterPathFromKalenderParam("aktivitaet/kreis/4")).toBe(
      "/aktivitaet/kreis/4/",
    );
    expect(filterPathFromKalenderParam("aktivitaet/kreis/4/")).toBe(
      "/aktivitaet/kreis/4/",
    );
    expect(filterPathFromKalenderParam(undefined)).toBe("/");
    expect(filterPathFromKalenderParam("aktivitaet//kreis")).toBeNull();
    expect(filterKalenderPath("/aktivitaet/kreis/4/")).toBe(
      "de/kalender/filter/aktivitaet/kreis/4/",
    );
  });

  it("uses webcal only with a known site origin", () => {
    expect(
      webcalHref("/de/kalender/filter/aktivitaet/", "https://chreisplus.ch"),
    ).toBe("webcal://chreisplus.ch/de/kalender/filter/aktivitaet/");
    expect(webcalHref("/de/kalender/filter/aktivitaet/", null)).toBe(
      "/de/kalender/filter/aktivitaet/",
    );
  });

  it("phrases the scope as the filter sentence without its date", () => {
    const maps = {
      satzByKey: new Map([["food", "zum Essen"]]),
      quartierNameBySlug: new Map([["wipkingen", "Wipkingen"]]),
      kreisByQuartierSlug: new Map([["wipkingen", 10]]),
    };
    expect(
      aboScopeSentence(
        { ...all, typ: "aktivitaet", kategorien: ["food"], zeit: "heute" },
        maps,
      ),
    ).toBe("Aktivitäten in ganz Zürich zum Essen");
    expect(
      aboScopeSentence({ ...all, typ: "aktivitaet", kreis: 4 }, maps),
    ).toBe("Aktivitäten im Kreis 4 zu allen Themen");
    expect(
      aboScopeSentence(
        { ...all, typ: "treffpunkt", quartier: "wipkingen" },
        maps,
      ),
    ).toBe("Treffpunkte in Wipkingen zu allen Themen");
    expect(aboScopeSentence({ ...all, typ: "ressource", kreis: 4 }, maps)).toBe(
      "Ressourcen im Kreis 4",
    );
  });

  it("round-trips kreis paths", () => {
    const keyed = new Set(["food"]);
    const slugs = new Set(["wipkingen"]);
    const knrs = new Set([4]);
    const state: FilterState = {
      ...all,
      typ: "aktivitaet",
      kreis: 4,
    };
    expect(serializeAboFilter(state, "liste").filterPath).toBe(
      "/aktivitaet/kreis/4/",
    );
    expect(
      parseAboFilter(1, "/aktivitaet/kreis/4/", keyed, slugs, knrs),
    ).toEqual({ ...state, page: 1, zeit: null });
  });
});

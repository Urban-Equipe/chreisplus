import { describe, expect, it } from "vitest";
import {
  exactCalendarHref,
  normalizeAboState,
  parseAboFilter,
  serializeAboFilter,
} from "../src/lib/abo/canonical-filter";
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

  it("offers only exact existing calendars", () => {
    expect(exactCalendarHref({ ...all, typ: "aktivitaet" }, "/")).toBe(
      "/export/aktivitaeten.ics",
    );
    expect(
      exactCalendarHref(
        { ...all, typ: "aktivitaet", kategorien: ["food"] },
        "/",
      ),
    ).toBe("/export/kategorie/food.ics");
    expect(
      exactCalendarHref(
        { ...all, typ: "aktivitaet", quartier: "wipkingen" },
        "/",
      ),
    ).toBeNull();
    expect(exactCalendarHref(all, "/")).toBeNull();
  });

  it("round-trips kreis paths and skips ICS when kreis is set", () => {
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
    expect(exactCalendarHref(state, "/")).toBeNull();
  });
});

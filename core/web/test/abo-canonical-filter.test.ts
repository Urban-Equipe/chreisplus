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
      parseAboFilter(1, "/", new Set(["food"]), new Set(["wipkingen"])),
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
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  agendaVonChoice,
  filterRedirectLocation,
} from "../src/lib/filter/redirect";
import { webRoot } from "./helpers/build-harness";

const allowedKeys = new Set([
  "essen",
  "lernen",
  "machen",
  "spielen",
  "treffen",
]);
const quartierSlugs = new Set(["enge", "rathaus"]);
const allowedKreis = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);

const wednesday = new Date("2026-11-04T12:00:00Z");
const saturday = new Date("2026-11-07T12:00:00Z");
const sunday = new Date("2026-11-08T12:00:00Z");

function location(
  query: string,
  over: { now?: Date; base?: string } = {},
): string {
  return filterRedirectLocation(new URLSearchParams(query), {
    base: over.base ?? "/",
    now: over.now ?? wednesday,
    allowedKeys,
    quartierSlugs,
    allowedKreis,
  });
}

describe("filterRedirectLocation", () => {
  it("defaults to the Karte hub path for a valid type and the whole city", () => {
    expect(location("mount=karte&typ=treffpunkt&ort=stadt")).toBe(
      "/de/karte/treffpunkt/",
    );
  });

  it("maps ort kreis-N and quartier-SLUG onto the path", () => {
    expect(location("typ=treffpunkt&ort=kreis-2")).toBe(
      "/de/karte/treffpunkt/kreis/2/",
    );
    expect(location("typ=treffpunkt&ort=quartier-enge")).toBe(
      "/de/karte/treffpunkt/quartier/enge/",
    );
  });

  it("keeps known categories, sorts them, and drops unknown keys", () => {
    expect(
      location(
        "typ=treffpunkt&ort=stadt&kategorie=spielen&kategorie=nope&kategorie=essen",
      ),
    ).toBe("/de/karte/treffpunkt/kategorie/essen+spielen/");
  });

  it("drops invalid mount, typ, and ort instead of failing", () => {
    expect(location("mount=liste&typ=nope&ort=kreis-99")).toBe("/de/karte/");
    expect(location("typ=treffpunkt&ort=quartier-nicht-da")).toBe(
      "/de/karte/treffpunkt/",
    );
    expect(location("")).toBe("/de/karte/");
  });

  it("omits von for heute and uses tomorrow for morgen", () => {
    expect(
      location("mount=agenda&typ=aktivitaet&von=heute", { now: wednesday }),
    ).toBe("/de/agenda/aktivitaet/");
    expect(
      location("mount=agenda&typ=aktivitaet&von=morgen", { now: wednesday }),
    ).toBe("/de/agenda/aktivitaet/von/2026-11-05/");
  });

  it("maps wochenende to the next Saturday, or today on Saturday and Sunday", () => {
    expect(
      location("mount=agenda&typ=aktivitaet&von=wochenende", {
        now: wednesday,
      }),
    ).toBe("/de/agenda/aktivitaet/von/2026-11-07/");
    expect(
      location("mount=agenda&typ=aktivitaet&von=wochenende", {
        now: saturday,
      }),
    ).toBe("/de/agenda/aktivitaet/");
    expect(
      location("mount=agenda&typ=aktivitaet&von=wochenende", { now: sunday }),
    ).toBe("/de/agenda/aktivitaet/");
  });

  it("uses datum only when no heute/morgen/wochenende radio is selected", () => {
    // The date input is named datum so it does not clash with the von radios.
    // A selected radio wins. datum is the custom day only for an empty custom
    // choice (von=) or when von is absent. Dates before today are ignored.
    expect(
      location("mount=agenda&typ=aktivitaet&datum=2026-11-12", {
        now: wednesday,
      }),
    ).toBe("/de/agenda/aktivitaet/von/2026-11-12/");
    expect(
      location("mount=agenda&typ=aktivitaet&von=&datum=2026-11-12", {
        now: wednesday,
      }),
    ).toBe("/de/agenda/aktivitaet/von/2026-11-12/");
    expect(
      location("mount=agenda&typ=aktivitaet&von=morgen&datum=2026-11-12", {
        now: wednesday,
      }),
    ).toBe("/de/agenda/aktivitaet/von/2026-11-05/");
    expect(
      location("mount=agenda&typ=aktivitaet&datum=2026-11-01", {
        now: wednesday,
      }),
    ).toBe("/de/agenda/aktivitaet/");
    expect(
      location("mount=agenda&typ=aktivitaet&datum=2026-11-04", {
        now: wednesday,
      }),
    ).toBe("/de/agenda/aktivitaet/");
    expect(
      location("mount=agenda&typ=aktivitaet&datum=2026-02-31", {
        now: wednesday,
      }),
    ).toBe("/de/agenda/aktivitaet/");
    expect(
      location("mount=agenda&typ=aktivitaet&von=gestern&datum=2026-11-12", {
        now: wednesday,
      }),
    ).toBe("/de/agenda/aktivitaet/von/2026-11-12/");
  });

  it("ignores agenda dates on Karte and keeps a query zeit facet there", () => {
    expect(
      location("typ=aktivitaet&von=morgen&datum=2026-11-12&zeit=woche", {
        now: wednesday,
      }),
    ).toBe("/de/karte/aktivitaet/zeit/woche/");
    expect(location("typ=treffpunkt&ort=quartier-enge&zeit=woche")).toBe(
      "/de/karte/treffpunkt/quartier/enge/zeit/woche/",
    );
    expect(location("typ=treffpunkt&ort=quartier-enge&zeit=gestern")).toBe(
      "/de/karte/treffpunkt/quartier/enge/",
    );
    expect(
      location("mount=agenda&typ=aktivitaet&von=morgen&zeit=woche", {
        now: wednesday,
      }),
    ).toBe("/de/agenda/aktivitaet/von/2026-11-05/");
  });

  it("classifies agenda von for the sheet radios", () => {
    expect(agendaVonChoice(null, "2026-11-04").choice).toBe("heute");
    expect(agendaVonChoice("2026-11-05", "2026-11-04").choice).toBe("morgen");
    expect(agendaVonChoice("2026-11-07", "2026-11-04").choice).toBe(
      "wochenende",
    );
    expect(agendaVonChoice("2026-11-12", "2026-11-04")).toEqual({
      choice: "datum",
      datum: "2026-11-12",
    });
    // Friday: tomorrow is Saturday, so the sentence says morgen.
    expect(agendaVonChoice("2026-11-07", "2026-11-06").choice).toBe("morgen");
  });

  it("prefixes the base", () => {
    expect(location("typ=ressource&ort=stadt", { base: "/sub/" })).toBe(
      "/sub/de/karte/ressource/",
    );
  });
});

describe("de/filter route", () => {
  it("is an on-demand GET that redirects 303 through the pure mapping", () => {
    const src = readFileSync(join(webRoot, "src/pages/de/filter.ts"), "utf8");
    expect(src).toContain("export const prerender = false");
    expect(src).toContain("filterRedirectLocation");
    expect(src).toContain("Response.redirect");
    expect(src).toMatch(/Response\.redirect\([^)]*303\)/);
    expect(src).toContain("export const GET");
  });
});

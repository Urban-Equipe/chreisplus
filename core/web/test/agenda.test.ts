import { describe, expect, it } from "vitest";
import { agendaFilterPath, agendaHubPath } from "../src/lib/agenda/paths";
import { agendaLocs } from "../src/lib/agenda/sitemap";
import { buildSeoFiles } from "../src/lib/detail/seo-files";
import type { FilterState } from "../src/lib/filter/state";
import {
  toggleAgendaHref,
  toggleKarteHref,
  toggleListeHref,
} from "../src/lib/karte/paths";

describe("agenda paths", () => {
  it("builds the hub and a time-filtered page-one path", () => {
    const today: FilterState = {
      typ: null,
      kategorien: [],
      quartier: null,
      kreis: null,
      zeit: "heute",
      page: 4,
    };

    expect(agendaHubPath("/")).toBe("/de/agenda/");
    expect(agendaHubPath("/app")).toBe("/app/de/agenda/");
    expect(agendaFilterPath(today, "/")).toBe("/de/agenda/");
  });

  it("preserves all filters across the three view toggles and resets the page", () => {
    const state: FilterState = {
      typ: "aktivitaet",
      kategorien: ["bildung", "familie"],
      quartier: "altstetten",
      kreis: null,
      zeit: "woche",
      page: 3,
    };
    const suffix =
      "aktivitaet/kategorie/bildung+familie/quartier/altstetten/zeit/woche/";

    // Aktivitäten have no list view: the Liste toggle leads to the Agenda.
    expect(toggleListeHref(state, "/")).toBe(`/de/agenda/${suffix}`);
    expect(toggleKarteHref(state, "/")).toBe(`/de/karte/${suffix}`);
    expect(toggleAgendaHref(state, "/")).toBe(
      `/de/agenda/aktivitaet/kategorie/bildung+familie/quartier/altstetten/`,
    );
  });
});

function activity(id: string, start: string) {
  return {
    id,
    external_id: id,
    source: "test",
    last_seen: null,
    first_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "aktivitaet" as const,
    slug: id,
    titel: { de: id },
    start,
  };
}

describe("agendaLocs", () => {
  it("emits non-empty default and simple zeit URLs without pagination", () => {
    const now = new Date("2026-09-01T10:00:00+02:00");
    const locs = agendaLocs(
      [
        activity("today", "2026-09-01T18:00:00+02:00"),
        activity("next-monday", "2026-09-07T18:00:00+02:00"),
      ],
      "/",
      null,
      now,
    );

    expect(locs).toContain("/de/agenda/");
    expect(locs).toContain("/de/agenda/aktivitaet/");
    expect(locs.some((loc) => loc.includes("/zeit/"))).toBe(false);
    expect(locs).not.toContain("/de/agenda/zeit/wochenende/");
    expect(locs.some((loc) => loc.endsWith("/2/"))).toBe(false);
  });

  it("still includes heute when the occurrence is already past", () => {
    const now = new Date("2026-09-01T19:00:00+02:00");
    const locs = agendaLocs(
      [activity("ak_kurs", "2026-09-01T18:00:00+02:00")],
      "/",
      null,
      now,
    );
    expect(locs).toContain("/de/agenda/");
    expect(locs.some((loc) => loc.includes("/zeit/"))).toBe(false);
  });

  it("omits the agenda hub when the seven-day window has no hits", () => {
    const now = new Date("2026-09-01T10:00:00+02:00");
    expect(
      agendaLocs(
        [activity("later", "2026-09-08T18:00:00+02:00")],
        "/",
        null,
        now,
      ),
    ).toEqual([]);
  });

  it("is wired into SEO with one frozen build instant for every mount", () => {
    const previousBuild = process.env.CHREISPLUS_BUILD_TIME;
    const previousNow = process.env.CHREISPLUS_NOW;
    process.env.CHREISPLUS_BUILD_TIME = "2026-09-01T10:00:00+02:00";
    process.env.CHREISPLUS_NOW = "2026-09-01T10:00:00+02:00";
    try {
      const sitemap = buildSeoFiles({
        entities: [activity("today", "2026-09-01T18:00:00+02:00")],
        base: "/",
        site: null,
        kategorien: [],
        quartiere: [],
      }).get("sitemap.xml")!;

      expect(sitemap).toContain("<loc>/de/liste/zeit/heute/</loc>");
      expect(sitemap).toContain("<loc>/de/karte/zeit/heute/</loc>");
      expect(sitemap).toContain("<loc>/de/agenda/</loc>");
      expect(sitemap).not.toMatch(/\/de\/agenda\/.*\/2\/<\/loc>/);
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

import { describe, expect, it } from "vitest";
import { agendaFilterPath } from "../src/lib/agenda/paths";
import { decideAgendaPage, peelAgendaVon } from "../src/lib/agenda/resolve";
import {
  agendaKalenderMonth,
  agendaVonHref,
  agendaWeekDays,
  agendaWeekWindow,
  agendaZeitLocation,
  clampAgendaVon,
  fillWeekGroups,
  nextAgendaWeekStart,
  nextSaturdayDayKey,
  previousAgendaWeekStart,
} from "../src/lib/agenda/week";
import type { FilterState } from "../src/lib/filter/state";

const tue = new Date("2026-09-01T15:00:00+02:00");

const blank: FilterState = {
  typ: null,
  kategorien: [],
  quartier: null,
  kreis: null,
  zeit: null,
  page: 1,
};

describe("agendaWeekDays", () => {
  it("returns seven Zurich days from today including after noon", () => {
    const week = agendaWeekDays(tue);
    expect(week.map((d) => d.dayKey)).toEqual([
      "2026-09-01",
      "2026-09-02",
      "2026-09-03",
      "2026-09-04",
      "2026-09-05",
      "2026-09-06",
      "2026-09-07",
    ]);
    expect(week[0]).toMatchObject({
      id: "tag-2026-09-01",
      href: "#tag-2026-09-01",
      labelLong: "Dienstag, 1.9.",
      labelWeekday: "Dienstag",
      labelShort: "DI",
      labelDate: "1.9.",
    });
    expect(week[4].labelShort).toBe("SA");
    expect(week[6].labelLong).toBe("Montag, 7.9.");
  });

  it("starts seven days from a future von and refuses past starts", () => {
    expect(agendaWeekDays(tue, "2026-09-08").map((d) => d.dayKey)).toEqual([
      "2026-09-08",
      "2026-09-09",
      "2026-09-10",
      "2026-09-11",
      "2026-09-12",
      "2026-09-13",
      "2026-09-14",
    ]);
    expect(agendaWeekDays(tue, "2026-08-31")[0]?.dayKey).toBe("2026-09-01");
    expect(agendaWeekDays(tue, "2026-09-01")[0]?.dayKey).toBe("2026-09-01");
  });
});

describe("agenda week shift", () => {
  it("does not step before today and serializes later weeks as von", () => {
    expect(previousAgendaWeekStart("2026-09-01", tue)).toBeNull();
    expect(previousAgendaWeekStart("2026-09-08", tue)).toBe("2026-09-01");
    expect(previousAgendaWeekStart("2026-09-05", tue)).toBe("2026-09-01");
    expect(nextAgendaWeekStart("2026-09-01")).toBe("2026-09-08");
    expect(clampAgendaVon("2026-08-20", tue)).toBeNull();
    expect(clampAgendaVon("2026-09-01", tue)).toBeNull();
    expect(clampAgendaVon("2026-09-08", tue)).toBe("2026-09-08");
    const w = agendaWeekWindow("2026-09-08");
    expect(w.start.toISOString()).toBe(
      new Date("2026-09-08T00:00:00+02:00").toISOString(),
    );
    expect(w.end.toISOString()).toBe(
      new Date("2026-09-15T00:00:00+02:00").toISOString(),
    );
  });
});

describe("agendaKalenderMonth", () => {
  it("pads Monday-first and disables days before today", () => {
    const view = agendaKalenderMonth(2026, 9, "2026-09-01", "2026-09-08");
    expect(view.heading).toMatch(/September 2026/i);
    expect(view.prev).toBeNull();
    expect(view.next).toEqual({ year: 2026, month: 10 });
    expect(view.cells[0]?.dayKey).toBeNull();
    expect(view.cells[1]).toMatchObject({
      dayKey: "2026-09-01",
      today: true,
      selected: false,
      disabled: false,
    });
    expect(view.cells[1]?.labelLong).toMatch(/Dienstag/);
    expect(view.cells[1]?.labelLong).toMatch(/September 2026/);
    expect(view.cells[8]).toMatchObject({
      dayKey: "2026-09-08",
      selected: true,
      disabled: false,
    });
  });

  it("blocks the previous month when it is entirely past", () => {
    const oct = agendaKalenderMonth(2026, 10, "2026-10-14", "2026-10-21");
    expect(oct.prev).toBeNull();
    expect(oct.cells.find((c) => c.dayKey === "2026-10-13")?.disabled).toBe(
      true,
    );
    expect(oct.cells.find((c) => c.dayKey === "2026-10-14")?.today).toBe(true);
    expect(
      agendaKalenderMonth(2026, 11, "2026-10-14", "2026-11-01").prev,
    ).toEqual({ year: 2026, month: 10 });
  });
});

describe("agendaVonHref", () => {
  it("omits von for today and keeps it for later days", () => {
    expect(agendaVonHref("/de/agenda/", "2026-09-01", "2026-09-01")).toBe(
      "/de/agenda/",
    );
    expect(agendaVonHref("/de/agenda/", "2026-09-01", "2026-09-08")).toBe(
      "/de/agenda/von/2026-09-08/",
    );
  });
});

describe("nextSaturdayDayKey", () => {
  it("lands on Saturday inside the seven-day window", () => {
    expect(nextSaturdayDayKey(tue)).toBe("2026-09-05");
    expect(nextSaturdayDayKey(new Date("2026-09-05T10:00:00+02:00"))).toBe(
      "2026-09-05",
    );
    expect(nextSaturdayDayKey(new Date("2026-09-06T10:00:00+02:00"))).toBe(
      "2026-09-12",
    );
  });
});

describe("fillWeekGroups", () => {
  it("keeps seven slots and fills missing days with empty arrays", () => {
    const filled = fillWeekGroups(agendaWeekDays(tue), [
      ["2026-09-01", [{ id: "a" }]],
      ["2026-09-03", [{ id: "b" }]],
    ]);
    expect(filled.map(([key, rows]) => [key, rows.length])).toEqual([
      ["2026-09-01", 1],
      ["2026-09-02", 0],
      ["2026-09-03", 1],
      ["2026-09-04", 0],
      ["2026-09-05", 0],
      ["2026-09-06", 0],
      ["2026-09-07", 0],
    ]);
  });
});

describe("agendaZeitLocation", () => {
  it("returns null when zeit is already unset", () => {
    expect(agendaZeitLocation(blank, tue, "/")).toBeNull();
  });

  it("strips zeit and appends the matching hash", () => {
    expect(agendaZeitLocation({ ...blank, zeit: "heute" }, tue, "/")).toBe(
      "/de/agenda/#tag-2026-09-01",
    );
    expect(agendaZeitLocation({ ...blank, zeit: "wochenende" }, tue, "/")).toBe(
      "/de/agenda/#tag-2026-09-05",
    );
    expect(agendaZeitLocation({ ...blank, zeit: "woche" }, tue, "/")).toBe(
      "/de/agenda/",
    );
    expect(
      agendaZeitLocation(
        { ...blank, typ: "aktivitaet", zeit: "heute" },
        tue,
        "/",
      ),
    ).toBe("/de/agenda/aktivitaet/#tag-2026-09-01");
  });
});

describe("agendaFilterPath zeit", () => {
  it("never serializes zeit and appends von after filters", () => {
    expect(agendaFilterPath({ ...blank, zeit: "heute", page: 4 }, "/")).toBe(
      "/de/agenda/",
    );
    expect(
      agendaFilterPath({ ...blank, typ: "aktivitaet" }, "/", "2026-09-08"),
    ).toBe("/de/agenda/aktivitaet/von/2026-09-08/");
  });
});

describe("peelAgendaVon / decideAgendaPage", () => {
  const keys = new Set(["food"]);
  const slugs = new Set(["testquartier"]);
  const kreise = new Set([1]);

  it("peels a valid von and rejects an impossible date", () => {
    expect(peelAgendaVon(["aktivitaet", "von", "2026-09-08"])).toEqual({
      rest: ["aktivitaet"],
      von: "2026-09-08",
    });
    expect(peelAgendaVon(["von", "2026-02-31"])).toBeNull();
  });

  it("redirects query von and past path von onto the canonical week", () => {
    expect(
      decideAgendaPage({
        segments: [],
        searchVon: "2026-09-08",
        allowedKeys: keys,
        quartierSlugs: slugs,
        allowedKreis: kreise,
        now: tue,
        base: "/",
      }),
    ).toEqual({
      kind: "redirect",
      location: "/de/agenda/von/2026-09-08/",
    });
    expect(
      decideAgendaPage({
        segments: ["von", "2026-08-20"],
        searchVon: null,
        allowedKeys: keys,
        quartierSlugs: slugs,
        allowedKreis: kreise,
        now: tue,
        base: "/",
      }),
    ).toEqual({ kind: "redirect", location: "/de/agenda/" });
    expect(
      decideAgendaPage({
        segments: ["von", "2026-09-08"],
        searchVon: null,
        allowedKeys: keys,
        quartierSlugs: slugs,
        allowedKreis: kreise,
        now: tue,
        base: "/",
      }),
    ).toMatchObject({ kind: "ok", von: "2026-09-08" });
  });
});

import { describe, expect, it } from "vitest";
import { agendaFilterPath } from "../src/lib/agenda/paths";
import {
  agendaWeekDays,
  agendaZeitLocation,
  fillWeekGroups,
  nextSaturdayDayKey,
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
      labelLong: "Dienstag",
      labelShort: "DI",
    });
    expect(week[4].labelShort).toBe("SA");
    expect(week[6].labelLong).toBe("Montag");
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
  it("never serializes zeit", () => {
    expect(agendaFilterPath({ ...blank, zeit: "heute", page: 4 }, "/")).toBe(
      "/de/agenda/",
    );
  });
});

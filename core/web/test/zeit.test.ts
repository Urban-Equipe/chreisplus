import { describe, expect, it } from "vitest";

import type { JoinedEntity } from "../src/lib/types";
import { resolveBuildInstant } from "../src/lib/zeit/build-instant";
import { occurrences } from "../src/lib/zeit/occurrences";
import { intervalsOverlap } from "../src/lib/zeit/overlap";
import { formatAgendaPageStand } from "../src/lib/zeit/stand";
import { windowFor, type TimeWindow } from "../src/lib/zeit/windows";

function iso(d: Date): string {
  return d.toISOString();
}

const windowTue: TimeWindow = {
  start: new Date("2026-09-01T00:00:00+02:00"),
  end: new Date("2026-09-08T00:00:00+02:00"),
};

function ak(partial: Partial<JoinedEntity> & Pick<JoinedEntity, "id">): JoinedEntity {
  return {
    entitaet: "aktivitaet",
    external_id: partial.id,
    slug: "x",
    source: "t",
    titel: { de: "X" },
    last_seen: null,
    ...partial,
  } as JoinedEntity;
}

describe("resolveBuildInstant", () => {
  it("parses CHREISPLUS_BUILD_TIME", () => {
    const d = resolveBuildInstant({ CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00" });
    expect(d.toISOString()).toBe("2026-09-01T08:30:00.000Z");
  });

  it("falls back to now() when unset", () => {
    const fixed = new Date("2026-09-01T12:00:00Z");
    expect(resolveBuildInstant({}, () => fixed).toISOString()).toBe(fixed.toISOString());
  });
});

describe("formatAgendaPageStand", () => {
  it("formats Zurich wall clock with Stand label", () => {
    const { visible, datetime } = formatAgendaPageStand(
      new Date("2026-09-01T08:30:00.000Z"),
    );
    expect(visible).toBe("Stand: 01.09.2026, 10:30");
    expect(datetime).toBe("2026-09-01T08:30:00.000Z");
  });
});

describe("windowFor", () => {
  const tue = new Date("2026-09-01T10:30:00+02:00"); // Tuesday

  it("returns null on list without zeit", () => {
    expect(windowFor({ zeit: null, mount: "liste", buildInstant: tue })).toBeNull();
  });

  it("agenda default is 7 days from local midnight", () => {
    const w = windowFor({ zeit: null, mount: "agenda", buildInstant: tue });
    expect(w).not.toBeNull();
    expect(iso(w!.start)).toBe(new Date("2026-09-01T00:00:00+02:00").toISOString());
    expect(iso(w!.end)).toBe(new Date("2026-09-08T00:00:00+02:00").toISOString());
  });

  it("heute is the build calendar day", () => {
    const w = windowFor({ zeit: "heute", mount: "liste", buildInstant: tue })!;
    expect(iso(w.start)).toBe(new Date("2026-09-01T00:00:00+02:00").toISOString());
    expect(iso(w.end)).toBe(new Date("2026-09-02T00:00:00+02:00").toISOString());
  });

  it("wochenende from Tuesday is upcoming Sat–Mon", () => {
    const w = windowFor({ zeit: "wochenende", mount: "agenda", buildInstant: tue })!;
    expect(iso(w.start)).toBe(new Date("2026-09-05T00:00:00+02:00").toISOString());
    expect(iso(w.end)).toBe(new Date("2026-09-07T00:00:00+02:00").toISOString());
  });

  it("wochenende on Saturday is the current weekend", () => {
    const sat = new Date("2026-09-05T15:00:00+02:00");
    const w = windowFor({ zeit: "wochenende", mount: "agenda", buildInstant: sat })!;
    expect(iso(w.start)).toBe(new Date("2026-09-05T00:00:00+02:00").toISOString());
    expect(iso(w.end)).toBe(new Date("2026-09-07T00:00:00+02:00").toISOString());
  });

  it("woche is ISO week Mon–Mon", () => {
    const w = windowFor({ zeit: "woche", mount: "agenda", buildInstant: tue })!;
    expect(iso(w.start)).toBe(new Date("2026-08-31T00:00:00+02:00").toISOString());
    expect(iso(w.end)).toBe(new Date("2026-09-07T00:00:00+02:00").toISOString());
  });
});

describe("intervalsOverlap", () => {
  const day: TimeWindow = {
    start: new Date("2026-09-01T00:00:00+02:00"),
    end: new Date("2026-09-02T00:00:00+02:00"),
  };

  it("counts a multi-day span into the window", () => {
    expect(
      intervalsOverlap(
        new Date("2026-08-31T18:00:00+02:00"),
        new Date("2026-09-01T10:00:00+02:00"),
        day,
      ),
    ).toBe(true);
  });

  it("uses an exclusive end boundary", () => {
    expect(
      intervalsOverlap(
        new Date("2026-08-31T18:00:00+02:00"),
        day.start,
        day,
      ),
    ).toBe(false);
  });

  it("treats a null end as a point instant", () => {
    expect(intervalsOverlap(day.start, null, day)).toBe(true);
    expect(intervalsOverlap(day.end, null, day)).toBe(false);
  });
});

describe("occurrences", () => {
  it("returns a one-off occurrence overlapping the window", () => {
    const list = occurrences(
      ak({
        id: "ak_1",
        start: "2026-08-31T23:00:00+02:00",
        ende: "2026-09-01T01:00:00+02:00",
      }),
      windowTue,
    );

    expect(list.map((occurrence) => [iso(occurrence.start), occurrence.ende && iso(occurrence.ende)])).toEqual([
      ["2026-08-31T21:00:00.000Z", "2026-08-31T23:00:00.000Z"],
    ]);
  });

  it("returns [] for German wiederholung without start", () => {
    expect(
      occurrences(ak({ id: "ak_2", wiederholung: "montags 10:15–11:15 · 3 Termine" }), windowTue),
    ).toEqual([]);
  });

  it("returns [] for a naive start", () => {
    expect(occurrences(ak({ id: "ak_3", start: "2026-09-02T18:00:00" }), windowTue)).toEqual([]);
  });

  it("returns [] for a non-activity", () => {
    expect(
      occurrences(ak({ id: "org_1", entitaet: "organisation", start: "2026-09-02T18:00:00Z" }), windowTue),
    ).toEqual([]);
  });

  it("expands a weekly RRULE and preserves duration", () => {
    const list = occurrences(
      ak({
        id: "ak_w",
        start: "2026-08-26T18:00:00+02:00",
        ende: "2026-08-26T19:00:00+02:00",
        wiederholung: "FREQ=WEEKLY;BYDAY=WE",
      }),
      windowTue,
    );

    expect(list.map((occurrence) => [iso(occurrence.start), occurrence.ende && iso(occurrence.ende)])).toEqual([
      ["2026-09-02T16:00:00.000Z", "2026-09-02T17:00:00.000Z"],
    ]);
  });

  it("returns one-off for display text or empty wiederholung when start overlaps", () => {
    expect(
      occurrences(
        ak({
          id: "ak_display",
          start: "2026-09-02T18:00:00+02:00",
          wiederholung: "montags 10:15–11:15 · 3 Termine",
        }),
        windowTue,
      ),
    ).toHaveLength(1);
    expect(
      occurrences(
        ak({
          id: "ak_empty",
          start: "2026-09-02T18:00:00+02:00",
          wiederholung: "",
        }),
        windowTue,
      ),
    ).toHaveLength(1);
  });

  it("fails soft for malformed RRULE", () => {
    expect(
      occurrences(
        ak({
          id: "ak_bad",
          start: "2026-09-02T18:00:00+02:00",
          wiederholung: "RRULE:FREQ=NOPE",
        }),
        windowTue,
      ),
    ).toEqual([]);
  });
});

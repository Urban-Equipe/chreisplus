import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { JoinedEntity } from "../src/lib/types";
import {
  resetBuildInstantCache,
  resolveBuildInstant,
} from "../src/lib/zeit/build-instant";
import { resolveNow } from "../src/lib/zeit/now";
import {
  impliedDailySeries,
  occurrences,
  seriesEnd,
} from "../src/lib/zeit/occurrences";
import { intervalsOverlap, isPastOccurrence } from "../src/lib/zeit/overlap";
import {
  agendaRows,
  dayHeadingInstant,
  partitionAgendaRows,
} from "../src/lib/zeit/rows";
import { formatAgendaPageStand } from "../src/lib/zeit/stand";
import {
  openRemainingWindow,
  relatedAktivitaetenWindow,
  remainingWindow,
  type TimeWindow,
  windowFor,
} from "../src/lib/zeit/windows";

function iso(d: Date): string {
  return d.toISOString();
}

const windowTue: TimeWindow = {
  start: new Date("2026-09-01T00:00:00+02:00"),
  end: new Date("2026-09-08T00:00:00+02:00"),
};

function ak(
  partial: Partial<JoinedEntity> & Pick<JoinedEntity, "id">,
): JoinedEntity {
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
    const d = resolveBuildInstant({
      CHREISPLUS_BUILD_TIME: "2026-09-01T10:30:00+02:00",
    });
    expect(d.toISOString()).toBe("2026-09-01T08:30:00.000Z");
  });

  it("falls back to now() in dev when unset", () => {
    const fixed = new Date("2026-09-01T12:00:00Z");
    expect(resolveBuildInstant({}, () => fixed, "runtime").toISOString()).toBe(
      fixed.toISOString(),
    );
  });

  it("falls back to now() in build mode without reading build-meta.json", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-build-meta-"));
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "build-meta.json"),
      `${JSON.stringify({ buildInstant: "2020-01-01T00:00:00.000Z" })}\n`,
    );
    resetBuildInstantCache();
    const fixed = new Date("2026-09-01T12:00:00Z");
    try {
      const d = resolveBuildInstant(
        { CHREISPLUS_INSTANCE: dir, NODE_ENV: "production" },
        () => fixed,
        "build",
      );
      expect(d.toISOString()).toBe(fixed.toISOString());
    } finally {
      resetBuildInstantCache();
    }
  });

  it("throws in production runtime mode when neither env nor build-meta.json is available", () => {
    expect(() =>
      resolveBuildInstant(
        { NODE_ENV: "production" },
        () => new Date(),
        "runtime",
      ),
    ).toThrow(/buildInstant unavailable/);
  });

  it("throws when CHREISPLUS_REQUIRE_BUILD_INSTANT=1 and meta is missing", () => {
    expect(() =>
      resolveBuildInstant(
        {
          CHREISPLUS_REQUIRE_BUILD_INSTANT: "1",
          CHREISPLUS_INSTANCE: "/nonexistent",
        },
        () => new Date(),
        "runtime",
      ),
    ).toThrow(/buildInstant unavailable/);
  });

  it("reuses the same instant for consecutive build-mode calls when unset", () => {
    const savedBuildTime = process.env.CHREISPLUS_BUILD_TIME;
    const savedBuilding = process.env.CHREISPLUS_BUILDING;
    delete process.env.CHREISPLUS_BUILD_TIME;
    process.env.CHREISPLUS_BUILDING = "1";
    resetBuildInstantCache();
    try {
      const a = resolveBuildInstant(
        process.env,
        () => new Date("2026-09-01T12:00:00Z"),
        "build",
      );
      const b = resolveBuildInstant(
        process.env,
        () => new Date("2026-09-02T12:00:00Z"),
        "build",
      );
      expect(a).toBe(b);
      expect(a.toISOString()).toBe("2026-09-01T12:00:00.000Z");
    } finally {
      if (savedBuildTime === undefined) {
        delete process.env.CHREISPLUS_BUILD_TIME;
      } else {
        process.env.CHREISPLUS_BUILD_TIME = savedBuildTime;
      }
      if (savedBuilding === undefined) {
        delete process.env.CHREISPLUS_BUILDING;
      } else {
        process.env.CHREISPLUS_BUILDING = savedBuilding;
      }
      resetBuildInstantCache();
    }
  });

  it("reads buildInstant from instance state/build-meta.json when env unset", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-build-meta-"));
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "build-meta.json"),
      `${JSON.stringify({ buildInstant: "2026-09-01T10:30:00+02:00" })}\n`,
    );
    resetBuildInstantCache();
    try {
      const d = resolveBuildInstant(
        { CHREISPLUS_INSTANCE: dir },
        () => new Date(),
        "runtime",
      );
      expect(d.toISOString()).toBe("2026-09-01T08:30:00.000Z");
    } finally {
      resetBuildInstantCache();
    }
  });

  it("prefers CHREISPLUS_BUILD_TIME over build-meta.json", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-build-meta-"));
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "build-meta.json"),
      `${JSON.stringify({ buildInstant: "2026-09-01T10:30:00+02:00" })}\n`,
    );
    resetBuildInstantCache();
    try {
      const d = resolveBuildInstant(
        {
          CHREISPLUS_INSTANCE: dir,
          CHREISPLUS_BUILD_TIME: "2026-08-01T12:00:00+02:00",
        },
        () => new Date(),
        "runtime",
      );
      expect(d.toISOString()).toBe("2026-08-01T10:00:00.000Z");
    } finally {
      resetBuildInstantCache();
    }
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

describe("resolveNow", () => {
  it("parses CHREISPLUS_NOW", () => {
    const d = resolveNow({ CHREISPLUS_NOW: "2026-09-01T15:00:00+02:00" });
    expect(d.toISOString()).toBe("2026-09-01T13:00:00.000Z");
  });

  it("uses now() when CHREISPLUS_NOW is unset", () => {
    const fixed = new Date("2026-09-01T12:00:00.000Z");
    expect(resolveNow({}, () => fixed).toISOString()).toBe(fixed.toISOString());
  });

  it("ignores CHREISPLUS_BUILD_TIME and build-meta.json", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-now-"));
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "build-meta.json"),
      `${JSON.stringify({ buildInstant: "2020-01-01T00:00:00.000Z" })}\n`,
    );
    const fixed = new Date("2026-09-01T15:00:00.000Z");
    const d = resolveNow(
      {
        CHREISPLUS_INSTANCE: dir,
        CHREISPLUS_BUILD_TIME: "2020-06-01T00:00:00.000Z",
        NODE_ENV: "production",
      },
      () => fixed,
    );
    expect(d.toISOString()).toBe(fixed.toISOString());
  });

  it("throws on invalid CHREISPLUS_NOW", () => {
    expect(() => resolveNow({ CHREISPLUS_NOW: "not-a-date" })).toThrow(
      /Invalid CHREISPLUS_NOW/,
    );
  });
});

describe("remainingWindow", () => {
  const heute: TimeWindow = {
    start: new Date("2026-09-01T00:00:00+02:00"),
    end: new Date("2026-09-02T00:00:00+02:00"),
  };

  it("starts at now when now is inside the calendar day", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const w = remainingWindow(heute, now)!;
    expect(iso(w.start)).toBe(now.toISOString());
    expect(iso(w.end)).toBe(heute.end.toISOString());
  });

  it("equals the calendar when now is before the window", () => {
    const weekend: TimeWindow = {
      start: new Date("2026-09-05T00:00:00+02:00"),
      end: new Date("2026-09-07T00:00:00+02:00"),
    };
    const tue = new Date("2026-09-01T15:00:00+02:00");
    const w = remainingWindow(weekend, tue)!;
    expect(iso(w.start)).toBe(weekend.start.toISOString());
    expect(iso(w.end)).toBe(weekend.end.toISOString());
  });

  it("returns null when now is at or after the calendar end", () => {
    expect(remainingWindow(heute, heute.end)).toBeNull();
  });
});

describe("openRemainingWindow", () => {
  it("starts at now and ends at Zurich midnight 1 January 2100", () => {
    const now = new Date("2026-09-01T15:00:00+02:00");
    const w = openRemainingWindow(now);
    expect(iso(w.start)).toBe(now.toISOString());
    expect(iso(w.end)).toBe(
      new Date("2100-01-01T00:00:00+01:00").toISOString(),
    );
  });
});

describe("isPastOccurrence", () => {
  const now = new Date("2026-09-01T15:00:00+02:00");

  it("keeps a running event", () => {
    expect(
      isPastOccurrence(
        {
          start: new Date("2026-09-01T14:00:00+02:00"),
          ende: new Date("2026-09-01T17:00:00+02:00"),
        },
        now,
      ),
    ).toBe(false);
  });

  it("treats ende === now as past", () => {
    expect(
      isPastOccurrence(
        {
          start: new Date("2026-09-01T14:00:00+02:00"),
          ende: now,
        },
        now,
      ),
    ).toBe(true);
  });

  it("treats a point before now as past", () => {
    expect(
      isPastOccurrence(
        { start: new Date("2026-09-01T14:00:00+02:00"), ende: null },
        now,
      ),
    ).toBe(true);
  });

  it("treats a point at now as not past", () => {
    expect(isPastOccurrence({ start: now, ende: null }, now)).toBe(false);
  });
});

describe("windowFor", () => {
  const tue = new Date("2026-09-01T10:30:00+02:00"); // Tuesday

  it("returns null on list without zeit", () => {
    expect(windowFor({ zeit: null, mount: "liste", now: tue })).toBeNull();
  });

  it("agenda default is 7 days from local midnight", () => {
    const w = windowFor({ zeit: null, mount: "agenda", now: tue });
    expect(w).not.toBeNull();
    expect(iso(w!.start)).toBe(
      new Date("2026-09-01T00:00:00+02:00").toISOString(),
    );
    expect(iso(w!.end)).toBe(
      new Date("2026-09-08T00:00:00+02:00").toISOString(),
    );
  });

  it("heute is the clock calendar day", () => {
    const w = windowFor({ zeit: "heute", mount: "liste", now: tue })!;
    expect(iso(w.start)).toBe(
      new Date("2026-09-01T00:00:00+02:00").toISOString(),
    );
    expect(iso(w.end)).toBe(
      new Date("2026-09-02T00:00:00+02:00").toISOString(),
    );
  });

  it("wochenende from Tuesday is upcoming Sat–Mon", () => {
    const w = windowFor({
      zeit: "wochenende",
      mount: "agenda",
      now: tue,
    })!;
    expect(iso(w.start)).toBe(
      new Date("2026-09-05T00:00:00+02:00").toISOString(),
    );
    expect(iso(w.end)).toBe(
      new Date("2026-09-07T00:00:00+02:00").toISOString(),
    );
  });

  it("wochenende on Saturday is the current weekend", () => {
    const sat = new Date("2026-09-05T15:00:00+02:00");
    const w = windowFor({
      zeit: "wochenende",
      mount: "agenda",
      now: sat,
    })!;
    expect(iso(w.start)).toBe(
      new Date("2026-09-05T00:00:00+02:00").toISOString(),
    );
    expect(iso(w.end)).toBe(
      new Date("2026-09-07T00:00:00+02:00").toISOString(),
    );
  });

  it("woche is ISO week Mon–Mon", () => {
    const w = windowFor({ zeit: "woche", mount: "agenda", now: tue })!;
    expect(iso(w.start)).toBe(
      new Date("2026-08-31T00:00:00+02:00").toISOString(),
    );
    expect(iso(w.end)).toBe(
      new Date("2026-09-07T00:00:00+02:00").toISOString(),
    );
  });

  it("starts at true Zurich midnight on the spring-forward day", () => {
    const w = windowFor({
      zeit: "heute",
      mount: "liste",
      now: new Date("2027-03-28T10:30:00+02:00"),
    })!;
    expect(iso(w.start)).toBe("2027-03-27T23:00:00.000Z"); // Zurich 2027-03-28 00:00 CET
    expect(iso(w.end)).toBe("2027-03-28T22:00:00.000Z"); // Zurich 2027-03-29 00:00 CEST
  });

  it("starts at true Zurich midnight on the fall-back day", () => {
    const w = windowFor({
      zeit: "heute",
      mount: "liste",
      now: new Date("2026-10-25T10:30:00+01:00"),
    })!;
    expect(iso(w.start)).toBe("2026-10-24T22:00:00.000Z"); // Zurich 2026-10-25 00:00 CEST
    expect(iso(w.end)).toBe("2026-10-25T23:00:00.000Z"); // Zurich 2026-10-26 00:00 CET
  });

  it("keeps the agenda default window on Zurich midnights across a DST switch", () => {
    const w = windowFor({
      zeit: null,
      mount: "agenda",
      now: new Date("2026-10-25T10:30:00+01:00"),
    })!;
    expect(iso(w.start)).toBe("2026-10-24T22:00:00.000Z");
    expect(iso(w.end)).toBe("2026-10-31T23:00:00.000Z"); // Zurich 2026-11-01 00:00 CET
  });
});

describe("relatedAktivitaetenWindow", () => {
  const tue = new Date("2026-09-01T10:30:00+02:00");

  it("is 28 Zürich days from that calendar day’s midnight", () => {
    const w = relatedAktivitaetenWindow(tue);
    expect(iso(w.start)).toBe(
      new Date("2026-09-01T00:00:00+02:00").toISOString(),
    );
    expect(iso(w.end)).toBe(
      new Date("2026-09-29T00:00:00+02:00").toISOString(),
    );
  });

  it("starts at midnight even when now is after noon", () => {
    const late = new Date("2026-09-01T22:15:00+02:00");
    const w = relatedAktivitaetenWindow(late);
    expect(iso(w.start)).toBe(
      new Date("2026-09-01T00:00:00+02:00").toISOString(),
    );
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
      intervalsOverlap(new Date("2026-08-31T18:00:00+02:00"), day.start, day),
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

    expect(
      list.map((occurrence) => [
        iso(occurrence.start),
        occurrence.ende && iso(occurrence.ende),
      ]),
    ).toEqual([["2026-08-31T21:00:00.000Z", "2026-08-31T23:00:00.000Z"]]);
  });

  it("returns [] for German wiederholung without start", () => {
    expect(
      occurrences(
        ak({ id: "ak_2", wiederholung: "montags 10:15–11:15 | 3 Termine" }),
        windowTue,
      ),
    ).toEqual([]);
  });

  it("keeps a date-only start on that Zurich day and drops it once the day has passed", () => {
    const open = openRemainingWindow(new Date("2026-11-01T10:00:00+01:00"));
    expect(
      occurrences(ak({ id: "today", start: "2026-11-01" }), open),
    ).toHaveLength(1);
    expect(
      occurrences(
        ak({ id: "span", start: "2026-10-31", ende: "2026-11-02" }),
        open,
      ),
    ).toHaveLength(1);
    expect(occurrences(ak({ id: "past", start: "2026-10-31" }), open)).toEqual(
      [],
    );
    expect(
      occurrences(ak({ id: "space", start: "2026-11-02 18:00:00" }), open),
    ).toEqual([]);
    const weekly = occurrences(
      ak({
        id: "weekly",
        start: "2026-10-26",
        wiederholung: "FREQ=WEEKLY;BYDAY=MO",
      }),
      open,
    );
    expect(weekly[0]?.start.toISOString()).toBe("2026-11-01T23:00:00.000Z");
    const fallBack = occurrences(
      ak({
        id: "sundays",
        start: "2026-10-18",
        wiederholung: "FREQ=WEEKLY;BYDAY=SU",
      }),
      openRemainingWindow(new Date("2026-10-25T23:30:00+01:00")),
    );
    expect(fallBack[0]?.start.toISOString()).toBe("2026-10-24T22:00:00.000Z");
    expect(fallBack[0]?.ende?.toISOString()).toBe("2026-10-25T23:00:00.000Z");
    expect(
      seriesEnd(
        ak({
          id: "counted",
          start: "2026-10-26",
          wiederholung: "FREQ=WEEKLY;BYDAY=MO;COUNT=2",
        }),
      )?.lastDay,
    ).toBe("2026-11-02");
  });

  it("returns [] for a naive start", () => {
    expect(
      occurrences(ak({ id: "ak_3", start: "2026-09-02T18:00:00" }), windowTue),
    ).toEqual([]);
  });

  it("returns [] for a non-activity", () => {
    expect(
      occurrences(
        ak({
          id: "org_1",
          entitaet: "organisation",
          start: "2026-09-02T18:00:00Z",
        }),
        windowTue,
      ),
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

    expect(
      list.map((occurrence) => [
        iso(occurrence.start),
        occurrence.ende && iso(occurrence.ende),
      ]),
    ).toEqual([["2026-09-02T16:00:00.000Z", "2026-09-02T17:00:00.000Z"]]);
  });

  it("returns one-off for display text or empty wiederholung when start overlaps", () => {
    expect(
      occurrences(
        ak({
          id: "ak_display",
          start: "2026-09-02T18:00:00+02:00",
          wiederholung: "montags 10:15–11:15 | 3 Termine",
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

  it("keeps the Zurich wall clock when the window is in CET and DTSTART in CEST", () => {
    const novemberWindow: TimeWindow = {
      start: new Date("2026-11-02T00:00:00+01:00"),
      end: new Date("2026-11-09T00:00:00+01:00"),
    };
    const list = occurrences(
      ak({
        id: "ak_dst",
        start: "2026-08-26T18:00:00+02:00", // Wednesday 18:00 CEST
        ende: "2026-08-26T19:00:00+02:00",
        wiederholung: "FREQ=WEEKLY;BYDAY=WE",
      }),
      novemberWindow,
    );

    expect(
      list.map((occurrence) => [
        iso(occurrence.start),
        occurrence.ende && iso(occurrence.ende),
      ]),
    ).toEqual([
      ["2026-11-04T17:00:00.000Z", "2026-11-04T18:00:00.000Z"], // Zurich 18:00 CET, not 17:00
    ]);
  });

  it("keeps the Zurich wall clock when the window is in CEST and DTSTART in CET", () => {
    const juneWindow: TimeWindow = {
      start: new Date("2026-06-01T00:00:00+02:00"),
      end: new Date("2026-06-08T00:00:00+02:00"),
    };
    const list = occurrences(
      ak({
        id: "ak_dst_reverse",
        start: "2026-01-07T18:00:00+01:00", // Wednesday 18:00 CET
        wiederholung: "FREQ=WEEKLY;BYDAY=WE",
      }),
      juneWindow,
    );

    expect(list.map((occurrence) => iso(occurrence.start))).toEqual([
      "2026-06-03T16:00:00.000Z", // Zurich 18:00 CEST
    ]);
  });

  it("keeps an overnight series occurrence that spans into the window", () => {
    const wednesday: TimeWindow = {
      start: new Date("2026-09-02T00:00:00+02:00"),
      end: new Date("2026-09-03T00:00:00+02:00"),
    };
    const list = occurrences(
      ak({
        id: "ak_overnight",
        start: "2026-08-25T22:00:00+02:00", // Tuesdays 22:00–02:00
        ende: "2026-08-26T02:00:00+02:00",
        wiederholung: "FREQ=WEEKLY;BYDAY=TU",
      }),
      wednesday,
    );

    expect(
      list.map((occurrence) => [
        iso(occurrence.start),
        occurrence.ende && iso(occurrence.ende),
      ]),
    ).toEqual([["2026-09-01T20:00:00.000Z", "2026-09-02T00:00:00.000Z"]]);
  });

  it("still excludes series occurrences that end exactly at the window start", () => {
    const wednesday: TimeWindow = {
      start: new Date("2026-09-02T00:00:00+02:00"),
      end: new Date("2026-09-03T00:00:00+02:00"),
    };
    expect(
      occurrences(
        ak({
          id: "ak_touching",
          start: "2026-08-25T22:00:00+02:00",
          ende: "2026-08-26T00:00:00+02:00",
          wiederholung: "FREQ=WEEKLY;BYDAY=TU",
        }),
        wednesday,
      ),
    ).toEqual([]);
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

describe("daily hours from a multi-day span", () => {
  const sunday: TimeWindow = {
    start: new Date("2026-11-29T00:00:00+01:00"),
    end: new Date("2026-11-30T00:00:00+01:00"),
  };
  const span = (start: string, ende: string) =>
    ak({ id: "ak_span", start, ende });
  const pairs = (list: { start: Date; ende: Date | null }[]) =>
    list.map((o) => [iso(o.start), o.ende && iso(o.ende)]);

  it("expands 25.11. 08:00 – 10.12. 17:00 into 08:00–17:00 on each day", () => {
    expect(
      pairs(
        occurrences(
          span("2026-11-25T08:00:00+01:00", "2026-12-10T17:00:00+01:00"),
          sunday,
        ),
      ),
    ).toEqual([["2026-11-29T07:00:00.000Z", "2026-11-29T16:00:00.000Z"]]);
  });

  it("is over for the day once the day's hours have ended", () => {
    const evening: TimeWindow = {
      start: new Date("2026-11-29T22:43:00+01:00"),
      end: new Date("2026-11-30T00:00:00+01:00"),
    };
    expect(
      occurrences(
        span("2026-11-25T08:00:00+01:00", "2026-12-10T17:00:00+01:00"),
        evening,
      ),
    ).toEqual([]);
  });

  it("keeps the wall clock across the DST change", () => {
    const list = occurrences(
      span("2026-09-26T11:00:00+02:00", "2027-01-10T18:00:00+01:00"),
      sunday,
    );
    expect(pairs(list)).toEqual([
      ["2026-11-29T10:00:00.000Z", "2026-11-29T17:00:00.000Z"],
    ]);
  });

  it("stops after the last day", () => {
    const after: TimeWindow = {
      start: new Date("2026-11-30T00:00:00+01:00"),
      end: new Date("2026-12-07T00:00:00+01:00"),
    };
    expect(
      occurrences(
        span("2026-11-25T14:00:00+01:00", "2026-11-29T19:00:00+01:00"),
        after,
      ),
    ).toEqual([]);
  });

  it("keeps an overnight shape (end clock before start clock) as one block", () => {
    expect(
      pairs(
        occurrences(
          span("2026-11-27T18:00:00+01:00", "2026-11-29T16:00:00+01:00"),
          sunday,
        ),
      ),
    ).toEqual([["2026-11-27T17:00:00.000Z", "2026-11-29T15:00:00.000Z"]]);
  });

  it("keeps an all-day span (00:00 start) as one block", () => {
    expect(
      occurrences(
        span("2026-11-29T00:00:00+01:00", "2026-12-31T00:00:00+01:00"),
        sunday,
      ),
    ).toHaveLength(1);
  });

  it("leaves a same-day event alone", () => {
    expect(
      impliedDailySeries(
        new Date("2026-11-29T08:00:00+01:00"),
        new Date("2026-11-29T17:00:00+01:00"),
      ),
    ).toBeNull();
  });

  it("is no series end, so search keeps the date range", () => {
    expect(
      seriesEnd(span("2026-11-25T08:00:00+01:00", "2026-12-10T17:00:00+01:00")),
    ).toBeNull();
  });
});

describe("agendaRows", () => {
  it("expands overlapping occurrences with a Zurich dayKey", () => {
    const rows = agendaRows(
      [
        ak({
          id: "ak_1",
          slug: "alpha",
          start: "2026-09-02T18:00:00+02:00",
          ende: "2026-09-02T19:00:00+02:00",
        }),
      ],
      windowTue,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].dayKey).toBe("2026-09-02");
    expect(rows[0].entity.id).toBe("ak_1");
    expect(iso(rows[0].occurrence.start)).toBe("2026-09-02T16:00:00.000Z");
  });

  it("sorts by occurrence start then slug", () => {
    const rows = agendaRows(
      [
        ak({ id: "ak_b", slug: "beta", start: "2026-09-02T18:00:00+02:00" }),
        ak({ id: "ak_a", slug: "alpha", start: "2026-09-02T18:00:00+02:00" }),
        ak({ id: "ak_c", slug: "charlie", start: "2026-09-01T10:00:00+02:00" }),
      ],
      windowTue,
    );

    expect(rows.map((row) => row.entity.slug)).toEqual([
      "charlie",
      "alpha",
      "beta",
    ]);
  });

  it("orders the same Zurich day by start time before slug", () => {
    const rows = agendaRows(
      [
        ak({
          id: "ak_late",
          slug: "aaa-late",
          start: "2026-09-02T18:00:00+02:00",
        }),
        ak({
          id: "ak_early",
          slug: "zzz-early",
          start: "2026-09-02T10:00:00+02:00",
        }),
      ],
      windowTue,
    );

    expect(rows.map((row) => row.entity.slug)).toEqual([
      "zzz-early",
      "aaa-late",
    ]);
    expect(rows.map((row) => row.dayKey)).toEqual(["2026-09-02", "2026-09-02"]);
  });

  it("returns one row per in-window RRULE occurrence", () => {
    const rows = agendaRows(
      [
        ak({
          id: "ak_daily",
          slug: "daily",
          start: "2026-09-01T10:00:00+02:00",
          ende: "2026-09-01T11:00:00+02:00",
          wiederholung: "FREQ=DAILY",
        }),
      ],
      windowTue,
    );

    expect(rows).toHaveLength(7);
    expect(rows.map((row) => row.dayKey)).toEqual([
      "2026-09-01",
      "2026-09-02",
      "2026-09-03",
      "2026-09-04",
      "2026-09-05",
      "2026-09-06",
      "2026-09-07",
    ]);
  });

  it("uses the Zurich calendar date for dayKey near midnight", () => {
    const rows = agendaRows(
      [
        ak({
          id: "ak_late",
          slug: "late",
          start: "2026-08-31T23:00:00+02:00",
          ende: "2026-09-01T01:00:00+02:00",
        }),
      ],
      windowTue,
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].dayKey).toBe("2026-08-31");
  });

  it("returns [] for non-activities and out-of-window entities", () => {
    expect(
      agendaRows(
        [
          ak({
            id: "tp_1",
            entitaet: "treffpunkt",
            start: "2026-09-02T18:00:00+02:00",
          }),
        ],
        windowTue,
      ),
    ).toEqual([]);
    expect(
      agendaRows(
        [ak({ id: "ak_out", slug: "out", start: "2026-09-10T18:00:00+02:00" })],
        windowTue,
      ),
    ).toEqual([]);
  });
});

describe("partitionAgendaRows", () => {
  const now = new Date("2026-09-01T15:00:00+02:00");
  const cal: TimeWindow = {
    start: new Date("2026-09-01T00:00:00+02:00"),
    end: new Date("2026-09-02T00:00:00+02:00"),
  };
  const remaining = remainingWindow(cal, now)!;

  it("puts finished morning in past and running event in remaining", () => {
    const morning = ak({
      id: "ak_am",
      start: "2026-09-01T09:00:00+02:00",
      ende: "2026-09-01T10:00:00+02:00",
    });
    const running = ak({
      id: "ak_run",
      start: "2026-09-01T14:00:00+02:00",
      ende: "2026-09-01T17:00:00+02:00",
    });
    const rows = agendaRows([morning, running], cal);
    const split = partitionAgendaRows(rows, remaining, now, cal);
    expect(split.past.map((r) => r.entity.id)).toEqual(["ak_am"]);
    expect(split.remaining.map((r) => r.entity.id)).toEqual(["ak_run"]);
  });

  it("at 18:17 puts a 16:00–16:30 slot in past, not remaining", () => {
    const late = new Date("2026-09-14T18:17:00+02:00");
    const day = windowFor({ zeit: null, mount: "agenda", now: late })!;
    const rest = remainingWindow(day, late)!;
    const ended = ak({
      id: "ak_tisch",
      start: "2026-09-14T16:00:00+02:00",
      ende: "2026-09-14T16:30:00+02:00",
    });
    const running = ak({
      id: "ak_lernt",
      start: "2026-09-14T17:00:00+02:00",
      ende: "2026-09-14T19:00:00+02:00",
    });
    const split = partitionAgendaRows(
      agendaRows([ended, running], day),
      rest,
      late,
      day,
    );
    expect(split.past.map((r) => r.entity.id)).toEqual(["ak_tisch"]);
    expect(split.remaining.map((r) => r.entity.id)).toEqual(["ak_lernt"]);
  });

  it("does not keep a finished August occurrence on a September agenda", () => {
    const late = new Date("2026-09-14T18:17:00+02:00");
    const day = windowFor({ zeit: null, mount: "agenda", now: late })!;
    const rest = remainingWindow(day, late)!;
    const august = ak({
      id: "ak_kurs",
      start: "2026-08-19T18:15:00+02:00",
      ende: "2026-08-19T21:15:00+02:00",
    });
    const split = partitionAgendaRows(
      agendaRows([august], day),
      rest,
      late,
      day,
    );
    expect(split.past).toEqual([]);
    expect(split.remaining).toEqual([]);
  });

  it("lists a span that started before the window under today's day, not the original start", () => {
    const late = new Date("2026-09-14T18:17:00+02:00");
    const day = windowFor({ zeit: null, mount: "agenda", now: late })!;
    const rest = remainingWindow(day, late)!;
    // End clock before start clock: one block, not daily hours.
    const span = ak({
      id: "ak_span",
      start: "2026-08-19T18:15:00+02:00",
      ende: "2026-09-16T17:15:00+02:00",
    });
    const split = partitionAgendaRows(agendaRows([span], day), rest, late, day);
    expect(split.past).toEqual([]);
    expect(split.remaining).toHaveLength(1);
    expect(split.remaining[0].dayKey).toBe("2026-09-14");
    const headingFmt = new Intl.DateTimeFormat("de-CH", {
      timeZone: "Europe/Zurich",
      weekday: "long",
      day: "2-digit",
      month: "long",
      year: "numeric",
    });
    expect(
      headingFmt.format(dayHeadingInstant(split.remaining[0].dayKey)),
    ).toMatch(/Montag.*14\. September 2026/);
    expect(headingFmt.format(split.remaining[0].occurrence.start)).toMatch(
      /19\. August 2026/,
    );
  });

  it("sorts a day by Zurich start clock after clipping spans and series", () => {
    const late = new Date("2026-10-01T08:35:00+02:00");
    const day = windowFor({ zeit: null, mount: "agenda", now: late })!;
    const rest = remainingWindow(day, late)!;
    const span = ak({
      id: "ak_span",
      slug: "span",
      start: "2026-08-19T18:15:00+02:00",
      ende: "2026-10-07T21:15:00+02:00",
    });
    const series = ak({
      id: "ak_series",
      slug: "series",
      start: "2026-09-03T11:00:00+02:00",
      ende: "2026-10-08T12:00:00+02:00",
      wiederholung: "FREQ=WEEKLY;BYDAY=TH",
    });
    const morning = ak({
      id: "ak_morning",
      slug: "morning",
      start: "2026-10-01T09:00:00+02:00",
      ende: "2026-10-01T11:30:00+02:00",
    });
    const split = partitionAgendaRows(
      agendaRows([span, series, morning], day),
      rest,
      late,
      day,
    );
    const today = split.remaining.filter((row) => row.dayKey === "2026-10-01");

    // The span reads as daily 18:15–21:15 and today's series occurrence starts at
    // 11:00; the four series occurrences that began on earlier Thursdays follow as ranges.
    expect(today.map((row) => row.entity.slug)).toEqual([
      "morning",
      "series",
      "span",
      "series",
      "series",
      "series",
      "series",
    ]);
  });

  it("lists ranges without a clock after the timed cards, soonest end first", () => {
    const now = new Date("2026-11-29T08:00:00+01:00");
    const day = windowFor({ zeit: null, mount: "agenda", now })!;
    const rest = remainingWindow(day, now)!;
    const rows = [
      ak({
        id: "ak_turm",
        slug: "turm",
        start: "2026-11-29T00:00:00+01:00",
        ende: "2027-01-01T00:00:00+01:00",
      }),
      ak({
        id: "ak_blasen",
        slug: "blasen",
        start: "2026-09-05T00:00:00+02:00",
        ende: "2026-12-05T14:00:00+01:00",
      }),
      ak({
        id: "ak_abend",
        slug: "abend",
        start: "2026-11-29T18:00:00+01:00",
        ende: "2026-11-29T20:00:00+01:00",
      }),
      ak({
        id: "ak_daily",
        slug: "daily",
        start: "2026-11-25T08:00:00+01:00",
        ende: "2026-12-10T17:00:00+01:00",
      }),
    ];
    const split = partitionAgendaRows(agendaRows(rows, day), rest, now, day);
    const today = split.remaining.filter((row) => row.dayKey === "2026-11-29");
    expect(today.map((row) => row.entity.slug)).toEqual([
      "daily",
      "abend",
      "blasen",
      "turm",
    ]);
  });
});

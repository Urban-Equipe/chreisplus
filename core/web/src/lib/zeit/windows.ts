import { getZurichParts, zurichMidnight } from "./zurich";

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

export type ZeitFacette = "heute" | "wochenende" | "woche";
export type BrowseMount = "liste" | "karte" | "agenda";
export type TimeWindow = { start: Date; end: Date };

function addDaysYmd(year: number, month: number, day: number, delta: number) {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function windowFromMidnights(
  startYmd: { year: number; month: number; day: number },
  endYmd: { year: number; month: number; day: number },
): TimeWindow {
  return {
    start: zurichMidnight(startYmd.year, startYmd.month, startYmd.day),
    end: zurichMidnight(endYmd.year, endYmd.month, endYmd.day),
  };
}

export function windowFor(args: {
  zeit: ZeitFacette | null;
  mount: BrowseMount;
  now: Date;
}): TimeWindow | null {
  const { zeit, mount, now } = args;
  const today = getZurichParts(now);

  if (zeit === null) {
    if (mount === "liste" || mount === "karte") {
      return null;
    }

    return windowFromMidnights(
      today,
      addDaysYmd(today.year, today.month, today.day, 7),
    );
  }

  switch (zeit) {
    case "heute":
      return windowFromMidnights(
        today,
        addDaysYmd(today.year, today.month, today.day, 1),
      );

    case "wochenende": {
      const isoDow = WEEKDAY_INDEX[today.weekday];
      const saturday =
        isoDow <= 5
          ? addDaysYmd(today.year, today.month, today.day, 6 - isoDow)
          : addDaysYmd(today.year, today.month, today.day, -(isoDow - 6));

      return windowFromMidnights(
        saturday,
        addDaysYmd(saturday.year, saturday.month, saturday.day, 2),
      );
    }

    case "woche": {
      const isoDow = WEEKDAY_INDEX[today.weekday];
      const monday = addDaysYmd(
        today.year,
        today.month,
        today.day,
        -(isoDow - 1),
      );
      return windowFromMidnights(
        monday,
        addDaysYmd(monday.year, monday.month, monday.day, 7),
      );
    }
  }
}

export function relatedAktivitaetenWindow(now: Date): TimeWindow {
  const today = getZurichParts(now);
  return windowFromMidnights(
    today,
    addDaysYmd(today.year, today.month, today.day, 28),
  );
}

export function remainingWindow(cal: TimeWindow, now: Date): TimeWindow | null {
  const startMs = Math.max(cal.start.getTime(), now.getTime());
  if (startMs >= cal.end.getTime()) {
    return null;
  }
  return { start: new Date(startMs), end: cal.end };
}

export function openRemainingWindow(now: Date): TimeWindow {
  return { start: now, end: zurichMidnight(2100, 1, 1) };
}

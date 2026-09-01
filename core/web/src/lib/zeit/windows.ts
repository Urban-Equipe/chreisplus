const ZURICH = "Europe/Zurich";

const WEEKDAY_INDEX: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

const zurichPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: ZURICH,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  weekday: "short",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
  hour12: false,
});

export type ZeitFacette = "heute" | "wochenende" | "woche";
export type BrowseMount = "liste" | "karte" | "agenda";
export type TimeWindow = { start: Date; end: Date };

type ZurichParts = {
  year: number;
  month: number;
  day: number;
  weekday: string;
  hour: number;
  minute: number;
  second: number;
};

function getZurichParts(instant: Date): ZurichParts {
  const parts = zurichPartsFormatter.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    weekday: get("weekday"),
    hour: Number(get("hour")),
    minute: Number(get("minute")),
    second: Number(get("second")),
  };
}

function addDaysYmd(year: number, month: number, day: number, delta: number) {
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

function findInstantOnZurichDay(year: number, month: number, day: number): Date {
  let instant = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));

  for (let i = 0; i < 48; i++) {
    const parts = getZurichParts(instant);
    if (parts.year === year && parts.month === month && parts.day === day) {
      return instant;
    }

    if (
      parts.year < year ||
      (parts.year === year && parts.month < month) ||
      (parts.year === year && parts.month === month && parts.day < day)
    ) {
      instant = new Date(instant.getTime() + 3_600_000);
    } else {
      instant = new Date(instant.getTime() - 3_600_000);
    }
  }

  throw new Error(`Could not resolve Zurich calendar day ${year}-${month}-${day}`);
}

function zurichMidnight(year: number, month: number, day: number): Date {
  const onDay = findInstantOnZurichDay(year, month, day);
  const { hour, minute, second } = getZurichParts(onDay);
  return new Date(onDay.getTime() - (hour * 3_600 + minute * 60 + second) * 1_000);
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
  buildInstant: Date;
}): TimeWindow | null {
  const { zeit, mount, buildInstant } = args;
  const today = getZurichParts(buildInstant);

  if (zeit === null) {
    if (mount === "liste" || mount === "karte") {
      return null;
    }

    return windowFromMidnights(today, addDaysYmd(today.year, today.month, today.day, 7));
  }

  switch (zeit) {
    case "heute":
      return windowFromMidnights(today, addDaysYmd(today.year, today.month, today.day, 1));

    case "wochenende": {
      const isoDow = WEEKDAY_INDEX[today.weekday];
      const saturday =
        isoDow <= 5
          ? addDaysYmd(today.year, today.month, today.day, 6 - isoDow)
          : addDaysYmd(today.year, today.month, today.day, -(isoDow - 6));

      return windowFromMidnights(saturday, addDaysYmd(saturday.year, saturday.month, saturday.day, 2));
    }

    case "woche": {
      const isoDow = WEEKDAY_INDEX[today.weekday];
      const monday = addDaysYmd(today.year, today.month, today.day, -(isoDow - 1));
      return windowFromMidnights(monday, addDaysYmd(monday.year, monday.month, monday.day, 7));
    }
  }
}

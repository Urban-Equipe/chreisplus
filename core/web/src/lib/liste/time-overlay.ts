import { getZurichParts } from "../zeit/zurich";

const zurichClock = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const ZURICH_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Zurich",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const WEEKDAY_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"] as const;
const DAY_MS = 86_400_000;

/**
 * The time chip on an Aktivität card. Either side may be missing: a range that runs past the
 * listed day reads "bis Do 31.12.", a block that started earlier "bis So 29.11. 16:00".
 */
export type CardTimeOverlay = {
  startIso: string | null;
  startVisible: string | null;
  endeIso: string | null;
  endeVisible: string | null;
};

type Occurrence = { start: Date; ende: Date | null };

function isMidnight(instant: Date): boolean {
  const { hour, minute, second } = getZurichParts(instant);
  return hour === 0 && minute === 0 && second === 0;
}

/** `YYYY-MM-DD` of the Zurich day; a 00:00 end belongs to the day before (end-exclusive). */
function lastDayKey(ende: Date): string {
  return ZURICH_DAY.format(
    isMidnight(ende) ? new Date(ende.getTime() - DAY_MS / 2) : ende,
  );
}

/** "Do 31.12.", with the year when it differs from the listed day's. */
function dayLabel(key: string, listedKey: string): string {
  const [year, month, day] = key.split("-");
  const weekday =
    WEEKDAY_SHORT[
      new Date(
        Date.UTC(Number(year), Number(month) - 1, Number(day), 12),
      ).getUTCDay()
    ];
  const sameYear = key.slice(0, 4) === listedKey.slice(0, 4);
  return `${weekday} ${day}.${month}.${sameYear ? "" : year}`;
}

/**
 * Builds the chip for one occurrence as listed under `dayKey` (`YYYY-MM-DD`, default: the
 * occurrence's start day). Null when there is no time worth showing (a date without a clock).
 *
 * - Same day, or overnight under 24 h: "18:00–20:00", "22:00–02:00".
 * - Date-only range (00:00 to 00:00): "bis Do 31.12." while it runs past the listed day.
 * - Block over several days: "18:00–So 29.11. 16:00" on its first day, then "bis So 29.11. 16:00".
 */
export function timeOverlayForOccurrence(
  occurrence: Occurrence,
  dayKey: string = ZURICH_DAY.format(occurrence.start),
): CardTimeOverlay | null {
  const { start } = occurrence;
  // A zero-length end says nothing ("19:30–19:30").
  const ende =
    occurrence.ende !== null && occurrence.ende.getTime() > start.getTime()
      ? occurrence.ende
      : null;
  const startIso = start.toISOString();
  const startUntimed = isMidnight(start);

  if (ende === null) {
    return startUntimed
      ? null
      : {
          startIso,
          startVisible: zurichClock.format(start),
          endeIso: null,
          endeVisible: null,
        };
  }

  const endeIso = ende.toISOString();
  const lastDay = lastDayKey(ende);
  const startedEarlier = ZURICH_DAY.format(start) < dayKey;

  if (startUntimed && isMidnight(ende)) {
    if (lastDay <= dayKey) return null;
    return {
      startIso: null,
      startVisible: null,
      endeIso: lastDay,
      endeVisible: dayLabel(lastDay, dayKey),
    };
  }

  if (ende.getTime() - start.getTime() < DAY_MS && !startedEarlier) {
    return {
      startIso,
      startVisible: zurichClock.format(start),
      endeIso,
      endeVisible: zurichClock.format(ende),
    };
  }

  const endeVisible =
    lastDay === dayKey
      ? zurichClock.format(ende)
      : `${dayLabel(lastDay, dayKey)} ${zurichClock.format(ende)}`;
  const showStart = !startedEarlier && !startUntimed;
  return {
    startIso: showStart ? startIso : null,
    startVisible: showStart ? zurichClock.format(start) : null,
    endeIso,
    endeVisible,
  };
}

/** The chip as plain text, e.g. for the map pin card. Empty when there is nothing to show. */
export function timeOverlayText(overlay: CardTimeOverlay | null): string {
  if (overlay === null) return "";
  const { startVisible, endeVisible } = overlay;
  if (startVisible !== null && endeVisible !== null) {
    return endeVisible.includes(" ")
      ? `${startVisible} – ${endeVisible}`
      : `${startVisible}–${endeVisible}`;
  }
  if (startVisible !== null) return startVisible;
  if (endeVisible !== null) return `bis ${endeVisible}`;
  return "";
}

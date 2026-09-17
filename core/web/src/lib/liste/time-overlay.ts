const zurichClock = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export type CardTimeOverlay = {
  startIso: string;
  startVisible: string;
  endeIso: string | null;
  endeVisible: string | null;
};

export function timeOverlayForOccurrence(occurrence: {
  start: Date;
  ende: Date | null;
}): CardTimeOverlay {
  return {
    startIso: occurrence.start.toISOString(),
    startVisible: zurichClock.format(occurrence.start),
    endeIso: occurrence.ende?.toISOString() ?? null,
    endeVisible: occurrence.ende ? zurichClock.format(occurrence.ende) : null,
  };
}

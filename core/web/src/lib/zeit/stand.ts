const zurichFormatter = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatAgendaPageStand(instant: Date): {
  visible: string;
  datetime: string;
} {
  const parts = zurichFormatter.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  const visible = `Stand: ${get("day")}.${get("month")}.${get("year")}, ${get("hour")}:${get("minute")}`;

  return {
    visible,
    datetime: instant.toISOString(),
  };
}

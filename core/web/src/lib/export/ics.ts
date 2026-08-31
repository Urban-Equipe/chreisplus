import type { JoinedEntity } from "../types";
import { LICENSE_SCOPE } from "./constants";

const CRLF = "\r\n";
const TZID = "Europe/Zurich";

const VTIMEZONE = [
  "BEGIN:VTIMEZONE",
  `TZID:${TZID}`,
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:+0100",
  "TZOFFSETTO:+0200",
  "TZNAME:CEST",
  "DTSTART:19700329T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0200",
  "TZOFFSETTO:+0100",
  "TZNAME:CET",
  "DTSTART:19701025T030000",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU",
  "END:STANDARD",
  "END:VTIMEZONE",
];

/** ISO 8601 datetime with explicit offset (Z or ±HH:MM). Rejects naive and date-only. */
const ISO_DATETIME_WITH_OFFSET =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;

function foldLine(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) {
    return line;
  }
  const decoder = new TextDecoder();
  const parts: string[] = [];
  let offset = 0;
  let first = true;
  while (offset < bytes.length) {
    const budget = first ? 75 : 74;
    let end = Math.min(offset + budget, bytes.length);
    while (end > offset && end < bytes.length && (bytes[end] & 0xc0) === 0x80) {
      end -= 1;
    }
    if (end === offset) {
      end = Math.min(offset + budget, bytes.length);
    }
    const chunk = decoder.decode(bytes.slice(offset, end));
    parts.push(first ? chunk : ` ${chunk}`);
    first = false;
    offset = end;
  }
  return parts.join(CRLF);
}

function escapeText(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("\r\n", "\n").replaceAll("\n", "\\n").replaceAll(";", "\\;").replaceAll(",", "\\,");
}

function titelDe(entity: JoinedEntity): string {
  const titel = entity.titel;
  if (titel !== null && typeof titel === "object" && "de" in titel && typeof titel.de === "string") {
    return titel.de;
  }
  return "";
}

function zurichWall(iso: string): string | null {
  if (!ISO_DATETIME_WITH_OFFSET.test(iso)) {
    return null;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TZID,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}${get("month")}${get("day")}T${hour}${get("minute")}${get("second")}`;
}

function utcStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "19700101T000000Z";
  }
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function icsRruleValue(wiederholung: string): string | null {
  const value = wiederholung.trim();
  if (value.startsWith("RRULE:")) {
    return value.slice("RRULE:".length);
  }
  if (value.startsWith("FREQ=")) {
    return value;
  }
  return null;
}

function vevent(entity: JoinedEntity): string[] | null {
  if (typeof entity.start !== "string") {
    return null;
  }
  const start = zurichWall(entity.start);
  if (!start) {
    return null;
  }
  const stampSrc = entity.last_seen ?? entity.first_seen;
  const lines = [
    "BEGIN:VEVENT",
    `UID:${entity.id}@chreisplus`,
    `DTSTAMP:${utcStamp(typeof stampSrc === "string" ? stampSrc : "1970-01-01T00:00:00Z")}`,
    `DTSTART;TZID=${TZID}:${start}`,
  ];
  if (typeof entity.ende === "string") {
    const ende = zurichWall(entity.ende);
    if (ende) {
      lines.push(`DTEND;TZID=${TZID}:${ende}`);
    }
  }
  if (typeof entity.wiederholung === "string") {
    const rule = icsRruleValue(entity.wiederholung);
    if (rule) {
      lines.push(`RRULE:${rule}`);
    }
  }
  lines.push(`SUMMARY:${escapeText(titelDe(entity))}`);
  if (typeof entity.adresse === "string" && entity.adresse.length > 0) {
    lines.push(`LOCATION:${escapeText(entity.adresse)}`);
  }
  if (typeof entity.source_url === "string" && entity.source_url.length > 0) {
    lines.push(`URL:${entity.source_url}`);
  }
  lines.push("END:VEVENT");
  return lines;
}

export function buildCalendarIcs(events: JoinedEntity[], calName: string): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "CALSCALE:GREGORIAN",
    "PRODID:-//Chreis+//chreisplus//DE",
    `X-WR-CALNAME:${escapeText(calName)}`,
    `X-WR-TIMEZONE:${TZID}`,
    `X-WR-COPYRIGHT:${escapeText(LICENSE_SCOPE)}`,
    ...VTIMEZONE,
  ];
  for (const entity of events) {
    if (entity.entitaet !== "aktivitaet") {
      continue;
    }
    const eventLines = vevent(entity);
    if (eventLines) {
      lines.push(...eventLines);
    }
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join(CRLF)}${CRLF}`;
}

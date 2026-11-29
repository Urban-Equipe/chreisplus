import { stringField } from "../detail/accessors";
import { publicQuelleHref } from "../detail/quelle-href";
import { indexById, resolveRef } from "../detail/related";
import { organisationPlace } from "../geo/organisation";
import type { JoinedEntity } from "../types";
import { seriesShape } from "../zeit/occurrences";
import { ISO_DATETIME_WITH_OFFSET } from "../zeit/parse-instant";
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
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("\r\n", "\n")
    .replaceAll("\n", "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");
}

function titelDe(entity: JoinedEntity): string {
  const titel = entity.titel;
  if (
    titel !== null &&
    typeof titel === "object" &&
    "de" in titel &&
    typeof titel.de === "string"
  ) {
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
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}${get("month")}${get("day")}T${hour}${get("minute")}${get("second")}`;
}

function utcStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "19700101T000000Z";
  }
  return date
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");
}

function locationText(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string | null {
  const treffpunkt = resolveRef(entity.treffpunkt_id, byId);
  if (treffpunkt !== null && treffpunkt.entitaet === "treffpunkt") {
    const adresse = stringField(treffpunkt, "adresse");
    if (adresse !== null) {
      return adresse;
    }
    const title = titelDe(treffpunkt);
    return title.length > 0 ? title : null;
  }
  const own = stringField(entity, "adresse");
  if (own !== null) {
    return own;
  }
  const viaOrg = organisationPlace(entity, byId);
  if (viaOrg?.adresse !== null && viaOrg?.adresse !== undefined) {
    return viaOrg.adresse;
  }
  return null;
}

function vevent(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string[] | null {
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
  // Daily hours read from a multi-day span go out as the first day plus a DAILY rule, so a
  // calendar shows 08:00–17:00 on each day instead of one block across every night.
  const shape = seriesShape(entity);
  const endeIso = shape?.implied
    ? (shape.firstEnde?.toISOString() ?? null)
    : typeof entity.ende === "string"
      ? entity.ende
      : null;
  if (endeIso !== null) {
    const ende = zurichWall(endeIso);
    if (ende) {
      lines.push(`DTEND;TZID=${TZID}:${ende}`);
    }
  }
  if (shape !== null) {
    lines.push(`RRULE:${shape.rule}`);
  }
  lines.push(`SUMMARY:${escapeText(titelDe(entity))}`);
  const location = locationText(entity, byId);
  if (location !== null) {
    lines.push(`LOCATION:${escapeText(location)}`);
  }
  const quelleHref = publicQuelleHref(entity, byId);
  if (quelleHref !== null) {
    lines.push(`URL:${quelleHref}`);
  }
  lines.push("END:VEVENT");
  return lines;
}

export function buildCalendarIcs(
  events: JoinedEntity[],
  calName: string,
  byId: Map<string, JoinedEntity> = indexById(events),
): string {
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
    const eventLines = vevent(entity, byId);
    if (eventLines) {
      lines.push(...eventLines);
    }
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join(CRLF)}${CRLF}`;
}

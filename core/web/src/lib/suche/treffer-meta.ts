/**
 * The facts a search hit shows under its title, sent to Pagefind as
 * `data-pagefind-meta` on each detail page (and on the dev index pages), so
 * the result list does not have to dig them out of the excerpt.
 */
import { stringField, titelDe } from "../detail/accessors";
import { formatWallDate } from "../detail/format";
import { resolveRef } from "../detail/related";
import { stripDate, wiederholungText } from "../detail/strip-date";
import { treffpunktArt } from "../detail/treffpunkt-art";
import { organisationPlace, resolveOrganisation } from "../geo/organisation";
import { ressourceHref, shortlink } from "../ressource/link";
import type { JoinedEntity } from "../types";
import { seriesEnd } from "../zeit/occurrences";

export type SucheMeta = Record<string, string>;

/** `29.11.2026` → `2026-11-29`, the day as written in the data. */
function wallDayIso(iso: string): string | null {
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/u.exec(formatWallDate(iso));
  if (match === null) return null;
  const [, day, month, year] = match;
  return `${year}-${month}-${day}`;
}

const WEEKDAY_SHORT = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"] as const;

/** `2026-12-15` → `Di 15.12.2026`, the same form as the detail strip. */
function dayLabel(dayIso: string): string {
  const [year, month, day] = dayIso.split("-");
  const weekday =
    WEEKDAY_SHORT[
      new Date(
        Date.UTC(Number(year), Number(month) - 1, Number(day), 12),
      ).getUTCDay()
    ];
  return `${weekday} ${day}.${month}.${year}`;
}

function kreisOf(entity: JoinedEntity): string | null {
  const kreis = entity.kreis;
  return typeof kreis === "number" && Number.isFinite(kreis)
    ? String(kreis)
    : null;
}

function put(meta: SucheMeta, key: string, value: string | null): void {
  if (value !== null && value.trim() !== "") meta[key] = value.trim();
}

function aktivitaetMeta(
  meta: SucheMeta,
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): void {
  const start = stringField(entity, "start");
  const ende = stringField(entity, "ende");
  const when = stripDate(start, ende);
  if (when !== null) {
    put(
      meta,
      "datum",
      when.endDate === null ? when.date : `${when.date} – ${when.endDate}`,
    );
    const zeit =
      when.startTime !== "" && when.endTime !== ""
        ? `${when.startTime}–${when.endTime}`
        : when.startTime !== ""
          ? when.startTime
          : when.endTime !== ""
            ? `bis ${when.endTime}`
            : null;
    // A multi-day range shows its days; the clock would read as daily.
    if (when.endDate === null) put(meta, "zeit", zeit);
    put(meta, "tag", wallDayIso(when.dateIso));
    const serie = seriesEnd(entity);
    if (serie === null) {
      put(meta, "bis", wallDayIso(when.endIso ?? when.dateIso));
    } else {
      // An RRULE series lasts until its last occurrence, or for good.
      meta.serie = "1";
      put(meta, "bis", serie.lastDay);
      put(
        meta,
        "bis_datum",
        serie.lastDay === null ? null : dayLabel(serie.lastDay),
      );
    }
  }
  put(
    meta,
    "wiederholung",
    wiederholungText(stringField(entity, "wiederholung")),
  );

  const place = resolveRef(entity.treffpunkt_id, byId);
  const treffpunkt = place?.entitaet === "treffpunkt" ? place : null;
  const org = resolveOrganisation(entity, byId);
  put(
    meta,
    "ort",
    treffpunkt !== null
      ? titelDe(treffpunkt)
      : org !== null
        ? stringField(org, "name")
        : null,
  );
  put(
    meta,
    "quartier",
    stringField(entity, "quartier") ??
      (treffpunkt === null ? null : stringField(treffpunkt, "quartier")) ??
      organisationPlace(entity, byId)?.quartier ??
      null,
  );
}

/** Title and facts for one Treffpunkt, Aktivität or Ressource. */
export function sucheMeta(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): SucheMeta {
  const meta: SucheMeta = { title: titelDe(entity) };
  if (entity.entitaet === "aktivitaet") {
    aktivitaetMeta(meta, entity, byId);
  } else if (entity.entitaet === "treffpunkt") {
    const art = treffpunktArt(entity);
    // The generic label only repeats the group heading.
    if (art.key !== "treffpunkt") put(meta, "art", art.label);
    put(meta, "quartier", stringField(entity, "quartier"));
    put(meta, "kreis", kreisOf(entity));
  } else if (entity.entitaet === "ressource") {
    const href = ressourceHref(entity, byId);
    if (href !== null) {
      put(meta, "ziel", href);
      put(meta, "host", shortlink(href));
    }
  }
  return meta;
}

/**
 * Pure model of the Ort-Karte (DESIGN.md, «Map selection»): sort, head, count
 * line and footer link of a stack of pins at one place. No DOM.
 */
import { filterPagePath } from "../filter/paths";
import { LIST_TYPES, type ListType } from "../liste/constants";
import type { MapWann, OrtKopf } from "./features";

export type StapelEintrag = {
  id: string;
  titel: string;
  href: string;
  entitaet: ListType;
  ort: string;
  wann?: MapWann;
  /** Only on head-less (geo:) places; a head carries both itself. */
  adresse?: string | null;
  quartier?: string | null;
};

export type OrtKarteModel = {
  titel: string;
  adresse: string | null;
  quartier: string | null;
  anzahl: number;
  zaehlzeile: string;
  zeilen: StapelEintrag[];
  fuss: { label: string; href: string };
};

const LIST_TYPE_SET = new Set<string>(LIST_TYPES);

function compareTitel(a: StapelEintrag, b: StapelEintrag): number {
  return a.titel.localeCompare(b.titel, "de");
}

/** Rank 0: dated, 1: undated, 2: the Treffpunkt itself. */
function rank(e: StapelEintrag): number {
  if (e.wann !== undefined) return 0;
  return e.entitaet === "treffpunkt" ? 2 : 1;
}

/** Ascending by `wann.start`; undated rows follow, the Treffpunkt last, each by titel. */
export function sortStapel(
  eintraege: readonly StapelEintrag[],
): StapelEintrag[] {
  return [...eintraege].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank !== 0) return byRank;
    if (a.wann !== undefined && b.wann !== undefined) {
      const byStart =
        new Date(a.wann.start).getTime() - new Date(b.wann.start).getTime();
      if (byStart !== 0) return byStart;
    }
    return compareTitel(a, b);
  });
}

function sharedType(eintraege: readonly StapelEintrag[]): ListType | null {
  const first = eintraege[0];
  if (first === undefined) return null;
  return eintraege.every((e) => e.entitaet === first.entitaet)
    ? first.entitaet
    : null;
}

/** Rows of one type go to that type's list; a mix goes to Aktivitäten if there is one. */
function fussTyp(eintraege: readonly StapelEintrag[]): ListType {
  const shared = sharedType(eintraege);
  if (shared !== null) return shared;
  if (eintraege.some((e) => e.entitaet === "aktivitaet")) return "aktivitaet";
  return eintraege.some((e) => e.entitaet === "ressource")
    ? "ressource"
    : "treffpunkt";
}

/**
 * The Quartier slug is the one stored on the Quartier row (`quartierSlugs`:
 * display name to slug). A name that is not in the table gets no Quartier
 * filter, since its page was never built.
 */
export function ortFussHref(args: {
  kopf: OrtKopf | null;
  eintraege: readonly StapelEintrag[];
  quartierSlugs: Readonly<Record<string, string>>;
  base: string;
}): string {
  if (args.kopf !== null) return args.kopf.href;
  const name = args.eintraege.find(
    (e) => typeof e.quartier === "string" && e.quartier.length > 0,
  )?.quartier;
  const slug =
    name && Object.hasOwn(args.quartierSlugs, name)
      ? (args.quartierSlugs[name] ?? null)
      : null;
  return filterPagePath(
    {
      typ: fussTyp(args.eintraege),
      kategorien: [],
      quartier: slug,
      kreis: null,
      zeit: null,
      page: 1,
    },
    args.base,
  );
}

/** The rows the count line and the footer talk about: Aktivitäten, else everything but the head. */
function gezaehlt(eintraege: readonly StapelEintrag[]): StapelEintrag[] {
  const aktivitaeten = eintraege.filter((e) => e.entitaet === "aktivitaet");
  if (aktivitaeten.length > 0) return aktivitaeten;
  const ohneKopf = eintraege.filter((e) => e.entitaet !== "treffpunkt");
  return ohneKopf.length > 0 ? ohneKopf : [...eintraege];
}

function zaehlzeile(gezaehlte: readonly StapelEintrag[]): string {
  return `${gezaehlte.length} Aktivitäten an diesem Ort`;
}

/**
 * A place without a Treffpunkt head stores «Name, Street, PLZ City» in one
 * field. Three or more comma parts become the name plus one address line.
 * One comma stays the address itself («Bachstrasse 7, 8038 Zürich»).
 */
function headFromAddress(adresse: string | null): {
  titel: string;
  adresse: string | null;
} {
  if (adresse === null) return { titel: "Gleicher Ort", adresse: null };
  const parts = adresse
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length >= 3) {
    return { titel: parts[0] ?? adresse, adresse: parts.slice(1).join(", ") };
  }
  return { titel: adresse, adresse: null };
}

export function ortKarteModel(args: {
  ort: string;
  eintraege: readonly StapelEintrag[];
  koepfe: Readonly<Record<string, OrtKopf>>;
  quartierSlugs: Readonly<Record<string, string>>;
  base: string;
}): OrtKarteModel {
  const zeilen = sortStapel(args.eintraege);
  const kopf =
    args.koepfe[args.ort] ??
    zeilen.map((e) => args.koepfe[e.ort]).find((k) => k !== undefined) ??
    null;
  const gezaehlte = gezaehlt(zeilen);
  const anzahl = gezaehlte.length;
  const first = zeilen[0];
  const ersteAdresse =
    typeof first?.adresse === "string" && first.adresse.length > 0
      ? first.adresse
      : null;
  const ohneKopf = headFromAddress(ersteAdresse);
  const titel = kopf?.titel ?? ohneKopf.titel;
  const quartier =
    kopf !== null
      ? kopf.quartier
      : (zeilen.find((e) => typeof e.quartier === "string" && e.quartier)
          ?.quartier ?? null);
  return {
    titel,
    adresse: kopf?.adresse ?? ohneKopf.adresse,
    quartier,
    anzahl,
    zaehlzeile: zaehlzeile(gezaehlte),
    zeilen,
    fuss: {
      label: `Alle ${anzahl} im ${titel}`,
      href: ortFussHref({
        kopf,
        eintraege: zeilen,
        quartierSlugs: args.quartierSlugs,
        base: args.base,
      }),
    },
  };
}

type FeatureLike = { properties?: Record<string, unknown> | null };

function str(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function wannOf(value: unknown): MapWann | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const { tag, zeit, start } = value as Record<string, unknown>;
  return typeof tag === "string" &&
    typeof zeit === "string" &&
    typeof start === "string"
    ? { tag, zeit, start }
    : undefined;
}

/** Map features (or rendered features) to rows; ones without id, titel, href or type are skipped. */
export function stapelEintraege(
  features: readonly FeatureLike[],
): StapelEintrag[] {
  return features.flatMap((feature) => {
    const p = feature.properties;
    if (p === null || p === undefined) return [];
    const id = str(p.id);
    const titel = str(p.titel);
    const href = str(p.href);
    const entitaet = str(p.entitaet);
    if (
      id === null ||
      titel === null ||
      href === null ||
      entitaet === null ||
      !LIST_TYPE_SET.has(entitaet)
    ) {
      return [];
    }
    const wann = wannOf(p.wann);
    return [
      {
        id,
        titel,
        href,
        entitaet: entitaet as ListType,
        ort: str(p.ort) ?? "",
        ...(wann === undefined ? {} : { wann }),
        adresse: str(p.adresse),
        quartier: str(p.quartier),
      },
    ];
  });
}

type PointFeature = {
  geometry?: { type?: string; coordinates?: unknown } | null;
  properties?: Record<string, unknown> | null;
};

/** Pins at one location differ by float noise after clustering, so compare at 1e-6 degrees. */
const SPOT_TOLERANCE = 1e-6;

export function gleicherOrt(
  a: readonly number[],
  b: readonly number[],
): boolean {
  return (
    Math.abs((a[0] ?? Number.NaN) - (b[0] ?? Number.NaN)) < SPOT_TOLERANCE &&
    Math.abs((a[1] ?? Number.NaN) - (b[1] ?? Number.NaN)) < SPOT_TOLERANCE
  );
}

/** Every feature, of any type, at the given location. */
export function stapelBei<F extends PointFeature>(
  features: readonly F[],
  coordinates: readonly number[],
): F[] {
  return features.filter(
    (f) =>
      f.geometry?.type === "Point" &&
      Array.isArray(f.geometry.coordinates) &&
      gleicherOrt(f.geometry.coordinates as number[], coordinates),
  );
}

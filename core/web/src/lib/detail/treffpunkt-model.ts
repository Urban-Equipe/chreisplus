import type {
  JoinedEntity,
  Kontakt,
  Merkmal,
  MerkmalGruppe,
  Oeffnungszeit,
  Wochentag,
} from "../types";

export type TreffpunktLink = { href: string; label: string };

export type TelefonEntry =
  | ({ kind: "link" } & TreffpunktLink)
  | { kind: "text"; text: string };

export type TreffpunktDetailModel = {
  kontakt: {
    website: TreffpunktLink | null;
    email: TreffpunktLink | null;
    telefone: TelefonEntry[];
  } | null;
  oeffnungszeiten: {
    label: string;
    tage: { label: string; value: string }[];
  }[];
  merkmale: Record<MerkmalGruppe, { label: string; values: string[] }[]>;
};

export type MerkmalValuePart =
  | { kind: "text"; text: string }
  | { kind: "link"; href: string; label: string };

const WOCHENTAGE: readonly Wochentag[] = [
  "montag",
  "dienstag",
  "mittwoch",
  "donnerstag",
  "freitag",
  "samstag",
  "sonntag",
];

const WOCHENTAG_LABEL: Record<Wochentag, string> = {
  montag: "Montag",
  dienstag: "Dienstag",
  mittwoch: "Mittwoch",
  donnerstag: "Donnerstag",
  freitag: "Freitag",
  samstag: "Samstag",
  sonntag: "Sonntag",
};

const MERKMAL_GRUPPEN: readonly MerkmalGruppe[] = [
  "ausstattung",
  "zielgruppe",
  "zugaenglichkeit",
  "hinweis",
];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const EMBEDDED_URL_PATTERN = /(?:https?:\/\/|www\.)[^\s<>"']+/giu;
const TRAILING_URL_PUNCTUATION = /[),.;:!?]+$/u;
const SCHEMELESS_HOST =
  /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+(?:[/:?#]|$)/iu;
const TEL_PROSE = /[a-zA-ZäöüÄÖÜ]/u;
const TEL_MULTI = /[/;]/u;
const MIN_TEL_DIGITS = 6;
const MAX_TEL_DIGITS = 15;

function trimEmbeddedUrl(raw: string): string {
  return raw.replace(TRAILING_URL_PUNCTUATION, "");
}

function nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function labelDe(record: unknown): string | null {
  if (record === null || typeof record !== "object" || Array.isArray(record)) {
    return null;
  }
  return nonEmptyString((record as Record<string, unknown>).de);
}

export function externalLinkLabel(href: string): string {
  const url = new URL(href);
  const host = url.hostname;
  let path = url.pathname;
  if (path.length > 1 && path.endsWith("/")) {
    path = path.slice(0, -1);
  }
  const query = url.search.length > 0 ? url.search : "";
  if ((path === "" || path === "/") && query === "") {
    return host;
  }
  const pathPart = path === "/" ? "" : path;
  return `${host}${pathPart}${query}`;
}

export function normalizeWebsiteInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\//iu.test(trimmed)) {
    return trimmed;
  }
  if (/^www\./iu.test(trimmed)) {
    return `https://${trimmed}`;
  }
  if (SCHEMELESS_HOST.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

function tryParseHttpUrl(candidate: string): TreffpunktLink | null {
  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return null;
    }
    return { href: url.toString(), label: externalLinkLabel(url.toString()) };
  } catch {
    return null;
  }
}

function normalizeMerkmalUrlInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^https?:\/\//iu.test(trimmed)) {
    return trimmed;
  }
  if (/^www\./iu.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return null;
}

function safeKontaktWebsite(raw: string): TreffpunktLink | null {
  const normalized = normalizeWebsiteInput(raw);
  if (normalized === null) {
    return null;
  }
  return tryParseHttpUrl(normalized);
}

function safeMerkmalUrl(raw: string): TreffpunktLink | null {
  const normalized = normalizeMerkmalUrlInput(raw);
  if (normalized === null) {
    return null;
  }
  return tryParseHttpUrl(normalized);
}

function safeEmail(raw: string): TreffpunktLink | null {
  const trimmed = raw.trim();
  if (!EMAIL_PATTERN.test(trimmed)) {
    return null;
  }
  return { href: `mailto:${trimmed}`, label: trimmed };
}

export function safeTelefon(raw: string): TreffpunktLink | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (TEL_PROSE.test(trimmed)) {
    return null;
  }
  if (TEL_MULTI.test(trimmed)) {
    return null;
  }
  if ((trimmed.match(/\+/g)?.length ?? 0) > 1) {
    return null;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < MIN_TEL_DIGITS || digits.length > MAX_TEL_DIGITS) {
    return null;
  }
  const href = trimmed.startsWith("+") ? `tel:+${digits}` : `tel:${digits}`;
  return { href, label: trimmed };
}

function parseTelefonEntry(raw: string): TelefonEntry {
  const link = safeTelefon(raw);
  if (link !== null) {
    return { kind: "link", ...link };
  }
  return { kind: "text", text: raw };
}

function parseKontakt(raw: unknown): TreffpunktDetailModel["kontakt"] {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const source = raw as Kontakt;
  const websiteRaw = nonEmptyString(source.website);
  const emailRaw = nonEmptyString(source.email);
  const website = websiteRaw === null ? null : safeKontaktWebsite(websiteRaw);
  const email = emailRaw === null ? null : safeEmail(emailRaw);
  const telefone: TelefonEntry[] = [];
  if (Array.isArray(source.telefonnummern)) {
    for (const entry of source.telefonnummern) {
      const telRaw = nonEmptyString(entry);
      if (telRaw === null) {
        continue;
      }
      telefone.push(parseTelefonEntry(telRaw));
    }
  }
  if (website === null && email === null && telefone.length === 0) {
    return null;
  }
  return { website, email, telefone };
}

function parseOeffnungszeiten(
  raw: unknown,
): TreffpunktDetailModel["oeffnungszeiten"] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const schedules: TreffpunktDetailModel["oeffnungszeiten"] = [];
  for (const item of raw) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const source = item as Oeffnungszeit;
    const label = labelDe(source.bezeichnung);
    if (label === null) {
      continue;
    }
    const wochentage =
      source.wochentage !== null &&
      typeof source.wochentage === "object" &&
      !Array.isArray(source.wochentage)
        ? source.wochentage
        : {};
    const tage: { label: string; value: string }[] = [];
    for (const day of WOCHENTAGE) {
      const value = nonEmptyString(wochentage[day]);
      if (value === null) {
        continue;
      }
      tage.push({ label: WOCHENTAG_LABEL[day], value });
    }
    if (tage.length > 0) {
      schedules.push({ label, tage });
    }
  }
  return schedules;
}

function emptyMerkmale(): TreffpunktDetailModel["merkmale"] {
  return {
    ausstattung: [],
    zielgruppe: [],
    zugaenglichkeit: [],
    hinweis: [],
  };
}

function parseMerkmale(raw: unknown): TreffpunktDetailModel["merkmale"] {
  const grouped = emptyMerkmale();
  if (!Array.isArray(raw)) {
    return grouped;
  }
  for (const item of raw) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const source = item as Merkmal;
    if (!MERKMAL_GRUPPEN.includes(source.gruppe)) {
      continue;
    }
    const label = labelDe(source.bezeichnung);
    // Open-data treffpunkte ship a ZVV deep link under this label.
    if (label === null || label === "Anreise (ZVV)") {
      continue;
    }
    const values = Array.isArray(source.werte)
      ? source.werte
          .map((value) => nonEmptyString(value))
          .filter((value): value is string => value !== null)
      : [];
    if (values.length === 0) {
      continue;
    }
    grouped[source.gruppe].push({ label, values });
  }
  return grouped;
}

function merkmaleHasContent(
  merkmale: TreffpunktDetailModel["merkmale"],
): boolean {
  return MERKMAL_GRUPPEN.some((gruppe) => merkmale[gruppe].length > 0);
}

function isPureUrl(trimmed: string): boolean {
  return normalizeMerkmalUrlInput(trimmed) !== null && !/\s/u.test(trimmed);
}

export function formatMerkmalValueParts(value: string): MerkmalValuePart[] {
  const trimmed = value.trim();
  if (isPureUrl(trimmed)) {
    const whole = safeMerkmalUrl(trimmed);
    if (whole !== null) {
      return [{ kind: "link", href: whole.href, label: whole.label }];
    }
  }

  const parts: MerkmalValuePart[] = [];
  let lastIndex = 0;
  for (const match of trimmed.matchAll(EMBEDDED_URL_PATTERN)) {
    const start = match.index ?? 0;
    const rawUrl = match[0];
    const url = trimEmbeddedUrl(rawUrl);
    const trailing = rawUrl.slice(url.length);
    if (start > lastIndex) {
      parts.push({ kind: "text", text: trimmed.slice(lastIndex, start) });
    }
    const link = safeMerkmalUrl(url);
    if (link === null) {
      parts.push({ kind: "text", text: rawUrl });
    } else {
      parts.push({ kind: "link", href: link.href, label: link.label });
      if (trailing.length > 0) {
        parts.push({ kind: "text", text: trailing });
      }
    }
    lastIndex = start + rawUrl.length;
  }
  if (parts.length === 0) {
    return [{ kind: "text", text: trimmed }];
  }
  if (lastIndex < trimmed.length) {
    parts.push({ kind: "text", text: trimmed.slice(lastIndex) });
  }
  return parts;
}

export function treffpunktDetails(
  entity: JoinedEntity,
): TreffpunktDetailModel | null {
  const kontakt = parseKontakt(entity.kontakt);
  const oeffnungszeiten = parseOeffnungszeiten(entity.oeffnungszeiten);
  const merkmale = parseMerkmale(entity.merkmale);
  if (
    kontakt === null &&
    oeffnungszeiten.length === 0 &&
    !merkmaleHasContent(merkmale)
  ) {
    return null;
  }
  return { kontakt, oeffnungszeiten, merkmale };
}

export function merkmaleForSection(
  model: TreffpunktDetailModel,
  section: "zugaenglichkeit" | "ausstattung-und-angebote",
): { label: string; values: string[] }[] {
  if (section === "zugaenglichkeit") {
    return model.merkmale.zugaenglichkeit;
  }
  return [
    ...model.merkmale.ausstattung,
    ...model.merkmale.zielgruppe,
    ...model.merkmale.hinweis,
  ];
}

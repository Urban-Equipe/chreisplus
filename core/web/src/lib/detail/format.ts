const ISO_PREFIX = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/;

export const BESCHREIBUNG_MAX = 160;

const ELLIPSIS = "…";

/** Breakable whitespace only — NBSP and other `\s` chars are not word boundaries. */
function isBreakableWhitespace(cluster: string): boolean {
  return (
    cluster === " " ||
    cluster === "\t" ||
    cluster === "\n" ||
    cluster === "\r" ||
    cluster === "\f" ||
    cluster === "\v"
  );
}

function graphemeClusters(text: string): string[] {
  const segmenter = new Intl.Segmenter("de", { granularity: "grapheme" });
  return [...segmenter.segment(text)].map((part) => part.segment);
}

export function capBeschreibung(text: string): string {
  const clusters = graphemeClusters(text);
  if (clusters.length <= BESCHREIBUNG_MAX) {
    return text;
  }

  const contentLimit = BESCHREIBUNG_MAX - 1;
  const minBoundary = Math.ceil(contentLimit / 2);
  let cutAt = -1;

  for (let index = contentLimit - 1; index >= minBoundary; index -= 1) {
    if (isBreakableWhitespace(clusters[index] ?? "")) {
      cutAt = index;
      break;
    }
  }

  if (cutAt >= minBoundary) {
    while (cutAt > 0 && isBreakableWhitespace(clusters[cutAt - 1] ?? "")) {
      cutAt -= 1;
    }
    return `${clusters.slice(0, cutAt).join("")}${ELLIPSIS}`;
  }

  return `${clusters.slice(0, contentLimit).join("")}${ELLIPSIS}`;
}

const BULLET_LINE = /^\s*[-•]\s*/;
const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/g;
const PLACE_COUNTRY = new Set([
  "switzerland",
  "schweiz",
  "suisse",
  "svizzera",
  "ch",
]);

export type ProsePart =
  | { kind: "text"; text: string }
  | { kind: "link"; href: string; text: string };

export type BeschreibungBlock =
  | { kind: "p"; parts: ProsePart[] }
  | { kind: "ul"; items: ProsePart[][] };

function proseParts(text: string): ProsePart[] {
  const parts: ProsePart[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const raw = match[0];
    const index = match.index ?? 0;
    const href = raw.replace(/[),.;:!?]+$/g, "");
    const trail = raw.slice(href.length);
    if (index > last) {
      parts.push({ kind: "text", text: text.slice(last, index) });
    }
    if (href.length > 0) {
      parts.push({ kind: "link", href, text: quelleLinkText(href) });
    }
    if (trail.length > 0) {
      parts.push({ kind: "text", text: trail });
    }
    last = index + raw.length;
  }
  if (last < text.length) {
    parts.push({ kind: "text", text: text.slice(last) });
  }
  if (parts.length === 0) {
    parts.push({ kind: "text", text });
  }
  return parts;
}

/** Turn hyphen lines into a list and bare URLs into hostname links. */
export function beschreibungBlocks(text: string): BeschreibungBlock[] {
  const blocks: BeschreibungBlock[] = [];
  let list: ProsePart[][] | null = null;
  const flushList = () => {
    if (list !== null && list.length > 0) {
      blocks.push({ kind: "ul", items: list });
    }
    list = null;
  };

  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const plain = line.trim().replace(/^>\s?/, "");
    if (plain === "") {
      flushList();
      continue;
    }
    if (BULLET_LINE.test(plain)) {
      const item = plain.replace(BULLET_LINE, "").trim();
      if (item === "") {
        continue;
      }
      list ??= [];
      list.push(proseParts(item));
      continue;
    }
    flushList();
    blocks.push({ kind: "p", parts: proseParts(plain) });
  }
  flushList();
  return blocks;
}

/** A digit-free adresse is a place name. A house number stays under the Ort heading. */
export function activityAddressHeading(
  adresse: string | null,
  quartier: string | null,
): { title: string; line: string } {
  const cleaned = cleanFreeAddress(adresse);
  const parts = cleaned
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  // "Wilder Mann, Freiestrasse 221, 8032 Zürich": the parts before the first
  // street or postcode name the place, the rest is the address.
  const firstStreet = parts.findIndex(looksLikeStreet);
  const nameParts = parts.slice(0, firstStreet === -1 ? 1 : firstStreet);
  const rest = parts.slice(nameParts.length).join(", ");
  if (nameParts.length > 0 && !nameParts.some((part) => /\d/.test(part))) {
    const title = nameParts
      .filter(
        (part, index) =>
          nameParts.findIndex((p) => p.toLowerCase() === part.toLowerCase()) ===
          index,
      )
      .join(", ");
    return {
      title,
      line: formatSwissPlace(rest === "" ? null : rest, quartier),
    };
  }
  return {
    title: "Ort",
    line: formatSwissPlace(cleaned === "" ? null : cleaned, quartier),
  };
}

/** Drop scraper notes and a leading label ("Treffpunkt:", "Start:") from a free-text address. */
function cleanFreeAddress(adresse: string | null): string {
  return (adresse ?? "")
    .replace(/\(weitere Daten vorhanden\)/gi, "")
    .replace(/^\s*(?:Treffpunkt|Start|Ort|Adresse|Wo)\s*:\s*/i, "")
    .trim();
}

const STREET_SUFFIX = /(?:strasse|str\.|gasse|weg|allee|quai|rain|steig)$/i;

function looksLikeStreet(part: string): boolean {
  return /\d/.test(part) || STREET_SUFFIX.test(part);
}

/** Drop a trailing country and a repeated city, and join a Swiss postcode to its town. */
export function formatSwissPlace(
  adresse: string | null,
  quartier: string | null,
): string {
  const raw = [adresse, quartier]
    .filter((part): part is string => part !== null && part.trim() !== "")
    .join(", ");
  const tokens: string[] = [];
  for (const token of raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "")) {
    if (PLACE_COUNTRY.has(token.toLowerCase())) {
      continue;
    }
    if (tokens.some((seen) => seen.toLowerCase() === token.toLowerCase())) {
      continue;
    }
    tokens.push(token);
  }

  const merged: string[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index] ?? "";
    const next = tokens[index + 1];
    if (/^\d{4}$/.test(token) && next !== undefined && !/^\d{4}$/.test(next)) {
      merged.push(`${token} ${next}`);
      index += 1;
      continue;
    }
    if (next !== undefined && /^\d{4}$/.test(next) && !/\d/.test(token)) {
      merged.push(`${next} ${token}`);
      index += 1;
      continue;
    }
    merged.push(token);
  }
  return merged.join(", ");
}

export function quelleLinkText(sourceUrl: string): string {
  try {
    const hostname = new URL(sourceUrl).hostname;
    return hostname === "" ? sourceUrl : hostname;
  } catch {
    return sourceUrl;
  }
}

function isPublicHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const path = parsed.pathname.toLowerCase();
    if (path.endsWith(".ics") || path.includes("ical.php")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function provenanceQuelleLinks(entity: {
  quellen?: unknown;
  source_url?: unknown;
}): { href: string; text: string }[] {
  const rows: string[] = [];
  const quellen = entity.quellen;
  if (Array.isArray(quellen) && quellen.length >= 2) {
    for (const item of quellen) {
      if (
        item !== null &&
        typeof item === "object" &&
        "source_url" in item &&
        typeof item.source_url === "string" &&
        isPublicHttpUrl(item.source_url)
      ) {
        rows.push(item.source_url);
      }
    }
  } else if (
    typeof entity.source_url === "string" &&
    isPublicHttpUrl(entity.source_url)
  ) {
    rows.push(entity.source_url);
  }
  const seen = new Set<string>();
  const out: { href: string; text: string }[] = [];
  for (const href of rows) {
    if (seen.has(href)) {
      continue;
    }
    seen.add(href);
    out.push({ href, text: quelleLinkText(href) });
  }
  return out;
}

function parseLocalComponents(iso: string): {
  year: string;
  month: string;
  day: string;
  hour?: string;
  minute?: string;
} | null {
  const match = ISO_PREFIX.exec(iso);
  if (!match) {
    return null;
  }
  const [, year, month, day, hour, minute] = match;
  return { year, month, day, hour, minute };
}

export function formatStandVisible(lastSeen: string | null): string {
  if (lastSeen === null) {
    return "Stand unbekannt";
  }
  const parts = parseLocalComponents(lastSeen);
  if (!parts) {
    return "Stand unbekannt";
  }
  return `${parts.day}.${parts.month}.${parts.year}`;
}

export function formatWallClock(iso: string): string {
  const parts = parseLocalComponents(iso);
  if (!parts) {
    return "";
  }
  if (parts.hour === undefined || parts.minute === undefined) {
    return `${parts.day}.${parts.month}.${parts.year}`;
  }
  return `${parts.day}.${parts.month}.${parts.year} ${parts.hour}:${parts.minute}`;
}

export function formatWallDate(iso: string): string {
  const parts = parseLocalComponents(iso);
  if (!parts) {
    return "";
  }
  return `${parts.day}.${parts.month}.${parts.year}`;
}

const wallDateLongFmt = new Intl.DateTimeFormat("de-CH", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function wallNoon(iso: string): Date | null {
  const parts = parseLocalComponents(iso);
  if (!parts) {
    return null;
  }
  return new Date(
    Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      12,
    ),
  );
}

const wallDateMediumFmt = new Intl.DateTimeFormat("de-CH", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

export function formatWallDateLong(iso: string): string {
  const noon = wallNoon(iso);
  return noon === null ? "" : wallDateLongFmt.format(noon);
}

/** Day, month name, and year. Used in the document title, not the H1. */
export function formatWallDateMedium(iso: string): string {
  const noon = wallNoon(iso);
  return noon === null ? "" : wallDateMediumFmt.format(noon);
}

export function formatWallTime(iso: string): string {
  const parts = parseLocalComponents(iso);
  if (!parts || parts.hour === undefined || parts.minute === undefined) {
    return "";
  }
  return `${parts.hour}:${parts.minute}`;
}

/** Host for "Weitere Infos auf {host}": the hostname without a leading www. */
export function sourceHost(sourceUrl: string): string | null {
  try {
    const hostname = new URL(sourceUrl).hostname;
    return hostname === "" ? null : hostname.replace(/^www\./u, "");
  } catch {
    return null;
  }
}

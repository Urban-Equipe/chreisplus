import { capBeschreibung, formatWallDateMedium } from "./format";

const SITE_NAME = "Chreis+";
const TITLE_SUFFIX = ` – ${SITE_NAME}`;
const TITLE_PREFIX = `${SITE_NAME} – `;

const TYPE_LABEL = {
  aktivitaet: "Aktivität",
  treffpunkt: "Treffpunkt",
  ressource: "Ressource",
} as const;

export function activityHeadTitle(
  name: string,
  startIso: string | null,
): string {
  if (startIso === null || startIso === "") {
    return name;
  }
  const date = formatWallDateMedium(startIso);
  if (date === "") {
    return name;
  }
  return `${name}, ${date}`;
}

export function documentTitle(title: string): string {
  if (
    title === SITE_NAME ||
    title.endsWith(TITLE_SUFFIX) ||
    title.startsWith(TITLE_PREFIX)
  ) {
    return title;
  }
  return `${title}${TITLE_SUFFIX}`;
}

export function entityMetaDescription(input: {
  type: keyof typeof TYPE_LABEL;
  title: string;
  beschreibung: string | null;
  place: string | null;
}): string {
  const text = metaBeschreibung(input.beschreibung);
  if (text !== null) {
    return text;
  }
  const label = TYPE_LABEL[input.type];
  if (input.place !== null && input.place !== "") {
    return `${label} ${input.title} in ${input.place}.`;
  }
  return `${label} ${input.title}.`;
}

/**
 * One line of plain text for a meta description. Sources often repeat their
 * heading as the first line ("Offene Nacht" then "OFFENE NACHT IN …"); that
 * line goes, and line breaks become spaces.
 */
export function metaText(beschreibung: string): string {
  const lines = beschreibung
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "");
  const [first, second] = lines;
  if (first !== undefined && second !== undefined) {
    if (repeatsHeading(first, second)) lines.shift();
  }
  return lines.join(" ");
}

/** Longest first line still read as a heading rather than as prose. */
const HEADING_MAX = 60;

/**
 * Whether `first` is a heading that `second` repeats in full: short, without
 * sentence punctuation at its end, and followed in `second` by a word break.
 * "Kinder" before "Kinderbetreuung ab 3 Jahren" and "Herzlich willkommen."
 * before "Herzlich willkommen. Wir …" both stay.
 */
function repeatsHeading(first: string, second: string): boolean {
  const head = first.toLocaleLowerCase("de");
  const next = second.toLocaleLowerCase("de");
  // The same line twice, in any case, is always one too many.
  if (next === head) return true;
  if (first.length > HEADING_MAX || /[.!?:;,…]$/.test(first)) return false;
  if (!next.startsWith(head)) return false;
  return /[\s\p{P}]/u.test(next.charAt(head.length));
}

/** The written description as one capped line, or null when there is none. */
export function metaBeschreibung(beschreibung: string | null): string | null {
  const text = beschreibung === null ? "" : metaText(beschreibung);
  return text === "" ? null : capBeschreibung(text);
}

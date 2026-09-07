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

export function quelleLinkText(sourceUrl: string): string {
  try {
    const hostname = new URL(sourceUrl).hostname;
    return hostname === "" ? sourceUrl : hostname;
  } catch {
    return sourceUrl;
  }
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

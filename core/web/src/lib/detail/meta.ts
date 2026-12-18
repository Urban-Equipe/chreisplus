import { formatWallDateMedium } from "./format";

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
  if (input.beschreibung !== null) {
    return input.beschreibung;
  }
  const label = TYPE_LABEL[input.type];
  if (input.place !== null && input.place !== "") {
    return `${label} ${input.title} in ${input.place}.`;
  }
  return `${label} ${input.title}.`;
}

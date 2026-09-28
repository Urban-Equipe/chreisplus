import type { ThemeSnapshot } from "./types";
import { ENTITY_TYPE_KEYS } from "./types";

export function themeToCssVars(snapshot: ThemeSnapshot): string {
  const { brand, neutrals, types } = snapshot;
  const parts = [
    `--color-ink:${neutrals.ink}`,
    `--color-paper:${neutrals.paper}`,
    `--color-muted:${neutrals.muted}`,
    `--color-brand-logo:${brand.logoAccent}`,
  ];
  for (const typeKey of ENTITY_TYPE_KEYS) {
    const { fill, textOnPaper, markerFill, markerText, onFill } =
      types[typeKey];
    parts.push(`--color-type-${typeKey}:${fill}`);
    parts.push(`--color-type-${typeKey}-text:${textOnPaper}`);
    parts.push(`--color-type-${typeKey}-marker:${markerFill}`);
    parts.push(`--color-type-${typeKey}-marker-text:${markerText}`);
    parts.push(`--color-type-${typeKey}-on-fill:${onFill}`);
  }
  // Single focus-indicator colour for every surface; derived so it clears
  // WCAG 1.4.11 against paper in all four seasons.
  parts.push(`--focus-color:${types.aktivitaet.textOnPaper}`);
  return `:root{${parts.join(";")};}`;
}

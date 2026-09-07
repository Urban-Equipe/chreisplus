import { ENTITY_TYPE_KEYS } from "./types";
import type { ThemeSnapshot } from "./types";

export function themeToCssVars(snapshot: ThemeSnapshot): string {
  const { neutrals, types } = snapshot;
  const parts = [
    `--color-ink:${neutrals.ink}`,
    `--color-paper:${neutrals.paper}`,
    `--color-muted:${neutrals.muted}`,
  ];
  for (const typeKey of ENTITY_TYPE_KEYS) {
    const { fill, textOnPaper, markerFill, markerText } = types[typeKey];
    parts.push(`--color-type-${typeKey}:${fill}`);
    parts.push(`--color-type-${typeKey}-text:${textOnPaper}`);
    parts.push(`--color-type-${typeKey}-marker:${markerFill}`);
    parts.push(`--color-type-${typeKey}-marker-text:${markerText}`);
  }
  return `:root{${parts.join(";")};}`;
}

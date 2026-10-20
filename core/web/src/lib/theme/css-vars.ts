import { uiOnFill } from "./hex";
import type { ThemeSnapshot } from "./types";
import { ENTITY_TYPE_KEYS } from "./types";

export function themeToCssVars(snapshot: ThemeSnapshot): string {
  const { brand, neutrals, types } = snapshot;
  const parts = [
    `--color-ink:${neutrals.ink}`,
    `--color-paper:${neutrals.paper}`,
    `--color-muted:${neutrals.muted}`,
    `--color-brand-logo:${brand.logoAccent}`,
    `--color-brand-logo-on:${uiOnFill(brand.logoAccent, neutrals.ink, neutrals.paper)}`,
  ];
  for (const typeKey of ENTITY_TYPE_KEYS) {
    const { fill, textOnPaper, markerFill, markerText, onFill } =
      types[typeKey];
    parts.push(`--color-type-${typeKey}:${fill}`);
    parts.push(`--color-type-${typeKey}-text:${textOnPaper}`);
    parts.push(`--color-type-${typeKey}-marker:${markerFill}`);
    parts.push(`--color-type-${typeKey}-marker-text:${markerText}`);
    parts.push(`--color-type-${typeKey}-on-fill:${onFill}`);
    // Plus and smile on the logo face: ink until it drops below 3:1.
    parts.push(
      `--color-type-${typeKey}-ui:${uiOnFill(fill, neutrals.ink, neutrals.paper)}`,
    );
  }
  snapshot.season.forEach((color, index) => {
    const n = index + 1;
    parts.push(`--color-season-${n}:${color.fill}`);
    parts.push(`--color-season-${n}-on:${color.onFill}`);
    parts.push(`--color-season-${n}-text:${color.textOnPaper}`);
  });
  // Focus ring follows the active season's first colour, darkened until it
  // clears WCAG 1.4.11 against paper.
  parts.push(`--focus-color:${snapshot.season[0].textOnPaper}`);
  return `:root{${parts.join(";")};}`;
}

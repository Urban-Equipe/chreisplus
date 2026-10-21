import { contrastRatio } from "./contrast";
import { uiOnFill } from "./hex";
import type { ThemeSnapshot } from "./types";
import { ENTITY_TYPE_KEYS } from "./types";

/** Season slots 1–3, largest circle first: highest WCAG contrast against the type fill. */
export function seasonCircleSlots(
  typeFill: string,
  seasonFills: readonly string[],
): readonly [number, number, number] {
  const ranked = seasonFills
    .map((fill, index) => ({
      slot: index + 1,
      ratio: contrastRatio(fill, typeFill),
    }))
    .sort((a, b) => b.ratio - a.ratio || a.slot - b.slot);
  return [ranked[0]?.slot ?? 1, ranked[1]?.slot ?? 2, ranked[2]?.slot ?? 3];
}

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
    const [large, middle, small] = seasonCircleSlots(
      fill,
      snapshot.season.map((color) => color.fill),
    );
    parts.push(
      `--color-type-${typeKey}-circle-lg:var(--color-season-${large})`,
    );
    parts.push(
      `--color-type-${typeKey}-circle-md:var(--color-season-${middle})`,
    );
    parts.push(
      `--color-type-${typeKey}-circle-sm:var(--color-season-${small})`,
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

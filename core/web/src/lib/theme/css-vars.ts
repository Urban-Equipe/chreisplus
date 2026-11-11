import { contrastRatio } from "./contrast";
import type { EntityTypeKey, ThemeSnapshot } from "./types";
import { ENTITY_TYPE_KEYS } from "./types";

type CircleSource = { token: string; fill: string };

/** Largest circle first: highest WCAG contrast against the type fill. */
export function circleColorTokens(
  typeFill: string,
  sources: readonly CircleSource[],
): readonly [string, string, string] {
  const ranked = sources
    .map((source, index) => ({
      token: source.token,
      index,
      ratio: contrastRatio(source.fill, typeFill),
    }))
    .sort((a, b) => b.ratio - a.ratio || a.index - b.index);
  return [
    ranked[0]?.token ?? "--color-primary",
    ranked[1]?.token ?? "--color-primary",
    ranked[2]?.token ?? "--color-primary",
  ];
}

function circleSources(
  snapshot: ThemeSnapshot,
  typeKey: EntityTypeKey,
): CircleSource[] {
  const sources: CircleSource[] = [
    { token: "--color-primary", fill: snapshot.primary },
  ];
  for (const other of ENTITY_TYPE_KEYS) {
    if (other === typeKey) {
      continue;
    }
    sources.push({
      token: `--color-type-${other}`,
      fill: snapshot.types[other].fill,
    });
  }
  return sources;
}

export function themeToCssVars(snapshot: ThemeSnapshot): string {
  const { neutrals, primary, primaryLight, types } = snapshot;
  const ink = neutrals.ink;
  const on = (fill: string) =>
    fill.toLowerCase() === ink.toLowerCase() ? neutrals.paper : ink;
  const parts = [
    `--color-ink:${ink}`,
    `--color-paper:${neutrals.paper}`,
    `--color-muted:${neutrals.muted}`,
    `--color-primary:${primary}`,
    `--color-primary-on:${on(primary)}`,
    `--color-primary-light:${primaryLight}`,
    `--color-primary-light-on:${on(primaryLight)}`,
  ];
  for (const typeKey of ENTITY_TYPE_KEYS) {
    const { fill } = types[typeKey];
    parts.push(`--color-type-${typeKey}:${fill}`);
    parts.push(`--color-type-${typeKey}-on:${on(fill)}`);
    const [large, middle, small] = circleColorTokens(
      fill,
      circleSources(snapshot, typeKey),
    );
    parts.push(`--color-type-${typeKey}-circle-lg:var(${large})`);
    parts.push(`--color-type-${typeKey}-circle-md:var(${middle})`);
    parts.push(`--color-type-${typeKey}-circle-sm:var(${small})`);
    // Eintrags-Karte smiley: the smile takes the highest contrast, the plus the next.
    parts.push(`--color-type-${typeKey}-smile:var(${large})`);
    parts.push(`--color-type-${typeKey}-plus:var(${middle})`);
  }
  parts.push(`--focus-color:${ink}`);
  return `:root{${parts.join(";")};}`;
}

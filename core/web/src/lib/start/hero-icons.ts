import { resolveConfiguredIconSrc } from "../liste/card";

const ENTITY_TYPES = new Set(["aktivitaet", "ressource", "treffpunkt"]);

/** Category icon URLs from the instance theme. Entity-type marks are not categories. */
export function categoryIconSrcs(
  icons: Readonly<Record<string, string>>,
  base: string,
): string[] {
  const srcs = Object.entries(icons)
    .filter(([key]) => !ENTITY_TYPES.has(key))
    .map(([, path]) => resolveConfiguredIconSrc(path, base))
    .filter((src): src is string => src !== null);
  return [...new Set(srcs)];
}

/** Card fallback drawings, one URL per file the theme ships. */
export function illustrationSrcs(
  illustrations: Readonly<Record<string, readonly string[]>>,
  base: string,
): string[] {
  const srcs = Object.values(illustrations)
    .flat()
    .map((path) => resolveConfiguredIconSrc(path, base))
    .filter((src): src is string => src !== null);
  return [...new Set(srcs)];
}

/** Stable shuffle, then repeat. Same inputs always paint the same bubbles. */
export function assignHeroIcons(
  srcs: readonly string[],
  count: number,
): (string | null)[] {
  if (count <= 0) {
    return [];
  }
  if (srcs.length === 0) {
    return Array.from({ length: count }, () => null);
  }
  const deck = [...srcs];
  let state = 0xc0ffee;
  for (let i = deck.length - 1; i > 0; i--) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const j = state % (i + 1);
    const left = deck[i];
    const right = deck[j];
    if (left === undefined || right === undefined) {
      continue;
    }
    deck[i] = right;
    deck[j] = left;
  }
  return Array.from({ length: count }, (_, index) => {
    return deck[index % deck.length] ?? null;
  });
}

export type BubbleSpawn = { x: number; y: number };

/**
 * Top-left of each bubble, as a percent of the field.
 * `diameters` are the bubble's size on that same percent scale.
 * Larger circles are placed first. Overlap is allowed; stacking is not.
 */
export function bubbleSpawns(
  diameters: readonly number[],
  random: () => number,
): BubbleSpawn[] {
  const order = diameters
    .map((d, index) => ({ d, index }))
    .sort((a, b) => b.d - a.d);
  const placed: { x: number; y: number; d: number }[] = [];
  const out: BubbleSpawn[] = [];
  for (const item of order) {
    const limit = Math.max(0, 100 - item.d);
    let pick = { x: 0, y: 0 };
    for (let attempt = 0; attempt < 16; attempt++) {
      pick = {
        x: Math.round(random() * limit),
        y: Math.round(random() * limit),
      };
      const clear = placed.every((other) => {
        const gap = Math.hypot(
          pick.x + item.d / 2 - (other.x + other.d / 2),
          pick.y + item.d / 2 - (other.y + other.d / 2),
        );
        return gap >= (item.d + other.d) * 0.38;
      });
      if (clear) {
        break;
      }
    }
    placed.push({ ...pick, d: item.d });
    out[item.index] = pick;
  }
  return out;
}

/** `null` diameters are hidden at this breakpoint and do not take a slot. */
export function spawnsSkippingHidden(
  diameters: readonly (number | null)[],
  random: () => number,
): BubbleSpawn[] {
  const visible = diameters.flatMap((diameter) =>
    diameter === null ? [] : [diameter],
  );
  const packed = bubbleSpawns(visible, random);
  let cursor = 0;
  return diameters.map((diameter) => {
    if (diameter === null) {
      return { x: 0, y: 0 };
    }
    const spawn = packed[cursor];
    cursor += 1;
    return spawn ?? { x: 0, y: 0 };
  });
}

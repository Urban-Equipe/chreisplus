import { contrastRatio, relativeLuminance } from "../theme/contrast";
import { FOCUS_MIN_RATIO, TEXT_MIN_RATIO } from "../theme/hex";
import type { SeasonPalette, ThemeNeutrals } from "../theme/types";

export type FussInk = {
  /** Season's lightest fill when it clears 4.5:1 on ink, otherwise paper. */
  light: string;
  /** Same fill when it clears 3:1 on ink, otherwise paper. */
  focus: string;
  /** The other two season fills, palette order. Larger circle first. */
  circles: readonly [string, string];
};

/** Footer colours on the ink ground. Lightest is measured, not a season slot. */
export function fussInk(
  neutrals: Pick<ThemeNeutrals, "ink" | "paper">,
  season: SeasonPalette,
): FussInk {
  let lightest = 0;
  for (let index = 1; index < season.length; index++) {
    const fill = season[index]?.fill;
    const best = season[lightest]?.fill;
    if (
      fill !== undefined &&
      best !== undefined &&
      relativeLuminance(fill) >= relativeLuminance(best)
    ) {
      lightest = index;
    }
  }
  const fill = season[lightest]?.fill ?? neutrals.paper;
  const ratio = contrastRatio(fill, neutrals.ink);
  const circles = season
    .filter((_, index) => index !== lightest)
    .map((color) => color.fill);
  return {
    light: ratio >= TEXT_MIN_RATIO ? fill : neutrals.paper,
    focus: ratio >= FOCUS_MIN_RATIO ? fill : neutrals.paper,
    circles: [circles[0] ?? neutrals.ink, circles[1] ?? neutrals.ink],
  };
}

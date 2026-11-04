import { describe, expect, it } from "vitest";
import {
  assertPalettePairs,
  assertThemeApca,
} from "../src/lib/theme/apca-pairs";
import { contrastRatio } from "../src/lib/theme/contrast";
import { buildTypeColors, TEXT_MIN_RATIO } from "../src/lib/theme/hex";
import { ENTITY_TYPE_KEYS } from "../src/lib/theme/types";

const INK = "#000000";
const PAPER = "#FFFFFF";

const NOVEMBER = {
  neutrals: { ink: INK, paper: PAPER, muted: "#A7A5A6" },
  primary: "#7DC8E6",
  primary_light: "#CBE9F5",
  standards: {
    aktivitaet: "#FFF0A0",
    ressource: "#AF91B8",
    treffpunkt: "#AFC89B",
  },
} as const;

describe("buildTypeColors", () => {
  it("keeps the fill and puts ink on it", () => {
    expect(buildTypeColors("#FFF0A0", INK)).toEqual({
      fill: "#FFF0A0",
      onFill: INK,
    });
  });
});

describe("assertThemeApca", () => {
  it("passes the November palette", () => {
    expect(() => assertThemeApca(NOVEMBER)).not.toThrow();
  });

  it("keeps ink on each brand fill at body contrast", () => {
    const fills = [
      NOVEMBER.primary,
      NOVEMBER.primary_light,
      ...ENTITY_TYPE_KEYS.map((key) => NOVEMBER.standards[key]),
    ];
    for (const fill of fills) {
      expect(contrastRatio(INK, fill)).toBeGreaterThanOrEqual(TEXT_MIN_RATIO);
    }
  });

  it("rejects ink that cannot be read on a type fill", () => {
    expect(() =>
      assertPalettePairs({
        neutrals: NOVEMBER.neutrals,
        primary: NOVEMBER.primary,
        primaryLight: NOVEMBER.primary_light,
        types: {
          aktivitaet: { fill: INK, onFill: INK },
          ressource: buildTypeColors(NOVEMBER.standards.ressource, INK),
          treffpunkt: buildTypeColors(NOVEMBER.standards.treffpunkt, INK),
        },
      }),
    ).toThrow(/aktivitaet ink\/fill/);
  });
});

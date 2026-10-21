import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { fussInk } from "../src/lib/fuss/ink";
import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";
import type { SeasonColor, SeasonPalette } from "../src/lib/theme/types";

function season(fills: readonly [string, string, string]): SeasonPalette {
  const color = (fill: string): SeasonColor => ({
    fill,
    onFill: "#FFFFFF",
    textOnPaper: fill,
  });
  return [color(fills[0]), color(fills[1]), color(fills[2])];
}

const neutrals = { ink: "#231F20", paper: "#FFFFFF" };

describe("fussInk", () => {
  it("uses Zürich Herbst gold for headings, focus, and the partner circle", () => {
    resetThemeCache();
    const theme = loadTheme(resolve(__dirname, "../../../instance-zuerich"));
    expect(fussInk(theme.neutrals, theme.season)).toEqual({
      light: "#F9B001",
      focus: "#F9B001",
      circles: ["#C22E0C", "#592D00"],
    });
  });

  it("uses paper for Winter text and the partner circle, and keeps the focus colour", () => {
    expect(
      fussInk(neutrals, season(["#0C563D", "#312682", "#E4017E"])),
    ).toEqual({
      light: "#FFFFFF",
      focus: "#E4017E",
      circles: ["#0C563D", "#312682"],
    });
  });

  it("uses paper for focus when the lightest fill is under 3:1 on ink", () => {
    expect(
      fussInk(neutrals, season(["#0C563D", "#231F20", "#312682"])),
    ).toEqual({
      light: "#FFFFFF",
      focus: "#FFFFFF",
      circles: ["#231F20", "#312682"],
    });
  });
});

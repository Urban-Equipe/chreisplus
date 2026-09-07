import { describe, expect, it } from "vitest";
import {
  absLc,
  assertAllSeasonsApca,
  assertSeasonPairs,
} from "../src/lib/theme/apca-pairs";
import {
  buildTypeColors,
  ensureMarkerPair,
  ensureTextOnPaper,
} from "../src/lib/theme/hex";
import { ENTITY_TYPE_KEYS, SEASON_KEYS } from "../src/lib/theme/types";

const INK = "#231F20";
const PAPER = "#FFFFFF";

describe("ensureTextOnPaper", () => {
  it("darkens pastel yellow until usable on white", () => {
    const text = ensureTextOnPaper("#FBC707", PAPER, INK);
    expect(absLc(text, PAPER)).toBeGreaterThanOrEqual(45);
  });
});

describe("ensureMarkerPair", () => {
  it("uses paper text on ink fill for monochrome", () => {
    const { markerFill, markerText } = ensureMarkerPair(INK, INK, PAPER);
    expect(markerFill).toBe(INK);
    expect(markerText).toBe(PAPER);
    expect(absLc(markerText, markerFill)).toBeGreaterThanOrEqual(60);
  });

  it("keeps brand fill when paper wins on mid-luma orange", () => {
    const { markerFill, markerText } = ensureMarkerPair("#F1471D", INK, PAPER);
    expect(markerFill).toBe("#F1471D");
    expect(markerText).toBe(PAPER);
    expect(absLc(markerText, markerFill)).toBeGreaterThanOrEqual(60);
  });

  it("derives markerFill for mid-luma teal when neither text hits 60 on brand fill", () => {
    const { markerFill, markerText } = ensureMarkerPair("#33BBB4", INK, PAPER);
    expect(markerFill).not.toBe("#33BBB4");
    expect(absLc(markerText, markerFill)).toBeGreaterThanOrEqual(60);
  });
});

describe("assertSeasonPairs", () => {
  it("passes Maximale Trennung herbst fills for marker pairs", () => {
    const neutrals = { ink: INK, paper: PAPER, muted: "#A7A5A6" };
    assertSeasonPairs({
      neutrals,
      types: {
        aktivitaet: buildTypeColors("#F1471D", INK, PAPER),
        ressource: buildTypeColors("#305C13", INK, PAPER),
        treffpunkt: buildTypeColors("#F9A70D", INK, PAPER),
      },
    });
  });

  it("fails when marker pair is below threshold", () => {
    expect(() =>
      assertSeasonPairs({
        neutrals: { ink: INK, paper: PAPER, muted: "#A7A5A6" },
        types: {
          aktivitaet: {
            fill: "#33BBB4",
            textOnPaper: INK,
            markerFill: "#33BBB4",
            markerText: INK,
          },
          ressource: buildTypeColors("#305C13", INK, PAPER),
          treffpunkt: buildTypeColors("#F9A70D", INK, PAPER),
        },
      }),
    ).toThrow(/markerText\/markerFill/);
  });
});

const CANONICAL_THEME = {
  neutrals: { ink: INK, paper: PAPER, muted: "#A7A5A6" },
  seasons: {
    fruehling: {
      types: {
        aktivitaet: "#FBC707",
        ressource: "#33BBB4",
        treffpunkt: "#F89A83",
      },
    },
    sommer: {
      types: {
        aktivitaet: "#F799D1",
        ressource: "#6A7D98",
        treffpunkt: "#A884C1",
      },
    },
    herbst: {
      types: {
        aktivitaet: "#F1471D",
        ressource: "#305C13",
        treffpunkt: "#F9A70D",
      },
    },
    winter: {
      types: {
        aktivitaet: "#EC008C",
        ressource: "#2E3192",
        treffpunkt: "#771014",
      },
    },
  },
};

describe("assertAllSeasonsApca", () => {
  it("passes canonical four-season table from spec", () => {
    assertAllSeasonsApca(CANONICAL_THEME);
  });

  it("derives textOnPaper and marker pairs for every season and type", () => {
    const { ink, paper } = CANONICAL_THEME.neutrals;
    for (const season of SEASON_KEYS) {
      const fills = CANONICAL_THEME.seasons[season].types;
      for (const typeKey of ENTITY_TYPE_KEYS) {
        const fill = fills[typeKey];
        const colors = buildTypeColors(fill, ink, paper);
        expect(absLc(colors.textOnPaper, paper)).toBeGreaterThanOrEqual(45);
        expect(
          absLc(colors.markerText, colors.markerFill),
        ).toBeGreaterThanOrEqual(60);
      }
    }
  });
});

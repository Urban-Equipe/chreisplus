import { describe, expect, it } from "vitest";
import {
  assertAllSeasonsApca,
  assertSeasonPairs,
} from "../src/lib/theme/apca-pairs";
import { absLc, contrastRatio } from "../src/lib/theme/contrast";
import {
  buildTypeColors,
  ensureMarkerPair,
  ensureTextOnPaper,
  FOCUS_MIN_RATIO,
  pickMarkerText,
} from "../src/lib/theme/hex";
import { ENTITY_TYPE_KEYS, SEASON_KEYS } from "../src/lib/theme/types";

const INK = "#231F20";
const PAPER = "#FFFFFF";

describe("contrastRatio", () => {
  it("matches known WCAG reference values", () => {
    // #767676 is the canonical grey that just clears 4.5:1 on white.
    expect(contrastRatio("#767676", PAPER)).toBeCloseTo(4.54, 1);
    expect(contrastRatio("#000000", PAPER)).toBeCloseTo(21, 5);
    expect(contrastRatio(PAPER, PAPER)).toBeCloseTo(1, 5);
    expect(contrastRatio(INK, PAPER)).toBeGreaterThan(15);
  });

  it("is symmetric", () => {
    expect(contrastRatio(INK, PAPER)).toBeCloseTo(contrastRatio(PAPER, INK), 9);
  });
});

describe("ensureTextOnPaper", () => {
  it("darkens pastel yellow until usable on white", () => {
    const text = ensureTextOnPaper("#FBC707", PAPER, INK);
    expect(absLc(text, PAPER)).toBeGreaterThanOrEqual(45);
    expect(contrastRatio(text, PAPER)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("ensureMarkerPair", () => {
  it("uses paper text on ink fill for monochrome", () => {
    const { markerFill, markerText } = ensureMarkerPair(INK, INK, PAPER);
    expect(markerFill).toBe(INK);
    expect(markerText).toBe(PAPER);
    expect(absLc(markerText, markerFill)).toBeGreaterThanOrEqual(60);
    expect(contrastRatio(markerText, markerFill)).toBeGreaterThanOrEqual(4.5);
  });

  it("darkens mid-luma orange until paper text also clears WCAG 1.4.3", () => {
    // #F1471D itself only reaches 3.71:1 against white, so the rendered
    // marker fill has to move even though APCA alone would accept it.
    expect(contrastRatio(PAPER, "#F1471D")).toBeLessThan(4.5);

    const { markerFill, markerText } = ensureMarkerPair("#F1471D", INK, PAPER);
    expect(markerFill).not.toBe("#F1471D");
    expect(markerText).toBe(PAPER);
    expect(absLc(markerText, markerFill)).toBeGreaterThanOrEqual(60);
    expect(contrastRatio(markerText, markerFill)).toBeGreaterThanOrEqual(4.5);
  });

  it("derives markerFill for mid-luma teal when neither text hits 60 on brand fill", () => {
    const { markerFill, markerText } = ensureMarkerPair("#33BBB4", INK, PAPER);
    expect(markerFill).not.toBe("#33BBB4");
    expect(absLc(markerText, markerFill)).toBeGreaterThanOrEqual(60);
    expect(contrastRatio(markerText, markerFill)).toBeGreaterThanOrEqual(4.5);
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
            onFill: INK,
          },
          ressource: buildTypeColors("#305C13", INK, PAPER),
          treffpunkt: buildTypeColors("#F9A70D", INK, PAPER),
        },
      }),
    ).toThrow(/markerText\/markerFill/);
  });

  it("fails when the focus outline colour misses WCAG 1.4.11 on paper", () => {
    expect(() =>
      assertSeasonPairs({
        neutrals: { ink: INK, paper: PAPER, muted: "#A7A5A6" },
        types: {
          // Pale yellow: 1.57:1 on white, far below the 3:1 focus threshold.
          aktivitaet: {
            ...buildTypeColors("#FBC707", INK, PAPER),
            textOnPaper: "#FBC707",
          },
          ressource: buildTypeColors("#305C13", INK, PAPER),
          treffpunkt: buildTypeColors("#F9A70D", INK, PAPER),
        },
      }),
    ).toThrow(/aktivitaet focus outline\/paper/);
  });

  it("fails when chip boundary contrast misses WCAG 1.4.11 on tint fill", () => {
    expect(() =>
      assertSeasonPairs({
        neutrals: { ink: INK, paper: PAPER, muted: "#A7A5A6" },
        types: {
          aktivitaet: buildTypeColors("#305C13", INK, PAPER),
          ressource: buildTypeColors("#305C13", INK, PAPER),
          // Paper ring on pastel yellow passes markerFill but fails raw tint fill.
          treffpunkt: {
            fill: "#FBC707",
            textOnPaper: INK,
            markerFill: INK,
            markerText: PAPER,
            onFill: INK,
          },
        },
      }),
    ).toThrow(/treffpunkt chip boundary\/markerText-fill/);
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

  it("picks on-fill text with pickMarkerText for every season", () => {
    const { ink, paper } = CANONICAL_THEME.neutrals;
    for (const season of SEASON_KEYS) {
      for (const typeKey of ENTITY_TYPE_KEYS) {
        const fill = CANONICAL_THEME.seasons[season].types[typeKey];
        expect(buildTypeColors(fill, ink, paper).onFill).toBe(
          pickMarkerText(fill, ink, paper),
        );
      }
    }
  });

  it("derives textOnPaper and marker pairs for every season and type", () => {
    const { ink, paper } = CANONICAL_THEME.neutrals;
    for (const season of SEASON_KEYS) {
      const fills = CANONICAL_THEME.seasons[season].types;
      for (const typeKey of ENTITY_TYPE_KEYS) {
        const label = `${season}/${typeKey}`;
        const fill = fills[typeKey];
        const colors = buildTypeColors(fill, ink, paper);

        expect(absLc(colors.textOnPaper, paper), label).toBeGreaterThanOrEqual(
          45,
        );
        expect(
          absLc(colors.markerText, colors.markerFill),
          label,
        ).toBeGreaterThanOrEqual(60);
        expect(
          contrastRatio(colors.markerText, colors.markerFill),
          label,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(colors.textOnPaper, paper),
          label,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(colors.markerText, colors.fill),
          `${label} chip boundary`,
        ).toBeGreaterThanOrEqual(FOCUS_MIN_RATIO);
      }
    }
  });

  it("keeps the derived focus outline colour above WCAG 1.4.11 in all seasons", () => {
    const { ink, paper } = CANONICAL_THEME.neutrals;
    for (const season of SEASON_KEYS) {
      const fills = CANONICAL_THEME.seasons[season].types;
      // --focus-color is emitted from the Aktivität textOnPaper token.
      const focus = buildTypeColors(fills.aktivitaet, ink, paper).textOnPaper;
      expect(contrastRatio(focus, paper), season).toBeGreaterThanOrEqual(3);
    }
  });
});

import { describe, expect, it } from "vitest";

import {
  assignHeroIcons,
  bubbleSpawns,
  categoryIconSrcs,
} from "../src/lib/start/hero-icons";

describe("categoryIconSrcs", () => {
  it("keeps category icons and drops entity-type marks", () => {
    expect(
      categoryIconSrcs(
        {
          essen: "theme/assets/icons/essen.svg",
          aktivitaet: "theme/assets/icons/aktivitaet.svg",
          ressource: "theme/assets/icons/ressource.svg",
          treffen: "theme/assets/icons/treffen.svg",
        },
        "/",
      ),
    ).toEqual([
      "/theme-assets/icons/essen.svg",
      "/theme-assets/icons/treffen.svg",
    ]);
  });
});

describe("assignHeroIcons", () => {
  const srcs = ["essen", "machen", "lernen", "spielen", "treffen"];

  it("returns a stable mix that is not the source order", () => {
    const first = assignHeroIcons(srcs, srcs.length);
    expect(assignHeroIcons(srcs, srcs.length)).toEqual(first);
    expect(new Set(first)).toEqual(new Set(srcs));
    expect(first).not.toEqual(srcs);
  });

  it("repeats the deck only after every icon has appeared", () => {
    const assigned = assignHeroIcons(srcs, 12);
    expect(assigned.slice(0, 5).sort()).toEqual([...srcs].sort());
    expect(assigned.slice(5, 10)).toEqual(assigned.slice(0, 5));
    expect(assigned[10]).toBe(assigned[0]);
    expect(assigned[11]).toBe(assigned[1]);
  });

  it("leaves bubbles empty when the theme has no category icons", () => {
    expect(assignHeroIcons([], 3)).toEqual([null, null, null]);
  });
});

describe("bubbleSpawns", () => {
  it("keeps each circle inside the field", () => {
    let n = 0;
    const random = () => {
      n += 1;
      return ((n * 17) % 100) / 100;
    };
    const diameters = [41, 25, 15, 32, 8];
    const spawns = bubbleSpawns(diameters, random);
    expect(spawns).toHaveLength(diameters.length);
    for (const [index, spawn] of spawns.entries()) {
      const limit = 100 - (diameters[index] ?? 0);
      expect(spawn.x).toBeGreaterThanOrEqual(0);
      expect(spawn.y).toBeGreaterThanOrEqual(0);
      expect(spawn.x).toBeLessThanOrEqual(limit);
      expect(spawn.y).toBeLessThanOrEqual(limit);
    }
  });
});

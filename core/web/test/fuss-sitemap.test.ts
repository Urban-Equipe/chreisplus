import { describe, expect, it } from "vitest";

import { fussLocs } from "../src/lib/fuss/sitemap";

describe("fussLocs", () => {
  it("lists Rechtliches and Open Data with trailing slashes", () => {
    expect(fussLocs("/", "https://chreisplus.test")).toEqual([
      "https://chreisplus.test/de/rechtliches/",
      "https://chreisplus.test/de/open-data/",
    ]);
    expect(fussLocs("/portal/", null)).toEqual([
      "/portal/de/rechtliches/",
      "/portal/de/open-data/",
    ]);
  });
});

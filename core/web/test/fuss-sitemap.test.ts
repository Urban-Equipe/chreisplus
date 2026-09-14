import { describe, expect, it } from "vitest";

import { fussLocs } from "../src/lib/fuss/sitemap";

describe("fussLocs", () => {
  it("lists Rechtliches, Open Data, and Quellenverzeichnis with trailing slashes", () => {
    expect(fussLocs("/", "https://chreisplus.test")).toEqual([
      "https://chreisplus.test/de/rechtliches/",
      "https://chreisplus.test/de/open-data/",
      "https://chreisplus.test/de/quellen/",
    ]);
    expect(fussLocs("/portal/", null)).toEqual([
      "/portal/de/rechtliches/",
      "/portal/de/open-data/",
      "/portal/de/quellen/",
    ]);
  });
});

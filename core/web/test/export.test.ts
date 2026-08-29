import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { LICENSE_SCOPE, buildLizenzTxt } from "../src/lib/export/constants";
import { loadKategorien, loadQuartiere } from "../src/lib/export/load-config";
import { slugifyQuartier } from "../src/lib/export/slug";

const mini = fileURLToPath(new URL("./fixtures/mini-instance", import.meta.url));
const dataLicense = fileURLToPath(new URL("../../../DATA-LICENSE.md", import.meta.url));

describe("slugifyQuartier", () => {
  it("lowercases Testquartier", () => {
    expect(slugifyQuartier("Testquartier")).toBe("testquartier");
  });

  it("maps umlauts and spaces", () => {
    expect(slugifyQuartier(" Fluntern Höhe ")).toBe("fluntern-hoehe");
  });
});

describe("loadKategorien", () => {
  it("reads keys and label.de from the mini-instance", () => {
    expect(loadKategorien(mini)).toEqual([
      { key: "food", labelDe: "Essen" },
      { key: "make", labelDe: "Machen" },
      { key: "meet", labelDe: "Treffen" },
    ]);
  });

  it("throws when kategorien.yml is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-kat-"));
    expect(() => loadKategorien(dir)).toThrow(/kategorien\.yml/);
  });

  it("throws on a key that is not URL-safe", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-katbad-"));
    writeFileSync(
      join(dir, "kategorien.yml"),
      "Essen:\n  label:\n    de: Essen\n",
      "utf8",
    );
    expect(() => loadKategorien(dir)).toThrow(/Essen/);
  });
});

describe("loadQuartiere", () => {
  it("slugs Testquartier", () => {
    expect(loadQuartiere(mini)).toEqual([{ name: "Testquartier", slug: "testquartier" }]);
  });

  it("throws when two names slug to the same value", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-q-"));
    mkdirSync(join(dir, "geo"), { recursive: true });
    writeFileSync(
      join(dir, "geo", "quartiere.geojson"),
      JSON.stringify({
        type: "FeatureCollection",
        features: [
          { type: "Feature", properties: { name: "Seefeld" }, geometry: { type: "Point", coordinates: [0, 0] } },
          { type: "Feature", properties: { name: "seefeld" }, geometry: { type: "Point", coordinates: [1, 1] } },
        ],
      }),
      "utf8",
    );
    expect(() => loadQuartiere(dir)).toThrow(/slug/);
  });
});

describe("license", () => {
  it("names Chreis+ and the scope on lizenz.txt", () => {
    const text = buildLizenzTxt();
    expect(text).toContain("Chreis+");
    expect(text).toContain("CC BY-SA 4.0");
    expect(text).toContain("https://creativecommons.org/licenses/by-sa/4.0/");
    expect(text).toContain(LICENSE_SCOPE);
  });

  it("updates DATA-LICENSE.md", () => {
    const text = readFileSync(dataLicense, "utf8");
    expect(text).toContain("Chreis+");
    expect(text).toContain(LICENSE_SCOPE);
    expect(text).not.toContain("Atlas Soziokultur");
  });
});

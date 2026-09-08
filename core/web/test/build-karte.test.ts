import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BUILD_TEST_TIMEOUT,
  build,
  clientDist,
  mapFeatures,
  writeMapFixture,
} from "./helpers/build-harness";

describe("astro build karte", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("pins Aktivität and Ressource with their own coordinates", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-map-pins-"));
    try {
      writeMapFixture(dir, "pins");
      build(dir);
      const aktivitaet = readFileSync(
        join(clientDist, "de/karte/aktivitaet/index.html"),
        "utf8",
      );
      const ressource = readFileSync(
        join(clientDist, "de/karte/ressource/index.html"),
        "utf8",
      );
      expect(
        mapFeatures(aktivitaet).map((feature) => feature.properties.id),
      ).toContain("ak_eigen");
      expect(
        mapFeatures(ressource).map((feature) => feature.properties.id),
      ).toContain("rs_eigen");
      expect(aktivitaet).toContain('class="abo-panel"');
      expect(aktivitaet).toContain('class="site-fuss"');
      expect(aktivitaet).toContain('href="/export/aktivitaeten.ics"');
      expect(aktivitaet).toContain("In den Kalender");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("explains when matching entries have no map location", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-map-empty-"));
    try {
      writeMapFixture(dir, "empty");
      build(dir);
      const html = readFileSync(
        join(clientDist, "de/karte/aktivitaet/index.html"),
        "utf8",
      );
      expect(html).toContain("Keine Einträge mit Ort.");
      expect(mapFeatures(html)).toHaveLength(0);
      expect(html).toContain('class="abo-panel"');
      expect(html).toContain('class="site-fuss"');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

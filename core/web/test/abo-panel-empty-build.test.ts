import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { aboPanelIdSuffix } from "../src/lib/abo/panel-id";
import {
  expectAboPanelPlacement,
  expectPresentedAboFields,
} from "./helpers/abo-html";
import {
  BUILD_TEST_TIMEOUT,
  build,
  buildWithGermanSeriesFixture,
} from "./helpers/build-harness";
import { writePagingFixture } from "./helpers/paging-fixture";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

describe("AboPanel zero-result build", () => {
  it("places panel after zero-hit message on valid empty liste filter", {
    timeout: BUILD_TEST_TIMEOUT,
  }, async () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-abo-empty-"));
    let close: (() => Promise<void>) | null = null;
    try {
      writePagingFixture(dir);
      build(dir);
      const server = await startSsrServer({
        CHREISPLUS_INSTANCE: dir,
        CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
      });
      close = server.close;
      // Aktivitäten have no list view: list links go to the Agenda.
      const legacy = await fetchSsr(
        server.origin,
        "/de/liste/aktivitaet/kategorie/food/",
        { redirect: "manual" },
      );
      expect(legacy.status).toBe(301);
      expect(legacy.headers.get("location")).toBe(
        "/de/agenda/aktivitaet/kategorie/food/",
      );

      const response = await fetchSsr(
        server.origin,
        "/de/liste/treffpunkt/kategorie/food/",
      );
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).toContain("Benachrichtige mich, wenn etwas dazukommt");
      expectAboPanelPlacement(html, {
        mount: "liste",
        filterPath: "/treffpunkt/kategorie/food/",
        afterMarkers: ["Keine Einträge."],
      });
      expectPresentedAboFields(
        html,
        aboPanelIdSuffix("liste", "/treffpunkt/kategorie/food/"),
        "/de/abo/anmelden/",
      );
    } finally {
      await close?.();
      rmSync(dir, { recursive: true, force: true });
      buildWithGermanSeriesFixture();
    }
  });
});

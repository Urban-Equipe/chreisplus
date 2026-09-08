import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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
  clientDist,
} from "./helpers/build-harness";
import { writePagingFixture } from "./helpers/paging-fixture";

describe.sequential("AboPanel zero-result build", () => {
  it("places panel after zero-hit message on valid empty liste filter", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-abo-empty-"));
    try {
      writePagingFixture(dir);
      build(dir);
      const html = readFileSync(
        join(clientDist, "de/liste/aktivitaet/index.html"),
        "utf8",
      );
      expect(html).toContain("Benachrichtige mich, wenn etwas dazukommt");
      expectAboPanelPlacement(html, {
        mount: "liste",
        filterPath: "/aktivitaet/",
        afterMarkers: ["Keine Einträge."],
      });
      expectPresentedAboFields(
        html,
        aboPanelIdSuffix("liste", "/aktivitaet/"),
        "/de/abo/anmelden/",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
      buildWithGermanSeriesFixture();
    }
  });
});

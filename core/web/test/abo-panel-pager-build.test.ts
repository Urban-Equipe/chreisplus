import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "vitest";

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

describe.sequential("AboPanel pager build", () => {
  it("places panel after results, pager, and before SiteFuss on liste page 1", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-abo-pager-"));
    try {
      writePagingFixture(dir);
      build(dir);
      const html = readFileSync(
        join(clientDist, "de/liste/treffpunkt/index.html"),
        "utf8",
      );
      expectAboPanelPlacement(html, {
        mount: "liste",
        filterPath: "/treffpunkt/",
        afterMarkers: ['class="eintrags-liste"'],
        afterPager: true,
      });
      expectPresentedAboFields(
        html,
        aboPanelIdSuffix("liste", "/treffpunkt/"),
        "/de/abo/anmelden/",
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
      buildWithGermanSeriesFixture();
    }
  });
});

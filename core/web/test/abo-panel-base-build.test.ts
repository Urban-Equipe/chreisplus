import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "vitest";

import { aboPanelIdSuffix } from "../src/lib/abo/panel-id";
import { expectPresentedAboFields } from "./helpers/abo-html";
import {
  BUILD_TEST_TIMEOUT,
  buildWithGermanSeriesFixture,
  buildWithSanitizedEnv,
  clientDist,
  mini,
  webRoot,
} from "./helpers/build-harness";

describe.sequential("AboPanel non-root build", () => {
  it("uses non-root base in form action when CHREISPLUS_BASE is set", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    try {
      rmSync(join(webRoot, "dist"), { recursive: true, force: true });
      buildWithSanitizedEnv(mini, { CHREISPLUS_BASE: "/portal/" });
      const html = readFileSync(
        join(clientDist, "de/liste/treffpunkt/kategorie/meet/index.html"),
        "utf8",
      );
      expectPresentedAboFields(
        html,
        aboPanelIdSuffix("liste", "/treffpunkt/kategorie/meet/"),
        "/portal/de/abo/anmelden/",
      );
    } finally {
      buildWithGermanSeriesFixture();
    }
  });
});

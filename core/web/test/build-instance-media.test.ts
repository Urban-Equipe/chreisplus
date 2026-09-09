import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import {
  BUILD_TEST_TIMEOUT,
  bilderImageRelPath,
  buildWithBilderFixture,
  buildWithGermanSeriesFixture,
  buildWithSanitizedEnv,
  clientDist,
  prepareMiniInstanceWithBilder,
  webRoot,
} from "./helpers/build-harness";

const publicBilderDir = join(webRoot, "public/bilder");

function seedStalePublicBilder(): void {
  mkdirSync(publicBilderDir, { recursive: true });
  writeFileSync(join(publicBilderDir, "stale.jpg"), "stale-should-be-removed");
}

function removePublicBilderDir(): void {
  if (existsSync(publicBilderDir)) {
    rmSync(publicBilderDir, { recursive: true, force: true });
  }
}

describe.sequential("astro build instance media", () => {
  let tempInstanceDir: string | undefined;

  afterEach(() => {
    removePublicBilderDir();
    if (tempInstanceDir !== undefined) {
      rmSync(tempInstanceDir, { recursive: true, force: true });
      tempInstanceDir = undefined;
    }
    buildWithGermanSeriesFixture();
  });

  it("publishes canonical bilder at root and references them in HTML", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    const { instanceDir, output } = buildWithBilderFixture();
    tempInstanceDir = instanceDir;
    expect(output).toMatch(/Indexed [1-9]\d* pages/);

    const rel = bilderImageRelPath();
    expect(existsSync(join(clientDist, rel))).toBe(true);
    expect(readFileSync(join(clientDist, rel), "utf8")).toBe("img");
    expect(existsSync(join(clientDist, "karte", "basemap-style.json"))).toBe(
      true,
    );

    const html = readFileSync(
      join(clientDist, "de/liste/treffpunkt/kategorie/meet/index.html"),
      "utf8",
    );
    expect(html).toContain(`src="/${rel}"`);
    expect(html).not.toContain(`src="/portal/${rel}"`);
  });

  it("rebases bilder URLs under CHREISPLUS_BASE while keeping files in dist/client/bilder", {
    timeout: BUILD_TEST_TIMEOUT,
  }, () => {
    tempInstanceDir = mkdtempSync(join(tmpdir(), "chreisplus-bilder-portal-"));
    prepareMiniInstanceWithBilder(tempInstanceDir);
    seedStalePublicBilder();
    try {
      const output = buildWithSanitizedEnv(tempInstanceDir, {
        CHREISPLUS_BASE: "/portal/",
      });
      expect(output).toMatch(/Indexed [1-9]\d* pages/);

      const rel = bilderImageRelPath();
      expect(existsSync(join(clientDist, rel))).toBe(true);
      expect(existsSync(join(publicBilderDir, "stale.jpg"))).toBe(false);
      expect(existsSync(join(clientDist, "karte", "basemap-style.json"))).toBe(
        true,
      );

      const html = readFileSync(
        join(clientDist, "de/liste/treffpunkt/kategorie/meet/index.html"),
        "utf8",
      );
      expect(html).toContain(`src="/portal/${rel}"`);
      expect(html).not.toContain(`src="/${rel}"`);
    } finally {
      removePublicBilderDir();
    }
  });
});

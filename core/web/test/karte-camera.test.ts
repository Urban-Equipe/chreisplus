import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadKamera } from "../src/lib/export/load-config";
import { type CameraConfig, cameraFor } from "../src/lib/karte/camera";
import { webRoot } from "./helpers/build-harness";

const zurichInstance = join(webRoot, "..", "..", "instance-zuerich");

const zurichCamera: CameraConfig = {
  stadt: { breit: -10, schmal: -10 },
  kreis: new Map([[2, { breit: 78, schmal: -12 }]]),
};

function tempInstance(subpath: string, content: string): string {
  const dir = mkdtempSync(join(tmpdir(), "kamera-test-"));
  const geo = join(dir, "geo");
  mkdirSync(geo, { recursive: true });
  writeFileSync(join(geo, subpath), content, "utf8");
  return dir;
}

describe("cameraFor", () => {
  it("Stadt wide hero-start uses stadt bearing and hero-start pitch and padding", () => {
    const result = cameraFor(
      { kreis: null },
      "hero-start",
      "breit",
      zurichCamera,
    );
    expect(result).toEqual({
      bearing: -10,
      pitch: 52,
      padding: { top: 170, right: 0, bottom: 0, left: 760 },
    });
  });

  it("Kreis hero wide keeps at least 48px on the right", () => {
    // why: desktop Kreis 2 clipped Leimbach against the right edge.
    const result = cameraFor({ kreis: 2 }, "hero-kreis", "breit", zurichCamera);
    expect(result.padding.right).toBeGreaterThanOrEqual(48);
  });

  it("uses the Quartier Kreis bearing when no Kreis is selected", () => {
    const result = cameraFor(
      { kreis: null, quartier: "enge" },
      "streifen",
      "breit",
      { ...zurichCamera, kreisByQuartier: new Map([["enge", 2]]) },
    );
    expect(result.bearing).toBe(78);
  });

  it("Kreis 2 narrow streifen uses kreis bearing and streifen padding", () => {
    const result = cameraFor({ kreis: 2 }, "streifen", "schmal", zurichCamera);
    expect(result).toEqual({
      bearing: -12,
      pitch: 55,
      padding: { top: 271, right: 24, bottom: 24, left: 24 },
    });
  });

  it("Kreis 2 wide vollbild uses kreis bearing and vollbild padding", () => {
    const result = cameraFor({ kreis: 2 }, "vollbild", "breit", zurichCamera);
    expect(result).toEqual({
      bearing: 78,
      pitch: 45,
      padding: { top: 290, right: 160, bottom: 230, left: 160 },
    });
  });

  it("unknown kreis uses bearing 0 and pitch from the table", () => {
    const result = cameraFor({ kreis: 99 }, "streifen", "schmal", zurichCamera);
    expect(result.bearing).toBe(0);
    expect(result.pitch).toBe(55);
  });

  it("missing config bearings yields bearing 0", () => {
    const empty: CameraConfig = { stadt: null, kreis: new Map() };
    const result = cameraFor({ kreis: null }, "hero-start", "breit", empty);
    expect(result.bearing).toBe(0);
    expect(result.pitch).toBe(52);
  });

  it("reducedMotion forces pitch 0 and keeps bearing", () => {
    const result = cameraFor(
      { kreis: null },
      "hero-start",
      "breit",
      zurichCamera,
      { reducedMotion: true },
    );
    expect(result.bearing).toBe(-10);
    expect(result.pitch).toBe(0);
  });

  it("flat forces pitch 0 and keeps bearing", () => {
    const result = cameraFor({ kreis: 2 }, "streifen", "schmal", zurichCamera, {
      flat: true,
    });
    expect(result.bearing).toBe(-12);
    expect(result.pitch).toBe(0);
  });
});

describe("loadKamera", () => {
  it("loads instance-zuerich geo/kamera.yml", () => {
    expect(loadKamera(zurichInstance)).toEqual(zurichCamera);
  });

  it("returns empty config when geo/kamera.yml is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "kamera-missing-"));
    expect(loadKamera(dir)).toEqual({ stadt: null, kreis: new Map() });
    expect(
      cameraFor({ kreis: null }, "hero-start", "breit", loadKamera(dir))
        .bearing,
    ).toBe(0);
  });

  it("throws when kamera.yml is invalid and mentions the file", () => {
    const dir = tempInstance("kamera.yml", "");
    expect(() => loadKamera(dir)).toThrow(/kamera\.yml/);
  });
});

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { heroMapSrc } from "../src/lib/start/hero-map";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function tmp(): string {
  const dir = mkdtempSync(join(tmpdir(), "cp-hero-map-"));
  dirs.push(dir);
  return dir;
}

function sheet(dir: string, name: string): void {
  const folder = join(dir, "theme/assets/hero-maps");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name), "x");
}

describe("heroMapSrc", () => {
  it("returns null when the instance has no sheet", () => {
    expect(heroMapSrc(tmp(), "/", null)).toBeNull();
    expect(heroMapSrc(tmp(), "/", 1)).toBeNull();
  });

  it("serves the city sheet and one Kreis sheet from the instance", () => {
    const dir = tmp();
    sheet(dir, "stadt.webp");
    sheet(dir, "kreis-4.webp");
    expect(heroMapSrc(dir, "/", null)).toBe(
      "/theme-assets/hero-maps/stadt.webp",
    );
    expect(heroMapSrc(dir, "/portal/", 4)).toBe(
      "/portal/theme-assets/hero-maps/kreis-4.webp",
    );
    expect(heroMapSrc(dir, "/", 3)).toBeNull();
  });

  it("ignores a Kreis number that is not a sheet name", () => {
    const dir = tmp();
    sheet(dir, "stadt.webp");
    expect(heroMapSrc(dir, "/", 1.5)).toBeNull();
    expect(heroMapSrc(dir, "/", Number.NaN)).toBeNull();
    expect(heroMapSrc(dir, "/", 0)).toBeNull();
  });
});

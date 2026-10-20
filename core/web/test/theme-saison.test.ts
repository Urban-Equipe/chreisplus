import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { loadTheme, resetThemeCache } from "../src/lib/theme/load-theme";

const dirs: string[] = [];
afterEach(() => {
  resetThemeCache();
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

const THEME = `
active_season: herbst
neutrals: { ink: "#231F20", paper: "#FFFFFF", muted: "#A7A5A6" }
standards:
  aktivitaet: "#E84F0E"
  ressource: "#077782"
  treffpunkt: "#6D3783"
seasons:
  fruehling:
    palette: ["#F7B096", "#F5B4D2", "#C2DCAF"]
  sommer:
    palette: ["#4ABFD8", "#B396C2", "#FFF69B"]
  herbst:
    palette: ["#C22E0C", "#592D00", "#F9B001"]
  winter:
    palette: ["#0C563D", "#312682", "#E4017E"]
`;

function tmpInstance(): string {
  const dir = mkdtempSync(join(tmpdir(), "cp-saison-"));
  dirs.push(dir);
  return dir;
}

function writeSnapshot(dir: string, body: string): void {
  mkdirSync(join(dir, "state"), { recursive: true });
  writeFileSync(join(dir, "state", "saison.json"), body, "utf8");
}

describe("loadTheme season snapshot", () => {
  it("uses a valid snapshot season and theme.yml fills", () => {
    const dir = tmpInstance();
    writeFileSync(join(dir, "theme.yml"), THEME, "utf8");
    writeSnapshot(
      dir,
      JSON.stringify({ instance: basename(dir), saison: "sommer" }),
    );

    const snap = loadTheme(dir);

    expect(snap.source).toBe("instance");
    expect(snap.activeSeason).toBe("sommer");
    expect(snap.types.aktivitaet.fill).toBe("#E84F0E");
    expect(snap.types.ressource.fill).toBe("#077782");
    expect(snap.types.treffpunkt.fill).toBe("#6D3783");
    expect(snap.season[0].fill).toBe("#4ABFD8");
    expect(snap.season[2].fill).toBe("#FFF69B");
    expect(snap.neutrals.ink).toBe("#231F20");
  });

  it("keeps theme.yml active_season when the snapshot is missing", () => {
    const dir = tmpInstance();
    writeFileSync(join(dir, "theme.yml"), THEME, "utf8");

    const snap = loadTheme(dir);

    expect(snap.source).toBe("instance");
    expect(snap.activeSeason).toBe("herbst");
    expect(snap.types.aktivitaet.fill).toBe("#E84F0E");
    expect(snap.season[0].fill).toBe("#C22E0C");
  });

  it("keeps theme.yml active_season for invalid JSON, an unknown season, or the wrong instance", () => {
    const dir = tmpInstance();
    writeFileSync(join(dir, "theme.yml"), THEME, "utf8");
    writeSnapshot(dir, "{");
    expect(loadTheme(dir).activeSeason).toBe("herbst");
    expect(loadTheme(dir).source).toBe("instance");

    resetThemeCache();
    writeSnapshot(
      dir,
      JSON.stringify({ instance: basename(dir), saison: "banana" }),
    );
    expect(loadTheme(dir).activeSeason).toBe("herbst");
    expect(loadTheme(dir).source).toBe("instance");

    resetThemeCache();
    writeSnapshot(dir, JSON.stringify({ instance: "other", saison: "sommer" }));
    expect(loadTheme(dir).activeSeason).toBe("herbst");
    expect(loadTheme(dir).source).toBe("instance");
  });

  it("stays monochrome when theme.yml is missing even if a snapshot exists", () => {
    const dir = tmpInstance();
    writeSnapshot(
      dir,
      JSON.stringify({ instance: basename(dir), saison: "sommer" }),
    );

    const snap = loadTheme(dir);

    expect(snap.source).toBe("fallback");
    expect(snap.types.aktivitaet.fill).toBe("#231F20");
  });
});

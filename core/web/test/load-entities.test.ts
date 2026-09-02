import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { chdir, cwd } from "node:process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { loadEntities, resetEntityCache } from "../src/lib/load-entities";
import {
  requireSchemasDir,
  resetSchemasDirCache,
  resolveInstanceDir,
} from "../src/lib/paths";

const mini = fileURLToPath(
  new URL("./fixtures/mini-instance", import.meta.url),
);

describe("resolveInstanceDir", () => {
  it("throws when the variable is missing", () => {
    expect(() => resolveInstanceDir(undefined, "/tmp")).toThrow(
      /CHREISPLUS_INSTANCE/,
    );
  });

  it("resolves a relative path against cwd", () => {
    expect(
      resolveInstanceDir("fixtures/mini-instance", join(dirname(mini), "..")),
    ).toBe(mini);
  });
});

describe("requireSchemasDir", () => {
  it("resolves core/schemas from cwd core/web", () => {
    expect(requireSchemasDir()).toMatch(/schemas$/);
  });

  it("resolves schemas via CHREISPLUS_SCHEMAS when cwd is unrelated", () => {
    const saved = process.env.CHREISPLUS_SCHEMAS;
    const savedCwd = cwd();
    const foreign = mkdtempSync(join(tmpdir(), "chreisplus-foreign-cwd-"));
    process.env.CHREISPLUS_SCHEMAS = requireSchemasDir();
    resetSchemasDirCache();
    chdir(foreign);
    try {
      expect(requireSchemasDir()).toBe(process.env.CHREISPLUS_SCHEMAS);
    } finally {
      chdir(savedCwd);
      resetSchemasDirCache();
      if (saved === undefined) {
        delete process.env.CHREISPLUS_SCHEMAS;
      } else {
        process.env.CHREISPLUS_SCHEMAS = saved;
      }
    }
  });
});

describe("loadEntities", () => {
  it("joins last_seen and tags entitaet without writing last_seen to the idea of disk", () => {
    const entities = loadEntities(mini);
    expect(entities).toHaveLength(6);
    const park = entities.find((e) => e.id === "tp_park");
    expect(park?.entitaet).toBe("treffpunkt");
    expect(park?.last_seen).toBe("2026-08-28T12:00:00+02:00");
    const org = entities.find((e) => e.id === "og_src-a");
    expect(org?.entitaet).toBe("organisation");
    expect(org?.last_seen).toBeNull();
  });

  it("returns [] when data/ is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-empty-"));
    expect(loadEntities(dir)).toEqual([]);
  });

  it("memoizes entities per instance dir", () => {
    resetEntityCache();
    const first = loadEntities(mini);
    const second = loadEntities(mini);
    expect(first).toBe(second);
  });

  it("throws when folder and id prefix disagree", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-mismatch-"));
    const path = join(dir, "data", "treffpunkte", "src-a", "ak_wrong.json");
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(
      path,
      JSON.stringify({
        id: "ak_wrong",
        external_id: "src-a:x",
        slug: "wrong",
        source: "src-a",
        source_url: "https://example.org/x",
        first_seen: "2026-08-28T12:00:00+02:00",
        manuell_bearbeitet: false,
        lizenz: "cc0",
        titel: { de: "x" },
        adresse: "a",
        lat: 1,
        lon: 2,
        kategorien: ["meet"],
        ausserhalb_perimeter: false,
      }),
    );
    expect(() => loadEntities(dir)).toThrow(/prefix/);
  });
});

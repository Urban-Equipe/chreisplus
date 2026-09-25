import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pocketbaseRoot = fileURLToPath(
  new URL("../../pocketbase", import.meta.url),
);

describe("hervorhebungen migration", () => {
  const source = readFileSync(
    join(pocketbaseRoot, "pb_migrations/1790200000_hervorhebungen.js"),
    "utf8",
  );

  it("is admin-only and knows tipp, fixiert and gesperrt", () => {
    expect(source).toContain('name: "hervorhebungen"');
    expect(source).toMatch(/listRule:\s*null/);
    expect(source).toMatch(/viewRule:\s*null/);
    expect(source).toMatch(/createRule:\s*null/);
    expect(source).toMatch(/updateRule:\s*null/);
    expect(source).toMatch(/deleteRule:\s*null/);
    expect(source).toContain('name: "instance"');
    expect(source).toContain('name: "entity_id"');
    expect(source).toContain('name: "entity_typ"');
    expect(source).toContain('"treffpunkt"');
    expect(source).toContain('"aktivitaet"');
    expect(source).toContain('"ressource"');
    expect(source).toContain('name: "status"');
    expect(source).toContain('"tipp"');
    expect(source).toContain('"fixiert"');
    expect(source).toContain('"gesperrt"');
    expect(source).toContain('name: "sichtbar_ab"');
    expect(source).toContain('name: "gueltig_bis"');
    expect(source).toContain('name: "letzter_tipp_am"');
    expect(source).toContain('name: "anzahl_tipps"');
    expect(source).toContain('name: "notiz"');
    expect(source).toContain("idx_hervorhebungen_eintrag");
    expect(source).toContain(
      "CREATE UNIQUE INDEX idx_hervorhebungen_eintrag ON hervorhebungen (instance, entity_typ, entity_id)",
    );
    expect(source).not.toContain("QUELLEN_REBUILD");
    expect(source).not.toContain("$http");
  });
});

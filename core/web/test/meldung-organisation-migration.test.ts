import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const MIGRATION_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "pocketbase",
  "pb_migrations",
  "1789646400_meldungen_organisation.js",
);

const migrationSource = readFileSync(MIGRATION_PATH, "utf8");

describe("1789646400_meldungen_organisation.js", () => {
  it("adds organisation to typ and the four new fields", () => {
    expect(migrationSource).toContain('findCollectionByNameOrId("meldungen")');
    expect(migrationSource).toContain('"organisation"');
    expect(migrationSource).toContain("organisation_name");
    expect(migrationSource).toContain("kontakt_name");
    expect(migrationSource).toContain("einwilligung_erfassung");
    expect(migrationSource).toContain("einwilligung_spielregeln");
    expect(migrationSource).toContain("new TextField");
    expect(migrationSource).toContain("new BoolField");
    expect(migrationSource).toMatch(/organisation_name[\s\S]*max:\s*500/);
    expect(migrationSource).toMatch(/kontakt_name[\s\S]*max:\s*200/);
  });

  it("does not mark consent booleans required", () => {
    expect(migrationSource).not.toMatch(
      /einwilligung_erfassung[\s\S]{0,120}required:\s*true/,
    );
    expect(migrationSource).not.toMatch(
      /einwilligung_spielregeln[\s\S]{0,120}required:\s*true/,
    );
  });
});

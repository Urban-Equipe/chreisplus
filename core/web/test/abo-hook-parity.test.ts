import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const HOOK_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "pocketbase",
  "pb_hooks",
  "abos.pb.js",
);

const MIGRATION_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "pocketbase",
  "pb_migrations",
  "1788868800_abos.js",
);

const hookSource = readFileSync(HOOK_PATH, "utf8");
const migrationSource = readFileSync(MIGRATION_PATH, "utf8");

describe("abos.pb.js email normalization hooks", () => {
  it("normalizes stored email on create for abos before e.next()", () => {
    const createHook = hookSource.match(
      /onRecordCreate\s*\(\s*\(e\)\s*=>\s*\{[\s\S]*?\}\s*,\s*"abos"\s*\)/,
    )?.[0];
    expect(createHook).toBeDefined();
    expect(createHook).toMatch(/e\.record\.getString\("email"\)/);
    expect(createHook).toMatch(/email\.trim\(\)\.toLowerCase\(\)/);
    expect(createHook).toMatch(
      /e\.record\.getString\("email"\)[\s\S]*e\.next\(\)/,
    );
  });

  it("normalizes stored email on update for abos before e.next()", () => {
    const updateHook = hookSource.match(
      /onRecordUpdate\s*\(\s*\(e\)\s*=>\s*\{[\s\S]*?\}\s*,\s*"abos"\s*\)/,
    )?.[0];
    expect(updateHook).toBeDefined();
    expect(updateHook).toMatch(/e\.record\.getString\("email"\)/);
    expect(updateHook).toMatch(/email\.trim\(\)\.toLowerCase\(\)/);
    expect(updateHook).toMatch(
      /e\.record\.getString\("email"\)[\s\S]*e\.next\(\)/,
    );
  });

});

describe("1788868800_abos.js migration source", () => {
  it("creates admin-only abos with normalized exact indexes", () => {
    expect(migrationSource).toContain('name: "abos"');
    expect(migrationSource).toContain("listRule: null");
    expect(migrationSource).toContain("viewRule: null");
    expect(migrationSource).toContain("createRule: null");
    expect(migrationSource).toContain("updateRule: null");
    expect(migrationSource).toContain("deleteRule: null");
    expect(migrationSource).toContain(
      "CREATE UNIQUE INDEX idx_abos_exact ON abos (lower(email), filter_version, filter_pfad, frequenz)",
    );
    expect(migrationSource).toContain(
      "CREATE INDEX idx_abos_pending ON abos (bestaetigt_am, created)",
    );
    expect(migrationSource).toContain(
      "CREATE INDEX idx_abos_due ON abos (bestaetigt_am, naechster_lauf_am)",
    );
  });

  it("locks filter_version to integer 1", () => {
    expect(migrationSource).toMatch(/filter_version[\s\S]*onlyInt:\s*true/);
    expect(migrationSource).toMatch(/filter_version[\s\S]*min:\s*1/);
    expect(migrationSource).toMatch(/filter_version[\s\S]*max:\s*1/);
  });

  it("allows hard_bounces zero without PocketBase required semantics", () => {
    expect(migrationSource).toMatch(/hard_bounces[\s\S]*onlyInt:\s*true/);
    expect(migrationSource).toMatch(/hard_bounces[\s\S]*min:\s*0/);
    expect(migrationSource).not.toMatch(
      /name:\s*"hard_bounces"[\s\S]*required:\s*true/,
    );
  });

  it("declares explicit system autodate created and updated fields for PB 0.40.2", () => {
    expect(migrationSource).toMatch(
      /name:\s*"created"[\s\S]*type:\s*"autodate"[\s\S]*system:\s*true[\s\S]*onCreate:\s*true[\s\S]*onUpdate:\s*false/,
    );
    expect(migrationSource).toMatch(
      /name:\s*"updated"[\s\S]*type:\s*"autodate"[\s\S]*system:\s*true[\s\S]*onCreate:\s*true[\s\S]*onUpdate:\s*true/,
    );
  });

  it("indexes pending cleanup on bestaetigt_am and created", () => {
    expect(migrationSource).toMatch(
      /CREATE INDEX idx_abos_pending ON abos \(bestaetigt_am, created\)/,
    );
  });
});

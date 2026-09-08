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

describe("abos.pb.js lease hook source", () => {
  it("registers a superuser-authenticated lease route", () => {
    expect(hookSource).toMatch(
      /routerAdd\(\s*["']POST["'],\s*["']\/api\/chreisplus\/abos\/\{id\}\/lease["']/,
    );
    expect(hookSource).toContain("requireSuperuserAuth");
  });

  it("uses app.runInTransaction for acquire and release", () => {
    expect(hookSource).toMatch(/runInTransaction\s*\(/);
    expect(hookSource).toMatch(/action\s*===\s*["']acquire["']/);
    expect(hookSource).toMatch(/action\s*===\s*["']release["']/);
  });

  it("acquires only when the lease is empty or expired", () => {
    expect(hookSource).toMatch(/versand_lease_token/);
    expect(hookSource).toMatch(/versand_lease_bis/);
    expect(hookSource).toMatch(/leaseExpired|expired|<=|getTime\(/);
  });

  it("releases only when the stored token equals the submitted token", () => {
    expect(hookSource).toMatch(
      /versand_lease_token[\s\S]*===[\s\S]*token|token[\s\S]*===[\s\S]*versand_lease_token/,
    );
  });

  it("returns only acquired or released booleans", () => {
    expect(hookSource).toContain("acquired");
    expect(hookSource).toContain("released");
    expect(hookSource).not.toMatch(/PATCH|patch/);
  });

  it("bounds lease expiry on the server", () => {
    expect(hookSource).toMatch(/LEASE_(MS|TTL|SECONDS|MINUTES)/);
  });
});

describe("1788868800_abos.js migration source", () => {
  it("creates admin-only abos with exact indexes", () => {
    expect(migrationSource).toContain('name: "abos"');
    expect(migrationSource).toContain("listRule: null");
    expect(migrationSource).toContain("viewRule: null");
    expect(migrationSource).toContain("createRule: null");
    expect(migrationSource).toContain("updateRule: null");
    expect(migrationSource).toContain("deleteRule: null");
    expect(migrationSource).toContain(
      "CREATE UNIQUE INDEX idx_abos_exact ON abos (email, filter_version, filter_pfad, frequenz)",
    );
    expect(migrationSource).toContain(
      "CREATE INDEX idx_abos_pending ON abos (bestaetigt_am, created)",
    );
    expect(migrationSource).toContain(
      "CREATE INDEX idx_abos_due ON abos (bestaetigt_am, naechster_lauf_am)",
    );
  });

  it("uses integer-only minimum-zero number fields", () => {
    expect(migrationSource).toMatch(/filter_version[\s\S]*onlyInt:\s*true/);
    expect(migrationSource).toMatch(/hard_bounces[\s\S]*onlyInt:\s*true/);
    expect(migrationSource).toMatch(/hard_bounces[\s\S]*min:\s*0/);
  });
});

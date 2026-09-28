import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pocketbaseRoot = fileURLToPath(
  new URL("../../pocketbase", import.meta.url),
);

describe("saison migration", () => {
  const source = readFileSync(
    join(pocketbaseRoot, "pb_migrations/1790583780_saison.js"),
    "utf8",
  );

  it("is admin-only with one season select per instance", () => {
    expect(source).toContain('name: "saison"');
    expect(source).toMatch(/listRule:\s*null/);
    expect(source).toMatch(/viewRule:\s*null/);
    expect(source).toMatch(/createRule:\s*null/);
    expect(source).toMatch(/updateRule:\s*null/);
    expect(source).toMatch(/deleteRule:\s*null/);
    const hinweisAt = source.indexOf('name: "hinweis"');
    const instanceAt = source.indexOf('name: "instance"');
    const saisonAt = source.indexOf('name: "saison"');
    expect(hinweisAt).toBeGreaterThan(0);
    expect(hinweisAt).toBeLessThan(instanceAt);
    expect(instanceAt).toBeLessThan(saisonAt);
    expect(source).toMatch(/name: "hinweis"[\s\S]{0,80}max:\s*500/);
    expect(source).toMatch(/name: "saison"[\s\S]{0,200}maxSelect:\s*1/);
    expect(source).toContain(
      'values: ["fruehling", "sommer", "herbst", "winter"]',
    );
    expect(source).toContain("idx_saison_instance");
    expect(source).toContain(
      "CREATE UNIQUE INDEX idx_saison_instance ON saison (instance)",
    );
    expect(source).toContain('name: "created"');
    expect(source).toContain('name: "updated"');
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pocketbaseRoot = fileURLToPath(
  new URL("../../pocketbase", import.meta.url),
);

describe("quellen_laeufe migration", () => {
  const source = readFileSync(
    join(pocketbaseRoot, "pb_migrations/1789747200_quellen_laeufe.js"),
    "utf8",
  );
  const hook = readFileSync(
    join(pocketbaseRoot, "pb_hooks/quellen_laeufe.pb.js"),
    "utf8",
  );

  it("is admin-only and does not store content documents", () => {
    expect(source).toContain('name: "quellen_laeufe"');
    expect(source).toMatch(/listRule:\s*null/);
    expect(source).toMatch(/viewRule:\s*null/);
    expect(source).toMatch(/createRule:\s*null/);
    expect(source).toMatch(/updateRule:\s*null/);
    expect(source).toMatch(/deleteRule:\s*null/);
    expect(source).toContain('name: "source_id"');
    expect(source).toContain('name: "instance"');
    expect(source).toContain('name: "gelaufen_am"');
    expect(source).toContain('name: "status"');
    expect(source).toContain('name: "health"');
    expect(source).toContain('name: "item_count"');
    expect(source).toContain('name: "previous_item_count"');
    expect(source).toContain('name: "error_message"');
    expect(source).toContain('name: "alerts"');
    expect(source).toContain('name: "source_url"');
    expect(source).toContain('name: "mail_sent"');
    expect(source).toContain('name: "mail_kind"');
    expect(source).not.toMatch(/mail_sent[\s\S]{0,80}required:\s*true/);
    expect(source).not.toMatch(/item_count[\s\S]{0,80}required:\s*true/);
    expect(source).toContain('type: "json"');
    expect(source).toContain("maxSize: 2000000");
    expect(source).toContain("idx_quellen_laeufe_source");
    expect(source).not.toContain("titel");
    expect(source).not.toContain("beschreibung");
  });

  it("prunes rows older than 90 days", () => {
    expect(hook).toContain('cronAdd("quellen-laeufe-prune"');
    expect(hook).toContain("0 3 * * *");
    expect(hook).toContain("90");
    expect(hook).toContain("quellen_laeufe");
    expect(hook).toContain("$app.delete");
    expect(hook).toContain("500");
    expect(hook).toMatch(/for\s*\(/);
    expect(hook).toContain("20");
  });
});

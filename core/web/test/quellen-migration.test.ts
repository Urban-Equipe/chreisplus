import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const pocketbaseRoot = fileURLToPath(
  new URL("../../pocketbase", import.meta.url),
);

const HINWEIS =
  "Vorsicht: Das Umschalten von «aktiv» startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.";

describe("quellen migration", () => {
  const source = readFileSync(
    join(pocketbaseRoot, "pb_migrations/1789862400_quellen.js"),
    "utf8",
  );

  it("is admin-only with the toggle fields and unique instance+source_id", () => {
    expect(source).toContain('name: "quellen"');
    expect(source).toMatch(/listRule:\s*null/);
    expect(source).toMatch(/viewRule:\s*null/);
    expect(source).toMatch(/createRule:\s*null/);
    expect(source).toMatch(/updateRule:\s*null/);
    expect(source).toMatch(/deleteRule:\s*null/);
    const hinweisAt = source.indexOf('name: "hinweis"');
    const sourceIdAt = source.indexOf('name: "source_id"');
    expect(hinweisAt).toBeGreaterThan(0);
    expect(hinweisAt).toBeLessThan(sourceIdAt);
    expect(source).toContain('name: "instance"');
    expect(source).toContain('name: "name"');
    expect(source).toContain('name: "organisation"');
    expect(source).toContain('name: "aktiv"');
    expect(source).not.toMatch(/name: "aktiv"[\s\S]{0,120}required:\s*true/);
    expect(source).toContain("idx_quellen_source");
    expect(source).toContain(
      "CREATE UNIQUE INDEX idx_quellen_source ON quellen (instance, source_id)",
    );
    expect(source).not.toContain("titel");
    expect(source).not.toContain("beschreibung");
  });

  it("caps hinweis at 500", () => {
    expect(source).toMatch(/name: "hinweis"[\s\S]{0,80}max:\s*500/);
  });
});

describe("quellen resync migration", () => {
  const resync = readFileSync(
    join(pocketbaseRoot, "pb_migrations/1789862460_quellen_resync.js"),
    "utf8",
  );

  it("re-saves quellen so hinweis stays a text column", () => {
    expect(resync).toContain('findCollectionByNameOrId("quellen")');
    expect(resync).toContain('getByName("hinweis")');
    expect(resync).toContain("TextField");
    expect(resync).toContain("app.save(collection)");
    expect(resync).not.toContain("required: true");
  });
});

describe("quellen hooks", () => {
  const hook = readFileSync(
    join(pocketbaseRoot, "pb_hooks/quellen.pb.js"),
    "utf8",
  );

  it("freezes the caution copy on create and update", () => {
    expect(hook).toContain("onRecordCreate");
    expect(hook).toContain("onRecordUpdate");
    expect(hook).toContain(HINWEIS);
    expect(hook).toMatch(/e\.record\.set\(\s*"hinweis"/);
  });

  it("matches the meldungen create pattern: set then next, no original()", () => {
    const createHook = hook.slice(
      hook.indexOf("onRecordCreate"),
      hook.indexOf("onRecordUpdate"),
    );
    expect(createHook).toContain("e.record.set(");
    expect(createHook).toContain('"hinweis"');
    expect(createHook).toContain(HINWEIS);
    expect(createHook).toContain("e.next()");
    expect(createHook).not.toContain("original()");
    expect(createHook).not.toContain("$http");
    expect(Buffer.byteLength(HINWEIS, "utf8")).toBeLessThanOrEqual(500);
  });

  it("logs create failures so empty data:{} is not silent", () => {
    expect(hook).toContain("onRecordAfterCreateError");
    expect(hook).toContain("quellen create failed");
  });

  it("posts the rebuild URL only when aktiv changes", () => {
    expect(hook).toContain("onRecordAfterUpdateSuccess");
    expect(hook).toContain("QUELLEN_REBUILD_URL");
    expect(hook).toContain("QUELLEN_REBUILD_TOKEN");
    expect(hook).toContain("$http.send");
    expect(hook).toContain("quellen.aktiv");
    expect(hook).toContain('getBool("aktiv")');
    expect(hook).toContain("original()");
  });
});

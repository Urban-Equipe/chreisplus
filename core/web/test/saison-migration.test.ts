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
    const fieldsStart = source.indexOf("fields: [");
    const fieldsEnd = source.indexOf("\n      ],", fieldsStart);
    const fieldsSource = source.slice(fieldsStart, fieldsEnd);
    const hinweisAt = fieldsSource.indexOf('name: "hinweis"');
    const instanceAt = fieldsSource.indexOf('name: "instance"');
    const saisonAt = fieldsSource.indexOf('name: "saison"');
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

describe("saison rebuild status migration", () => {
  const source = readFileSync(
    join(pocketbaseRoot, "pb_migrations/1790668800_saison_rebuild_status.js"),
    "utf8",
  );

  it("inserts the status fields before created and removes only those fields", () => {
    const createdLookup = source.indexOf('.indexOf("created")');
    const addAt = source.indexOf("addAt(");
    const statusAt = source.indexOf('name: "rebuild_status"');
    const hinweisAt = source.indexOf('name: "rebuild_hinweis"');
    expect(source).toContain('findCollectionByNameOrId("saison")');
    expect(createdLookup).toBeGreaterThan(0);
    expect(addAt).toBeGreaterThan(createdLookup);
    expect(statusAt).toBeGreaterThan(addAt);
    expect(hinweisAt).toBeGreaterThan(statusAt);
    expect(source).toContain('values: ["gestartet", "fehlgeschlagen"]');
    expect(source).toMatch(/name: "rebuild_status"[\s\S]{0,200}maxSelect:\s*1/);
    expect(source).toMatch(/name: "rebuild_hinweis"[\s\S]{0,80}max:\s*500/);
    expect(source).toContain('removeByName("rebuild_status")');
    expect(source).toContain('removeByName("rebuild_hinweis")');
    expect(source).not.toContain("app.delete(");
  });
});

const SAISON_HINWEIS =
  "Vorsicht: Das Ändern der Saison startet einen Neuaufbau der gesamten Website. Das kann einige Minuten dauern. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.";

describe("saison hooks", () => {
  const hook = readFileSync(
    join(pocketbaseRoot, "pb_hooks/saison.pb.js"),
    "utf8",
  );

  it("freezes the caution copy on create and update", () => {
    expect(hook).toContain("onRecordCreate");
    expect(hook).toContain("onRecordUpdate");
    expect(hook).toContain(SAISON_HINWEIS);
    expect(hook).toMatch(/e\.record\.set\(\s*"hinweis"/);
    expect(Buffer.byteLength(SAISON_HINWEIS, "utf8")).toBeLessThanOrEqual(500);
  });

  it("does not POST a rebuild when creating a row", () => {
    const createHook = hook.slice(
      hook.indexOf("onRecordCreate"),
      hook.indexOf("onRecordUpdate"),
    );
    expect(createHook).toContain("e.record.set(");
    expect(createHook).toContain(SAISON_HINWEIS);
    expect(createHook).toContain("e.next()");
    expect(createHook).not.toContain("$http");
    expect(createHook).not.toContain("original()");
  });

  it("does not write rebuild fields while freezing hinweis", () => {
    const createHook = hook.slice(
      hook.indexOf("onRecordCreate"),
      hook.indexOf("onRecordUpdate"),
    );
    const updateHook = hook.slice(
      hook.indexOf("onRecordUpdate"),
      hook.indexOf("onRecordAfterUpdateSuccess"),
    );
    expect(createHook).not.toContain("rebuild_status");
    expect(createHook).not.toContain("rebuild_hinweis");
    expect(updateHook).not.toContain("rebuild_status");
    expect(updateHook).not.toContain("rebuild_hinweis");
  });

  it("records whether the rebuild POST was accepted", () => {
    const after = hook.slice(hook.indexOf("onRecordAfterUpdateSuccess"));
    const guardAt = after.indexOf("if (!saisonChanged)");
    const sendAt = after.indexOf("$http.send");
    const reentryAt = after.indexOf("$app.store()");
    const storeSetAt = after.indexOf("$app.store().set(");
    const saveAt = after.indexOf("e.app.save");
    const finallyAt = after.indexOf("finally");
    const storeRemoveAt = after.indexOf("$app.store().remove(");
    expect(guardAt).toBeGreaterThan(0);
    expect(sendAt).toBeGreaterThan(guardAt);
    expect(after).toContain("$app.store()");
    expect(reentryAt).toBeGreaterThan(0);
    expect(reentryAt).toBeLessThan(sendAt);
    expect(storeSetAt).toBeGreaterThan(0);
    expect(storeSetAt).toBeLessThan(saveAt);
    expect(finallyAt).toBeGreaterThan(saveAt);
    expect(storeRemoveAt).toBeGreaterThan(finallyAt);
    expect(after.slice(finallyAt, after.indexOf("}", finallyAt))).toContain(
      "$app.store().remove(",
    );
    expect(after).toContain("original()");
    expect(after).toContain('getString("saison")');
    expect(after).toContain('getString("instance")');
    expect(after).toContain('reason: "saison"');
    expect(after).toContain("QUELLEN_REBUILD_URL");
    expect(after).toContain("QUELLEN_REBUILD_TOKEN");
    expect(after).toContain("statusCode");
    expect(after).toContain('e.app.findRecordById("saison"');
    expect(after).toContain('current.getString("saison") !== postedSaison');
    expect(after).toContain("e.app.save(current)");
    expect(after).not.toContain("e.app.save(e.record)");
    expect(after).toContain("$app.logger().error");
    expect(after).toContain(
      "Neuaufbau wurde angefordert. Bis der neue Stand live ist, bleibt die bisherige Version sichtbar.",
    );
    expect(after).toContain(
      "Neuaufbau nicht gestartet: QUELLEN_REBUILD_URL ist nicht gesetzt.",
    );
    expect(after).toContain("Neuaufbau nicht gestartet: ");
    expect(after).toContain('set("rebuild_status"');
    expect(after).toContain('set("rebuild_hinweis"');
    expect(after).not.toContain("quellen.aktiv");
  });
});

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { loadEntities } from "../src/lib/load-entities";
import { validateEntity } from "../src/lib/validate";

const parkPath = fileURLToPath(
  new URL(
    "./fixtures/mini-instance/data/treffpunkte/src-a/tp_park.json",
    import.meta.url,
  ),
);
const invalidRoot = fileURLToPath(
  new URL("./fixtures/invalid-instance", import.meta.url),
);

describe("validateEntity", () => {
  it("accepts a schema-valid treffpunkt", () => {
    const doc = JSON.parse(readFileSync(parkPath, "utf8")) as Record<
      string,
      unknown
    >;
    expect(() => validateEntity(doc, "treffpunkt")).not.toThrow();
  });

  it("rejects additional properties", () => {
    const doc = JSON.parse(readFileSync(parkPath, "utf8")) as Record<
      string,
      unknown
    >;
    doc.nope = true;
    expect(() => validateEntity(doc, "treffpunkt")).toThrow(/additional/);
  });
});

describe("loadEntities schema gate", () => {
  it("throws on invalid-instance", () => {
    expect(() => loadEntities(invalidRoot)).toThrow();
  });
});

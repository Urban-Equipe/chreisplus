import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildInventory,
  loadRunReport,
  sourceHealthRows,
} from "../src/lib/inventory";
import { loadEntities } from "../src/lib/load-entities";

const mini = fileURLToPath(
  new URL("./fixtures/mini-instance", import.meta.url),
);

describe("diagnosis data for the page", () => {
  it("exposes Bestand and last-run numbers the template must print", () => {
    const inv = buildInventory(loadEntities(mini));
    const report = loadRunReport(mini);
    expect(inv.byEntitaet.organisation).toBe(1);
    expect(report?.new).toBe(3);
    expect(inv.total).not.toBe(report?.new);
  });

  it("exposes per-source harvest health the template must print", () => {
    const report = loadRunReport(mini);
    expect(report).not.toBeNull();
    expect(sourceHealthRows(report!)).toEqual([
      {
        id: "src-a",
        status: "ok",
        health: "ok",
        itemCount: 3,
      },
    ]);
  });
});

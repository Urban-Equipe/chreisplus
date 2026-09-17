import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import {
  buildInventory,
  loadRunReport,
  sourceHealthRows,
} from "../src/lib/inventory";
import { loadEntities } from "../src/lib/load-entities";
import type { RunReport } from "../src/lib/types";

const mini = fileURLToPath(
  new URL("./fixtures/mini-instance", import.meta.url),
);

describe("buildInventory", () => {
  it("matches glob counts on the mini-instance", () => {
    const inv = buildInventory(loadEntities(mini));
    expect(inv.total).toBe(6);
    expect(inv.byEntitaet.treffpunkt).toBe(1);
    expect(inv.byEntitaet.aktivitaet).toBe(3);
    expect(inv.byEntitaet.ressource).toBe(1);
    expect(inv.byEntitaet.organisation).toBe(1);
    expect(inv.bySource["src-a"]).toBe(6);
    expect(inv.lastSeenSet).toBe(5);
    expect(inv.lastSeenMissing).toBe(1);
  });
});

describe("loadRunReport", () => {
  it("reads new/changed/removed from the fixture report", () => {
    const report = loadRunReport(mini);
    expect(report?.new).toBe(3);
    expect(report?.changed).toBe(0);
    expect(report?.removed).toBe(0);
    expect(report?.skipped).toBe(0);
    expect(report?.duration).toBe(1.5);
  });

  it("returns null when run-report.json is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-noreport-"));
    expect(loadRunReport(dir)).toBeNull();
  });

  it("throws when run-report.json is not a valid report object", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-badreport-"));
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(join(dir, "state", "run-report.json"), '{"nope": true}\n');
    expect(() => loadRunReport(dir)).toThrow(/run-report/);
  });
});

describe("sourceHealthRows", () => {
  it("maps source health rows and treats missing health as null", () => {
    const report = loadRunReport(mini);
    expect(report).not.toBeNull();
    const rows = sourceHealthRows(report!);
    expect(rows[0]).toEqual({
      id: "src-a",
      status: "ok",
      health: "ok",
      itemCount: 3,
    });
  });

  it("treats omitted health as null", () => {
    const report: RunReport = {
      new: 0,
      changed: 0,
      removed: 0,
      errors: [],
      skipped: 0,
      duration: 0,
      sources: [{ id: "src-b", status: "ok" }],
      alerts: [],
    };
    expect(sourceHealthRows(report)).toEqual([
      {
        id: "src-b",
        status: "ok",
        health: null,
        itemCount: null,
      },
    ]);
  });
});

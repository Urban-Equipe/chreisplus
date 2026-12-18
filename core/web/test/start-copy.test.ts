import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { loadStartCopy } from "../src/lib/start/copy";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function tmpInstance(yml: string | null): string {
  const dir = mkdtempSync(join(tmpdir(), "cp-start-"));
  dirs.push(dir);
  if (yml !== null) {
    writeFileSync(join(dir, "start.yml"), yml, "utf8");
  }
  return dir;
}

describe("loadStartCopy", () => {
  it("returns null when the instance has no start copy", () => {
    expect(loadStartCopy(tmpInstance(null))).toBeNull();
  });

  it("reads titel and untertitel", () => {
    expect(
      loadStartCopy(
        tmpInstance('titel: "Was gibt es?"\nuntertitel: "Finde es."\n'),
      ),
    ).toEqual({
      titel: "Was gibt es?",
      untertitel: "Finde es.",
      empfohlen: null,
      metaTitel: null,
      metaBeschreibung: null,
    });
  });

  it("reads optional search-result copy", () => {
    const copy = loadStartCopy(
      tmpInstance(
        'titel: "Was gibt es?"\nuntertitel: "Finde es."\nmeta_titel: "Chreis+ – Mitmachen"\nmeta_beschreibung: "Alles zum Mitmachen."\n',
      ),
    );
    expect(copy?.metaTitel).toBe("Chreis+ – Mitmachen");
    expect(copy?.metaBeschreibung).toBe("Alles zum Mitmachen.");
  });

  it("reads an optional empfohlen line", () => {
    expect(
      loadStartCopy(
        tmpInstance(
          'titel: "Was gibt es?"\nuntertitel: "Finde es."\nempfohlen: "Empfohlen für Zürich"\n',
        ),
      )?.empfohlen,
    ).toBe("Empfohlen für Zürich");
  });

  it("returns null when either line is missing", () => {
    expect(loadStartCopy(tmpInstance("titel: Nur Titel\n"))).toBeNull();
  });
});

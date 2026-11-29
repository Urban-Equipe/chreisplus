import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { resetEntityCache } from "../src/lib/load-entities";
import {
  formatErfassteEntitaeten,
  loadQuellenverzeichnis,
  QUELLEN_EMPTY,
  QUELLEN_INTRO,
  sourceTypeLabel,
} from "../src/lib/quellen/register";

const mini = fileURLToPath(
  new URL("./fixtures/mini-instance", import.meta.url),
);

function tmpInstance(): string {
  return mkdtempSync(join(tmpdir(), "chreisplus-quellen-"));
}

function writeQuelle(
  instanceDir: string,
  fileName: string,
  body: string,
): void {
  mkdirSync(join(instanceDir, "quellen"), { recursive: true });
  writeFileSync(join(instanceDir, "quellen", fileName), body, "utf8");
}

const BASE_FIELDS = `
adapter: rest
frequenz: taeglich
external_id: id
mapping:
  titel: title
lizenz: cc0
bildrechte: keine
`;

describe("quellen copy constants", () => {
  it("locks the public sentences", () => {
    expect(QUELLEN_INTRO).toBe(
      "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.",
    );
    expect(QUELLEN_EMPTY).toBe(
      "Zurzeit sind keine aktiven Quellen eingetragen.",
    );
  });
});

describe("sourceTypeLabel", () => {
  it("uses list labels plus Organisation", () => {
    expect(sourceTypeLabel("treffpunkt")).toBe("Treffpunkt");
    expect(sourceTypeLabel("aktivitaet")).toBe("Aktivität");
    expect(sourceTypeLabel("ressource")).toBe("Ressource");
    expect(sourceTypeLabel("organisation")).toBe("Organisation");
  });
});

describe("formatErfassteEntitaeten", () => {
  it("omits zero types and returns null when all are zero", () => {
    expect(
      formatErfassteEntitaeten({
        treffpunkt: 12,
        aktivitaet: 4,
        ressource: 0,
      }),
    ).toBe("12 Treffpunkte | 4 Aktivitäten");
    expect(
      formatErfassteEntitaeten({
        treffpunkt: 0,
        aktivitaet: 0,
        ressource: 0,
      }),
    ).toBeNull();
  });
});

describe("loadQuellenverzeichnis", () => {
  it("returns [] when quellen/ is missing", () => {
    expect(loadQuellenverzeichnis(tmpInstance())).toEqual([]);
  });

  it("returns [] when every source is inactive", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "off.yml",
      `id: off
name: Off
organisation:
  name: Off Org
entitaet: treffpunkt
url: https://example.org
aktiv: false
${BASE_FIELDS}`,
    );
    expect(loadQuellenverzeichnis(dir)).toEqual([]);
  });

  it("throws on invalid YAML and on missing required fields", () => {
    const invalid = tmpInstance();
    writeQuelle(invalid, "bad.yml", ":::\n");
    expect(() => loadQuellenverzeichnis(invalid)).toThrow();

    const missing = tmpInstance();
    writeQuelle(
      missing,
      "no-id.yml",
      `name: X
organisation:
  name: Org
entitaet: treffpunkt
url: https://example.org
aktiv: true
${BASE_FIELDS}`,
    );
    expect(() => loadQuellenverzeichnis(missing)).toThrow(/id/);
  });

  it("groups Test Org sources on one card and skips inactive siblings", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "programm.yml",
      `id: programm
name: Test Programm
organisation:
  name: Test Org
  website: https://example.org
entitaet: aktivitaet
url: file:programm.html
aktiv: true
${BASE_FIELDS}`,
    );
    writeQuelle(
      dir,
      "orte.yml",
      `id: orte
name: Test Orte
organisation:
  name: Test Org
entitaet: treffpunkt
url: file:treffpunkte.json
aktiv: true
${BASE_FIELDS}`,
    );
    writeQuelle(
      dir,
      "andere.yml",
      `id: andere
name: Andere Quelle
organisation:
  name: Andere Org
entitaet: ressource
url: https://example.org/andere
aktiv: true
${BASE_FIELDS}`,
    );
    writeQuelle(
      dir,
      "tot.yml",
      `id: tot
name: Tote Quelle
organisation:
  name: Test Org
entitaet: treffpunkt
url: https://example.org/tot
aktiv: false
${BASE_FIELDS}`,
    );
    const cards = loadQuellenverzeichnis(dir);
    expect(cards.map((c) => c.name)).toEqual(["Andere Org", "Test Org"]);
    const testOrg = cards.find((c) => c.name === "Test Org");
    expect(testOrg).toBeDefined();
    expect(testOrg!.website).toBe("https://example.org");
    expect(testOrg!.sources.map((s) => s.name)).toEqual([
      "Test Orte",
      "Test Programm",
    ]);
    expect(testOrg!.sources.map((s) => s.id)).toEqual(["orte", "programm"]);
    expect(testOrg!.sources.every((s) => s.href === null)).toBe(true);
    expect(JSON.stringify(testOrg)).not.toMatch(
      /"adapter"|"lizenz"|"frequenz"|"mapping"/,
    );
  });

  it("prefers public_url and keeps http(s) url, never file:", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "open.yml",
      `id: open
name: Open
organisation:
  name: Stadt
entitaet: treffpunkt
url: https://ogd.example.org/wfs?SERVICE=WFS
public_url: https://data.example.org/dataset
aktiv: true
${BASE_FIELDS}`,
    );
    writeQuelle(
      dir,
      "site.yml",
      `id: site
name: Site
organisation:
  name: Verein
entitaet: aktivitaet
url: https://verein.example.org/kalender
aktiv: true
${BASE_FIELDS}`,
    );
    const cards = loadQuellenverzeichnis(dir);
    const stadt = cards.find((c) => c.name === "Stadt");
    const verein = cards.find((c) => c.name === "Verein");
    expect(stadt!.sources[0].href).toBe("https://data.example.org/dataset");
    expect(verein!.sources[0].href).toBe("https://verein.example.org/kalender");
  });

  it("does not emit file: public_url as href and stores non-http websites as null", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "local.yml",
      `id: local
name: Local
organisation:
  name: Datei Org
  website: ftp://files.example.org
entitaet: treffpunkt
url: file:treffpunkte.json
public_url: file:/tmp/catalog.html
aktiv: true
${BASE_FIELDS}`,
    );
    writeQuelle(
      dir,
      "fallback.yml",
      `id: fallback
name: Fallback
organisation:
  name: Mixed Org
  website: javascript:alert(1)
entitaet: aktivitaet
url: https://mixed.example.org/kalender
public_url: file:programm.html
aktiv: true
${BASE_FIELDS}`,
    );
    const cards = loadQuellenverzeichnis(dir);
    const datei = cards.find((c) => c.name === "Datei Org");
    const mixed = cards.find((c) => c.name === "Mixed Org");
    expect(datei!.website).toBeNull();
    expect(datei!.sources[0].href).toBeNull();
    expect(JSON.stringify(datei)).not.toContain("file:");
    expect(mixed!.website).toBeNull();
    expect(mixed!.sources[0].href).toBe("https://mixed.example.org/kalender");
    expect(JSON.stringify(mixed)).not.toContain("file:");
  });

  it("treats unparseable source_runs stands as null", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "a.yml",
      `id: a
name: A
organisation:
  name: Org
entitaet: treffpunkt
url: https://example.org
aktiv: true
${BASE_FIELDS}`,
    );
    mkdirSync(join(dir, "state"));
    writeFileSync(
      join(dir, "state", "source_runs.json"),
      JSON.stringify({ a: "not-a-date" }),
    );
    const card = loadQuellenverzeichnis(dir)[0];
    expect(card.stand).toBeNull();
    expect(card.sources[0].stand).toBeNull();
  });

  it("takes first non-empty website and quartier in de-sorted source order", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "z.yml",
      `id: z
name: Zeta
organisation:
  name: Grupp
  website: https://zeta.example.org
  quartier: Seefeld
entitaet: treffpunkt
url: https://example.org/z
aktiv: true
${BASE_FIELDS}`,
    );
    writeQuelle(
      dir,
      "a.yml",
      `id: a
name: Alpha
organisation:
  name: Grupp
entitaet: aktivitaet
url: https://example.org/a
aktiv: true
${BASE_FIELDS}`,
    );
    const card = loadQuellenverzeichnis(dir)[0];
    expect(card.website).toBe("https://zeta.example.org");
    expect(card.quartier).toBe("Seefeld");
  });

  it("joins source_runs stands and picks the latest organisation stand", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "alt.yml",
      `id: alt
name: Alt
organisation:
  name: Org
entitaet: treffpunkt
url: https://example.org/alt
aktiv: true
${BASE_FIELDS}`,
    );
    writeQuelle(
      dir,
      "neu.yml",
      `id: neu
name: Neu
organisation:
  name: Org
entitaet: aktivitaet
url: https://example.org/neu
aktiv: true
${BASE_FIELDS}`,
    );
    mkdirSync(join(dir, "state"));
    writeFileSync(
      join(dir, "state", "source_runs.json"),
      JSON.stringify({
        alt: "2026-01-01T03:00:00+01:00",
        neu: "2026-06-15T03:00:00+02:00",
      }),
    );
    const card = loadQuellenverzeichnis(dir)[0];
    expect(card.sources.find((s) => s.id === "alt")!.stand).toBe(
      "2026-01-01T03:00:00+01:00",
    );
    expect(card.sources.find((s) => s.id === "neu")!.stand).toBe(
      "2026-06-15T03:00:00+02:00",
    );
    expect(card.stand).toBe("2026-06-15T03:00:00+02:00");
  });

  it("omits stands when source_runs.json is missing", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "a.yml",
      `id: a
name: A
organisation:
  name: Org
entitaet: treffpunkt
url: https://example.org
aktiv: true
${BASE_FIELDS}`,
    );
    const card = loadQuellenverzeichnis(dir)[0];
    expect(card.stand).toBeNull();
    expect(card.sources[0].stand).toBeNull();
  });

  it("counts catalogue entities per source and ignores organisation JSON", () => {
    const dir = tmpInstance();
    cpSync(mini, dir, { recursive: true });
    writeQuelle(
      dir,
      "src-a.yml",
      `id: src-a
name: Mini Quelle
organisation:
  name: Mini Org
entitaet: treffpunkt
url: https://example.org
aktiv: true
${BASE_FIELDS}`,
    );
    resetEntityCache();
    const card = loadQuellenverzeichnis(dir)[0];
    expect(card.counts).toEqual({
      treffpunkt: 1,
      aktivitaet: 3,
      ressource: 1,
    });
    expect(formatErfassteEntitaeten(card.counts)).toBe(
      "1 Treffpunkte | 3 Aktivitäten | 1 Ressourcen",
    );
  });

  it("hides a YAML-active source that the snapshot marks false", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "on.yml",
      `id: on
name: On
organisation:
  name: On Org
entitaet: treffpunkt
url: https://example.org
aktiv: true
${BASE_FIELDS}`,
    );
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "quellen_aktiv.json"),
      JSON.stringify({ instance: "tmp", quellen: { on: false } }),
      "utf8",
    );
    expect(loadQuellenverzeichnis(dir)).toEqual([]);
  });

  it("keeps YAML aktiv when the snapshot has no key for that source", () => {
    const dir = tmpInstance();
    writeQuelle(
      dir,
      "on.yml",
      `id: on
name: On
organisation:
  name: On Org
entitaet: treffpunkt
url: https://example.org
aktiv: true
${BASE_FIELDS}`,
    );
    mkdirSync(join(dir, "state"), { recursive: true });
    writeFileSync(
      join(dir, "state", "quellen_aktiv.json"),
      JSON.stringify({ instance: "tmp", quellen: { other: true } }),
      "utf8",
    );
    expect(loadQuellenverzeichnis(dir)).toHaveLength(1);
  });
});

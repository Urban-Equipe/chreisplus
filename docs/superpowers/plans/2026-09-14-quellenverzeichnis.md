# Quellenverzeichnis Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a public Quellenverzeichnis at `/de/quellen/` with a footer link, organisation cards, and nested active sources, generated from the Quellregister at Astro build time.

**Architecture:** No Python pipeline change. `loadQuellenverzeichnis(instanceDir)` reads `quellen/*.yml`, keeps `aktiv: true`, groups by exact `organisation.name`, joins `state/source_runs.json` and `loadEntities()` counts, and returns card models. A static Astro page renders `QuelleOrgCard` components. `SiteFuss` and `fussLocs` gain one link. Proof instance remains `core/beispiel-stadt` (CI via `CHREISPLUS_BEISPIEL_BUILD`); local `npm test` stays on mini-instance.

**Tech Stack:** Astro 7, TypeScript, Vitest, package `yaml` (already in `core/web`), existing `core/web` build harness.

## Global Constraints

- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`.
- Proof instance for CI remains `core/beispiel-stadt`.
- Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`.
- Do not change the Python pipeline.
- Do not reuse `EntryCard`.
- Do not show adapter, Frequenz, Lizenz, Selektoren, or Mapping on the page.
- Do not call `formatStandVisible(null)` on this page (`Stand unbekannt` must not appear).
- External links stay same-tab (no `target="_blank"`).
- German UI copy only, exact strings as specified below.
- Do not modify or commit unrelated dirty files (`.superpowers/sdd/progress.md`, `.impeccable/`, `package-lock.json`).

---

## File Map

- `core/web/src/lib/quellen/register.ts` — load, group, join, public href, count line, type labels, page copy constants
- `core/web/test/quellen-register.test.ts` — helper unit tests (always run)
- `core/web/src/components/SiteFuss.astro` — footer link Quellenverzeichnis
- `core/web/src/lib/fuss/sitemap.ts` — `fussLocs` includes `/de/quellen/`
- `core/web/test/site-fuss.test.ts` — link order
- `core/web/test/fuss-sitemap.test.ts` — loc order
- `docs/superpowers/specs/2026-09-10-site-footer-design.md` — drop the Quellenverzeichnis non-goal; add the footer link
- `core/web/src/components/QuelleOrgCard.astro` — one organisation card
- `core/web/src/styles/quellen.css` — card + source list, no new colours
- `core/web/src/pages/de/quellen/index.astro` — static page
- `core/web/test/public-forms.test.ts` — mini build: empty page + footer href + sitemap
- `core/web/test/build-diagnosis.test.ts` — mini build sitemap loc
- `core/web/test/detail.test.ts` — `buildSeoFiles` loc list
- `core/web/test/reference-layout.test.ts` — detail-prose shell
- `core/web/test/build-beispiel.test.ts` — CI: Test Org card on beispiel-stadt
- `core/web/test/touch-targets.test.ts` — source-row link min-height

---

### Task 1: `loadQuellenverzeichnis`

**Files:**
- Create: `core/web/test/quellen-register.test.ts`
- Create: `core/web/src/lib/quellen/register.ts`

**Interfaces:**
- Consumes: `loadEntities(instanceDir)` from `core/web/src/lib/load-entities.ts`; `LIST_HEADING` and `TYPE_LABEL` from `core/web/src/lib/liste/constants.ts`; `EntityType` from `core/web/src/lib/types.ts`; `parse` from `yaml`
- Produces:
  - `export type QuelleSourceRow = { id: string; name: string; entitaet: EntityType; href: string | null; stand: string | null }`
  - `export type QuelleOrgCardModel = { name: string; website: string | null; quartier: string | null; stand: string | null; counts: { treffpunkt: number; aktivitaet: number; ressource: number }; sources: QuelleSourceRow[] }`
  - `export function loadQuellenverzeichnis(instanceDir: string): QuelleOrgCardModel[]`
  - `export function formatErfassteEntitaeten(counts: QuelleOrgCardModel["counts"]): string | null`
  - `export function sourceTypeLabel(entitaet: EntityType): string`
  - `export const QUELLEN_INTRO = "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden."`
  - `export const QUELLEN_EMPTY = "Zurzeit sind keine aktiven Quellen eingetragen."`

- [ ] **Step 1: Write the failing tests**

Create `core/web/test/quellen-register.test.ts`:

```ts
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
    ).toBe("12 Treffpunkte · 4 Aktivitäten");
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
      "1 Treffpunkte · 3 Aktivitäten · 1 Ressourcen",
    );
  });
});
```

Note: mini-instance currently has three Aktivitäten (`ak_woche`, `ak_verein`, `ak_kurs`). If `build-diagnosis` later copies an extra Aktivität into the **shared** mini fixture, this count test still copies `mini` as it is at test time. Do not hardcode beispiel-stadt inventory. If the mini fixture gains files, update the three integers in this test to match `loadEntities(mini)` filtered by `source === "src-a"` and catalogue types — not the other way around.

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
cd core/web && npx vitest run test/quellen-register.test.ts
```

Expected: FAIL with `Cannot find module '../src/lib/quellen/register'` (or equivalent).

- [ ] **Step 3: Write the helper**

Create `core/web/src/lib/quellen/register.ts`:

```ts
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

import { LIST_HEADING, TYPE_LABEL } from "../liste/constants";
import { loadEntities } from "../load-entities";
import type { EntityType } from "../types";

export const QUELLEN_INTRO =
  "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.";
export const QUELLEN_EMPTY =
  "Zurzeit sind keine aktiven Quellen eingetragen.";

const CATALOGUE_TYPES = ["treffpunkt", "aktivitaet", "ressource"] as const;

export type QuelleSourceRow = {
  id: string;
  name: string;
  entitaet: EntityType;
  href: string | null;
  stand: string | null;
};

export type QuelleOrgCardModel = {
  name: string;
  website: string | null;
  quartier: string | null;
  stand: string | null;
  counts: {
    treffpunkt: number;
    aktivitaet: number;
    ressource: number;
  };
  sources: QuelleSourceRow[];
};

type RawSource = {
  id: string;
  name: string;
  organisationName: string;
  entitaet: EntityType;
  url: string;
  public_url: string | null;
  website: string | null;
  quartier: string | null;
};

function isEntityType(value: unknown): value is EntityType {
  return (
    value === "treffpunkt" ||
    value === "aktivitaet" ||
    value === "ressource" ||
    value === "organisation"
  );
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function publicHref(publicUrl: string | null, url: string): string | null {
  if (publicUrl !== null) {
    return publicUrl;
  }
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }
  return null;
}

function deCompare(a: string, b: string): number {
  return a.localeCompare(b, "de");
}

function loadSourceRuns(instanceDir: string): Record<string, string> {
  const path = join(instanceDir, "state", "source_runs.json");
  if (!existsSync(path)) {
    return {};
  }
  const data = JSON.parse(readFileSync(path, "utf8")) as unknown;
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`source_runs.json must be a mapping: ${path}`);
  }
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    out[key] = String(value);
  }
  return out;
}

function latestStand(stands: (string | null)[]): string | null {
  let best: string | null = null;
  let bestMs = Number.NEGATIVE_INFINITY;
  for (const stand of stands) {
    if (stand === null) {
      continue;
    }
    const ms = Date.parse(stand);
    if (Number.isNaN(ms)) {
      continue;
    }
    if (ms > bestMs) {
      best = stand;
      bestMs = ms;
    }
  }
  return best;
}

function parseQuelleFile(path: string): { aktiv: boolean; source: RawSource } {
  const raw = parse(readFileSync(path, "utf8")) as unknown;
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`${path}: expected mapping`);
  }
  const doc = raw as Record<string, unknown>;
  const org = doc.organisation;
  if (org === null || typeof org !== "object" || Array.isArray(org)) {
    throw new Error(`${path}: missing organisation.name`);
  }
  const orgRec = org as Record<string, unknown>;
  if (typeof doc.id !== "string" || doc.id.length === 0) {
    throw new Error(`${path}: missing id`);
  }
  if (typeof doc.name !== "string" || doc.name.length === 0) {
    throw new Error(`${path}: missing name`);
  }
  if (typeof orgRec.name !== "string" || orgRec.name.length === 0) {
    throw new Error(`${path}: missing organisation.name`);
  }
  if (typeof doc.aktiv !== "boolean") {
    throw new Error(`${path}: missing aktiv`);
  }
  if (!isEntityType(doc.entitaet)) {
    throw new Error(`${path}: missing entitaet`);
  }
  if (typeof doc.url !== "string") {
    throw new Error(`${path}: missing url`);
  }
  return {
    aktiv: doc.aktiv,
    source: {
      id: doc.id,
      name: doc.name,
      organisationName: orgRec.name,
      entitaet: doc.entitaet,
      url: doc.url,
      public_url: nonEmptyString(doc.public_url),
      website: nonEmptyString(orgRec.website),
      quartier: nonEmptyString(orgRec.quartier),
    },
  };
}

export function sourceTypeLabel(entitaet: EntityType): string {
  if (entitaet === "organisation") {
    return "Organisation";
  }
  return TYPE_LABEL[entitaet];
}

export function formatErfassteEntitaeten(
  counts: QuelleOrgCardModel["counts"],
): string | null {
  const parts: string[] = [];
  for (const type of CATALOGUE_TYPES) {
    const n = counts[type];
    if (n > 0) {
      parts.push(`${n} ${LIST_HEADING[type]}`);
    }
  }
  return parts.length === 0 ? null : parts.join(" · ");
}

export function loadQuellenverzeichnis(
  instanceDir: string,
): QuelleOrgCardModel[] {
  const dir = join(instanceDir, "quellen");
  if (!existsSync(dir) || !statSync(dir).isDirectory()) {
    return [];
  }
  const files = readdirSync(dir)
    .filter((name) => name.endsWith(".yml"))
    .sort()
    .map((name) => join(dir, name));
  const active: RawSource[] = [];
  for (const path of files) {
    const parsed = parseQuelleFile(path);
    if (parsed.aktiv) {
      active.push(parsed.source);
    }
  }
  if (active.length === 0) {
    return [];
  }
  const runs = loadSourceRuns(instanceDir);
  const emptyCounts = () => ({
    treffpunkt: 0,
    aktivitaet: 0,
    ressource: 0,
  });
  const countsBySource: Record<string, QuelleOrgCardModel["counts"]> = {};
  for (const entity of loadEntities(instanceDir)) {
    if (
      entity.entitaet === "treffpunkt" ||
      entity.entitaet === "aktivitaet" ||
      entity.entitaet === "ressource"
    ) {
      const bucket = (countsBySource[entity.source] ??= emptyCounts());
      bucket[entity.entitaet] += 1;
    }
  }
  const groups = new Map<string, RawSource[]>();
  for (const source of active) {
    const list = groups.get(source.organisationName) ?? [];
    list.push(source);
    groups.set(source.organisationName, list);
  }
  const cards: QuelleOrgCardModel[] = [];
  for (const [name, members] of groups) {
    members.sort((a, b) => deCompare(a.name, b.name));
    const website =
      members.map((m) => m.website).find((v) => v !== null) ?? null;
    const quartier =
      members.map((m) => m.quartier).find((v) => v !== null) ?? null;
    const sources: QuelleSourceRow[] = members.map((m) => ({
      id: m.id,
      name: m.name,
      entitaet: m.entitaet,
      href: publicHref(m.public_url, m.url),
      stand: runs[m.id] ?? null,
    }));
    const counts = emptyCounts();
    for (const row of sources) {
      const add = countsBySource[row.id];
      if (add) {
        counts.treffpunkt += add.treffpunkt;
        counts.aktivitaet += add.aktivitaet;
        counts.ressource += add.ressource;
      }
    }
    cards.push({
      name,
      website,
      quartier,
      stand: latestStand(sources.map((s) => s.stand)),
      counts,
      sources,
    });
  }
  cards.sort((a, b) => deCompare(a.name, b.name));
  return cards;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run:

```bash
cd core/web && npx vitest run test/quellen-register.test.ts
```

Expected: PASS.

If the mini count test fails because the fixture has a different Aktivität count, recompute from `loadEntities(mini)` (`source === "src-a"`, catalogue types only) and update only those three integers.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/quellen/register.ts core/web/test/quellen-register.test.ts
git commit -m "$(cat <<'EOF'
feat(web): group active sources into Quellenverzeichnis card models

Read the Quellregister at build time so the public directory cannot
drift from YAML.
EOF
)"
```

---

### Task 2: Footer link and sitemap

**Files:**
- Modify: `core/web/src/components/SiteFuss.astro` (the `<nav class="site-fuss__links">` block)
- Modify: `core/web/src/lib/fuss/sitemap.ts`
- Modify: `core/web/test/site-fuss.test.ts`
- Modify: `core/web/test/fuss-sitemap.test.ts`
- Modify: `core/web/test/detail.test.ts` (`buildSeoFiles` expected loc lists that currently end `…/de/open-data/` then entity locs)
- Modify: `docs/superpowers/specs/2026-09-10-site-footer-design.md` §2 non-goals and §4.1

**Interfaces:**
- Consumes: `SiteFuss` prop `base: string` (unchanged); `fussLocs(base: string, site: string | null): string[]`
- Produces: footer link text `Quellenverzeichnis` with `href={`${base}de/quellen/`}` between Open Data and Fehlende Quelle melden?; `fussLocs` returns Rechtliches, Open Data, Quellenverzeichnis (trailing slashes)

- [ ] **Step 1: Write the failing source and loc tests**

In `core/web/test/site-fuss.test.ts`, change the order assertions to:

```ts
    const rechtliches = fuss.indexOf("de/rechtliches/");
    const openData = fuss.indexOf("de/open-data/");
    const verzeichnis = fuss.indexOf("de/quellen/");
    const quelle = fuss.indexOf("de/quelle-melden/");
```

and:

```ts
    expect(rechtliches).toBeGreaterThan(-1);
    expect(openData).toBeGreaterThan(rechtliches);
    expect(verzeichnis).toBeGreaterThan(openData);
    expect(quelle).toBeGreaterThan(verzeichnis);
    expect(cc).toBeGreaterThan(quelle);
```

Also assert:

```ts
    expect(fuss).toContain(">Quellenverzeichnis<");
```

(If the Astro source uses a newline inside the `<a>`, assert `Quellenverzeichnis` and `de/quellen/` separately instead of the combined `>Quellenverzeichnis<`.)

Replace `core/web/test/fuss-sitemap.test.ts` with:

```ts
import { describe, expect, it } from "vitest";

import { fussLocs } from "../src/lib/fuss/sitemap";

describe("fussLocs", () => {
  it("lists Rechtliches, Open Data, and Quellenverzeichnis with trailing slashes", () => {
    expect(fussLocs("/", "https://chreisplus.test")).toEqual([
      "https://chreisplus.test/de/rechtliches/",
      "https://chreisplus.test/de/open-data/",
      "https://chreisplus.test/de/quellen/",
    ]);
    expect(fussLocs("/portal/", null)).toEqual([
      "/portal/de/rechtliches/",
      "/portal/de/open-data/",
      "/portal/de/quellen/",
    ]);
  });
});
```

In `core/web/test/detail.test.ts`, in every expected loc array that lists `"/de/open-data/"` immediately before entity or export locs, insert `"/de/quellen/"` after `"/de/open-data/"`. The `buildSeoFiles` concat order is `meldungLocs` then `fussLocs`, so the sequence stays `…/de/quelle-melden/`, `…/de/rechtliches/`, `…/de/open-data/`, `…/de/quellen/`, then entity locs. For the test titled `builds sitemap and robots with mixed trailing-slash rules`, add:

```ts
    expect(sitemap).toContain("<loc>https://chreisplus.test/de/quellen/</loc>");
```

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
cd core/web && npx vitest run test/site-fuss.test.ts test/fuss-sitemap.test.ts test/detail.test.ts
```

Expected: FAIL on missing `de/quellen/` / loc not equal.

- [ ] **Step 3: Insert the footer link and sitemap loc**

In `core/web/src/components/SiteFuss.astro`, inside `nav.site-fuss__links`, use this order:

```astro
    <nav class="site-fuss__links" aria-label="Seiten">
      <a href={`${base}de/rechtliches/`}>Rechtliches</a>
      <a href={`${base}de/open-data/`}>Open Data</a>
      <a href={`${base}de/quellen/`}>Quellenverzeichnis</a>
      <a href={`${base}de/quelle-melden/`}>Fehlende Quelle melden?</a>
    </nav>
```

Replace `core/web/src/lib/fuss/sitemap.ts` with:

```ts
import { canonicalUrl } from "../detail/paths";

function basePrefix(base: string): string {
  return base.endsWith("/") ? base : `${base}/`;
}

export function fussLocs(base: string, site: string | null): string[] {
  const prefix = basePrefix(base);
  return [
    canonicalUrl(`${prefix}de/rechtliches/`, site),
    canonicalUrl(`${prefix}de/open-data/`, site),
    canonicalUrl(`${prefix}de/quellen/`, site),
  ];
}
```

In `docs/superpowers/specs/2026-09-10-site-footer-design.md`:

- Delete the bullet `- A public Quellenverzeichnis or organisation directory`
- In §4.1 Block 1, insert `- Quellenverzeichnis → `{base}de/quellen/`` between Open Data and Fehlende Quelle melden?

- [ ] **Step 4: Run tests to verify they pass**

Run:

```bash
cd core/web && npx vitest run test/site-fuss.test.ts test/fuss-sitemap.test.ts test/detail.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/components/SiteFuss.astro core/web/src/lib/fuss/sitemap.ts core/web/test/site-fuss.test.ts core/web/test/fuss-sitemap.test.ts core/web/test/detail.test.ts docs/superpowers/specs/2026-09-10-site-footer-design.md
git commit -m "$(cat <<'EOF'
feat(web): link Quellenverzeichnis from the site footer

Expose the directory next to Open Data so visitors can reach
source transparency without the main nav.
EOF
)"
```

---

### Task 3: Page, card, and build proof

**Files:**
- Create: `core/web/src/styles/quellen.css`
- Create: `core/web/src/components/QuelleOrgCard.astro`
- Create: `core/web/src/pages/de/quellen/index.astro`
- Modify: `core/web/test/public-forms.test.ts`
- Modify: `core/web/test/build-diagnosis.test.ts`
- Modify: `core/web/test/reference-layout.test.ts`
- Modify: `core/web/test/touch-targets.test.ts`
- Modify: `core/web/test/build-beispiel.test.ts`

**Interfaces:**
- Consumes: `loadQuellenverzeichnis`, `formatErfassteEntitaeten`, `sourceTypeLabel`, `QUELLEN_INTRO`, `QUELLEN_EMPTY` from Task 1; `formatStandVisible` from `core/web/src/lib/detail/format.ts`; `QuelleOrgCardModel` from Task 1; `SiteFuss` from Task 2
- Produces: static HTML at `{base}de/quellen/index.html`; component props `{ model: QuelleOrgCardModel }`

- [ ] **Step 1: Write the failing page and layout tests**

In `core/web/test/public-forms.test.ts`, after the Open Data assertions and before the `danke`/`fehler` loop, add:

```ts
    const quellenPath = join(clientDist, "de", "quellen", "index.html");
    expect(existsSync(quellenPath)).toBe(true);
    const quellen = readFileSync(quellenPath, "utf8");
    expect(quellen).toContain("<h1>Quellenverzeichnis</h1>");
    expect(quellen).toContain(
      "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.",
    );
    expect(quellen).toContain(
      "Zurzeit sind keine aktiven Quellen eingetragen.",
    );
    expect(quellen).not.toContain("<article");
    expect(quellen).not.toContain("Stand unbekannt");
    expect(quellen).toContain('href="/de/quellen/"');
    expect(quellen).toContain('class="page-shell page-shell--detail-prose"');
```

Mini-instance has no `quellen/`, so this is the empty state.

In the same file’s sitemap assertions add:

```ts
    expect(sitemap).toContain("<loc>/de/quellen/</loc>");
```

In the loop that already expects `href="/de/open-data/"` on detail pages, also expect `href="/de/quellen/"`.

In `core/web/test/build-diagnosis.test.ts`, next to the existing sitemap `open-data` assertion, add:

```ts
    expect(sitemap).toContain("/de/quellen/</loc>");
```

In `core/web/test/reference-layout.test.ts`, add `"pages/de/quellen/index.astro"` to the `.page-shell--detail-prose` `pages` array.

In `core/web/test/touch-targets.test.ts`, after reading `liste.css`, also read `quellen.css` and assert:

```ts
    const quellenCss = readCss("quellen.css");
    expect(quellenCss).toMatch(
      /\.quelle-org-card__source-name\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
```

In `core/web/test/build-beispiel.test.ts`, inside the existing `it("matches glob inventory and the last run-report")` after the sitemap-independent HTML checks (after the export assertions is fine), add:

```ts
      const quellenHtml = readFileSync(
        join(clientDist, "de", "quellen", "index.html"),
        "utf8",
      );
      expect(quellenHtml).toContain("<h1>Quellenverzeichnis</h1>");
      expect(quellenHtml).toContain(
        "Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.",
      );
      expect(quellenHtml).not.toContain(
        "Zurzeit sind keine aktiven Quellen eingetragen.",
      );
      expect(quellenHtml).not.toContain("Stand unbekannt");
      const articles = quellenHtml.match(/<article\b/g) ?? [];
      expect(articles.length).toBeGreaterThan(1);
      const headings = [...quellenHtml.matchAll(/<h2>([\s\S]*?)<\/h2>/g)].map(
        (m) => m[1].replace(/<[^>]+>/g, ""),
      );
      expect(headings.filter((h) => h === "Test Org")).toHaveLength(1);
      expect(quellenHtml).toContain("Test Orte");
      expect(quellenHtml).toContain("Test Programm");
      const listStart = quellenHtml.indexOf('<ul class="quellen-liste">');
      const listEnd = quellenHtml.indexOf("</ul>", listStart);
      const cardList = quellenHtml.slice(listStart, listEnd);
      expect(cardList).not.toMatch(
        /\b(ics|rss|jsonld|rest|crawl|geojson|manuell)\b/,
      );
      expect(cardList).not.toMatch(/\b(cc0|cc-by|cc-by-sa|proprietaer|unklar)\b/);
      expect(cardList).not.toContain("file:");
      expect(cardList).not.toContain('href="file:');
```

- [ ] **Step 2: Run the cheap tests to verify they fail**

Run:

```bash
cd core/web && npx vitest run test/reference-layout.test.ts test/touch-targets.test.ts test/fuss-sitemap.test.ts
```

Expected: FAIL (`quellen/index.astro` missing from the prose list; `quellen.css` missing).

Do **not** yet run `public-forms` / `build-diagnosis` (they `astro build`). After the page exists, those builds must succeed.

- [ ] **Step 3: Implement CSS, card, and page**

Create `core/web/src/styles/quellen.css`:

```css
.quellen-liste {
  display: grid;
  gap: 1.5rem;
  list-style: none;
  margin: 1.5rem 0 0;
  padding: 0;
}

.quelle-org-card {
  border: 1px solid color-mix(in srgb, var(--color-ink, #231f20) 18%, transparent);
  display: grid;
  gap: 0.75rem;
  padding: 1rem 1.1rem;
}

.quelle-org-card h2 {
  margin: 0;
}

.quelle-org-card h2 a {
  color: inherit;
}

.quelle-org-card__meta,
.quelle-org-card__counts,
.quelle-org-card__stand {
  margin: 0;
}

.quelle-org-card__sources {
  display: grid;
  gap: 0.5rem;
  list-style: none;
  margin: 0.25rem 0 0;
  padding: 0;
}

.quelle-org-card__source {
  display: grid;
  gap: 0.15rem;
}

.quelle-org-card__source-name {
  align-items: center;
  box-sizing: border-box;
  display: inline-flex;
  min-height: 2.75rem;
}

.quelle-org-card__source-type,
.quelle-org-card__source-stand {
  margin: 0;
}
```

Create `core/web/src/components/QuelleOrgCard.astro`:

```astro
---
import { formatStandVisible } from "../lib/detail/format";
import {
  formatErfassteEntitaeten,
  sourceTypeLabel,
  type QuelleOrgCardModel,
} from "../lib/quellen/register";
import "../styles/quellen.css";

interface Props {
  model: QuelleOrgCardModel;
}

const { model } = Astro.props;
const countsLine = formatErfassteEntitaeten(model.counts);
---

<li>
  <article class="quelle-org-card">
    <h2>
      {model.website !== null ? (
        <a href={model.website}>{model.name}</a>
      ) : (
        model.name
      )}
    </h2>
    {model.quartier !== null && (
      <p class="quelle-org-card__meta">{model.quartier}</p>
    )}
    {countsLine !== null && (
      <p class="quelle-org-card__counts">{countsLine}</p>
    )}
    {model.stand !== null && (
      <p class="quelle-org-card__stand">
        Stand: <time datetime={model.stand}>{formatStandVisible(model.stand)}</time>
      </p>
    )}
    <ul class="quelle-org-card__sources">
      {model.sources.map((source) => (
        <li class="quelle-org-card__source">
          {source.href !== null ? (
            <a class="quelle-org-card__source-name" href={source.href}>
              {source.name}
            </a>
          ) : (
            <span class="quelle-org-card__source-name">{source.name}</span>
          )}
          <p class="quelle-org-card__source-type">
            {sourceTypeLabel(source.entitaet)}
          </p>
          {source.stand !== null && (
            <p class="quelle-org-card__source-stand">
              Stand: <time datetime={source.stand}>{formatStandVisible(source.stand)}</time>
            </p>
          )}
        </li>
      ))}
    </ul>
  </article>
</li>
```

Create `core/web/src/pages/de/quellen/index.astro`:

```astro
---
import DetailHead from "../../../components/DetailHead.astro";
import Header from "../../../components/Header.astro";
import QuelleOrgCard from "../../../components/QuelleOrgCard.astro";
import SiteFuss from "../../../components/SiteFuss.astro";
import ThemeStyles from "../../../components/ThemeStyles.astro";
import { canonicalUrl } from "../../../lib/detail/paths";
import { parseSiteOrigin } from "../../../lib/detail/site";
import { resolveInstanceDir } from "../../../lib/paths";
import {
  loadQuellenverzeichnis,
  QUELLEN_EMPTY,
  QUELLEN_INTRO,
} from "../../../lib/quellen/register";
import "../../../styles/theme.css";

const instanceDir = resolveInstanceDir(
  process.env.CHREISPLUS_INSTANCE,
  process.cwd(),
);
const cards = loadQuellenverzeichnis(instanceDir);
const base = import.meta.env.BASE_URL;
const site = parseSiteOrigin(process.env.CHREISPLUS_SITE);
const canonical = canonicalUrl(`${base}de/quellen/`, site);
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebPage",
  "@id": canonical,
  url: canonical,
  name: "Quellenverzeichnis",
};
---

<!doctype html>
<html lang="de">
  <head>
    <DetailHead
      title="Quellenverzeichnis"
      description="Organisationen und Quellen, die Chreisplus derzeit erfasst."
      canonical={canonical}
      jsonLd={jsonLd}
    />
    <ThemeStyles />
  </head>
  <body>
    <main class="page-shell page-shell--detail-prose">
      <Header base={base} activeType={null} />
      <h1>Quellenverzeichnis</h1>
      <p>{QUELLEN_INTRO}</p>
      {cards.length === 0 ? (
        <p>{QUELLEN_EMPTY}</p>
      ) : (
        <ul class="quellen-liste">
          {cards.map((model) => (
            <QuelleOrgCard model={model} />
          ))}
        </ul>
      )}
      <SiteFuss base={base} />
    </main>
  </body>
</html>
```

Do not import `quellen.css` from the page if the card already imports it (one import is enough; Astro dedupes, but keep a single importer — the card).

- [ ] **Step 4: Run tests to verify they pass**

Run:

```bash
cd core/web && npx vitest run test/quellen-register.test.ts test/site-fuss.test.ts test/fuss-sitemap.test.ts test/reference-layout.test.ts test/touch-targets.test.ts test/public-forms.test.ts test/build-diagnosis.test.ts test/detail.test.ts
```

Expected: PASS.

Then typecheck:

```bash
cd core/web && npm run typecheck
```

Expected: exit 0.

Then the gated beispiel-stadt proof (CI sets this; locally use the absolute path):

```bash
cd core/web && CHREISPLUS_BEISPIEL_BUILD="$(pwd)/../beispiel-stadt" CHREISPLUS_INSTANCE="$(pwd)/../beispiel-stadt" npx vitest run test/build-beispiel.test.ts
```

Expected: PASS, including the Test Org card assertions. If `data/` is empty because the pipeline has not been run locally, this describe is still skipIf unless the env is set — do not invent inventory numbers. In CI the workflow already runs `chreisplus run --instance core/beispiel-stadt --force` first.

If biome fails on the new files:

```bash
cd core/web && npm run lint:fix
```

then re-run the vitest command above.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/styles/quellen.css core/web/src/components/QuelleOrgCard.astro core/web/src/pages/de/quellen/index.astro core/web/test/public-forms.test.ts core/web/test/build-diagnosis.test.ts core/web/test/reference-layout.test.ts core/web/test/touch-targets.test.ts core/web/test/build-beispiel.test.ts
git commit -m "$(cat <<'EOF'
feat(web): render the Quellenverzeichnis as organisation cards

Show each active source under its organisation so the public
directory matches the Quellregister.
EOF
)"
```

---

## Spec coverage (self-review)

| Spec | Task |
|---|---|
| §1 Goal / generated from YAML | 1, 3 |
| §2 Non-goals | Global constraints; no pipeline/EntryCard/opt-out files |
| §3 URL, grouping, stands, href, sort, shell, footer slot | 1–3 |
| §4 load/group/join/href | 1 |
| §5 page copy, JSON-LD, sitemap | 2, 3 |
| §6 card fields | 3 |
| §7 footer order | 2 |
| §8.1 footer four links | 2, 3 (`public-forms` still has `quelle-melden`) |
| §8.2 h1 + intro | 3 |
| §8.3 Test Org one card | 1 (always) + 3 `build-beispiel` (CI) |
| §8.4 no adapter/licence/`file:` in card list | 1 stringify + 3 beispiel HTML |
| §8.5 public_url vs file: | 1 |
| §8.6 sitemap / fussLocs | 2, 3 |
| §8.7 empty register | 1 + 3 mini build |
| §8.8 invalid YAML throws | 1 |
| §8.9 no `Stand unbekannt` | 1 omit null + 3 HTML |
| §8.10 typecheck / no `instance-zuerich` | 3 typecheck; existing core isolation tests unchanged |
| Footer spec amend | 2 |

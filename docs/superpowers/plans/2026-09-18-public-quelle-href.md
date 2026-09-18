# Public Quelle Href Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** User-facing Quelle links (cards, detail, Korrekturhinweis, abo, ICS `URL:`) point at a human webpage, never a calendar file or `file:` feed.

**Architecture:** Keep stored `source_url` as feed/catalog. Add `isPublicWebpage` + `publicQuelleHref` in the web app and use them at display/export time. Two Zürich YAML mappings plus an optional Treffpunkt `weblokalisierung` field so GZ location pages can be stored.

**Tech Stack:** TypeScript, Vitest, Astro, JSON Schema, pytest, YAML quellen.

## Global Constraints

- Spec: `docs/superpowers/specs/2026-09-18-public-quelle-href-design.md`.
- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/` paths or Zürich hostnames (YAML under `instance-zuerich/` may).
- Proof instance for CI remains `core/beispiel-stadt`.
- Do not rewrite pipeline `source_url`. Do not change GeoJSON `source_url`.
- Do not change `quelleLinkText` (hostname, raw fallback).
- Browse and detail stay usable without JavaScript.
- Isolated worktree is created at execution time via `superpowers:using-git-worktrees`.

---

## File Map

### New files

- `core/web/src/lib/detail/quelle-href.ts` — `isPublicWebpage`, `publicQuelleHref`
- `core/web/test/quelle-href.test.ts` — helper unit tests

### Modified files

- `core/web/src/lib/liste/card.ts` — `quelleHref` / `quelleText` from helper
- `core/web/src/pages/de/aktivitaet/[slug].astro` — Quelle + Korrekturhinweis href
- `core/web/src/pages/de/treffpunkt/[slug].astro` — same
- `core/web/src/pages/de/ressource/[slug].astro` — same
- `core/web/src/lib/export/ics.ts` — `URL:` from helper; `byId` for org fallback
- `core/web/src/lib/export/build.ts` — pass `byId` into `buildCalendarIcs`
- `core/web/test/liste.test.ts` — card prefers event page over `.ics`
- `core/web/test/export.test.ts` — ICS `URL:` rules; GeoJSON still feed URL
- `core/web/test/abo-additions.test.ts` — digest uses event page, rejects `.ics`-only
- `core/web/test/build-beispiel.test.ts` — `file:` Quelle becomes org website
- `core/schemas/treffpunkt.json` — optional `weblokalisierung`
- `core/tests/transform/test_validate.py` — treffpunkt may carry `weblokalisierung`
- `instance-zuerich/quellen/gz-zh-standorte.yml` — map `weblokalisierung: url`
- `instance-zuerich/quellen/qv-zuerich1.yml` — listing page, not `ical.php`
- `core/tests/test_zuerich_gz_quellen_load.py` — mapping present
- `core/tests/test_e2e_gz_zh.py` — fixture YAML + stored `weblokalisierung`
- `core/tests/test_zuerich_qv_zuerich1_quellen_load.py` — mapping/defaults

Abo `selectAdditions` already reads `card.quelleHref`; no source change there beyond tests.

---

### Task 1: Public-page helper

**Files:**
- Create: `core/web/src/lib/detail/quelle-href.ts`
- Test: `core/web/test/quelle-href.test.ts`

**Interfaces:**
- Consumes: `stringField` (`core/web/src/lib/detail/accessors.ts`), `resolveRef` (`core/web/src/lib/detail/related.ts`), `JoinedEntity`
- Produces:
  - `isPublicWebpage(url: string): boolean`
  - `publicQuelleHref(entity: JoinedEntity, byId: Map<string, JoinedEntity>): string | null`

- [ ] **Step 1: Write the failing tests**

Create `core/web/test/quelle-href.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import {
  isPublicWebpage,
  publicQuelleHref,
} from "../src/lib/detail/quelle-href";
import { quelleLinkText } from "../src/lib/detail/format";
import { indexById } from "../src/lib/detail/related";
import type { JoinedEntity } from "../src/lib/types";

function entity(
  over: Partial<JoinedEntity> & Pick<JoinedEntity, "id">,
): JoinedEntity {
  return {
    external_id: "x",
    source: "src-a",
    last_seen: null,
    first_seen: "2026-08-28T12:00:00+02:00",
    entitaet: "aktivitaet",
    slug: "s",
    titel: { de: "T" },
    ...over,
  };
}

const org = entity({
  id: "og_src-a",
  entitaet: "organisation",
  slug: "src-a",
  name: "Quelle A",
  website: "https://verein.example",
  titel: undefined,
});

describe("isPublicWebpage", () => {
  it("accepts http(s) pages", () => {
    expect(isPublicWebpage("https://gz-example.test/gz-x/angebote/yoga/")).toBe(
      true,
    );
    expect(isPublicWebpage("http://example.org/agenda")).toBe(true);
  });

  it("rejects calendar files and non-web schemes", () => {
    expect(isPublicWebpage("https://8004.example/api/events.ics")).toBe(false);
    expect(isPublicWebpage("https://cal.example/basic.ICS")).toBe(false);
    expect(isPublicWebpage("https://www.example.org/ical.php?id=6645")).toBe(
      false,
    );
    expect(isPublicWebpage("https://stolze.example/events/?ical=1")).toBe(false);
    expect(isPublicWebpage("https://stolze.example/events/?ical=true")).toBe(
      false,
    );
    expect(isPublicWebpage("file:kalender.ics")).toBe(false);
    expect(isPublicWebpage("javascript:alert(1)")).toBe(false);
    expect(isPublicWebpage("not a url")).toBe(false);
  });
});

describe("publicQuelleHref", () => {
  it("prefers weblokalisierung over an ics source_url", () => {
    const event = entity({
      id: "ak_1",
      weblokalisierung: "https://8004.example/events/ping",
      source_url: "https://8004.example/api/events.ics",
      organisation_id: "og_src-a",
    });
    expect(publicQuelleHref(event, indexById([event, org]))).toBe(
      "https://8004.example/events/ping",
    );
  });

  it("skips ical.php weblokalisierung and uses listing source_url", () => {
    const event = entity({
      id: "ak_1",
      weblokalisierung: "https://www.example.org/ical.php?id=6645",
      source_url: "https://www.example.org/agenda",
    });
    expect(publicQuelleHref(event, indexById([event]))).toBe(
      "https://www.example.org/agenda",
    );
  });

  it("skips ?ical=1 weblokalisierung", () => {
    const event = entity({
      id: "ak_1",
      weblokalisierung: "https://x.example/events/?ical=1",
      source_url: "https://x.example/",
    });
    expect(publicQuelleHref(event, indexById([event]))).toBe("https://x.example/");
  });

  it("falls back to organisation website when source_url is file:", () => {
    const event = entity({
      id: "ak_1",
      source_url: "file:kalender.ics",
      organisation_id: "og_src-a",
    });
    expect(publicQuelleHref(event, indexById([event, org]))).toBe(
      "https://verein.example",
    );
  });

  it("uses catalog source_url when that is a webpage", () => {
    const park = entity({
      id: "tp_1",
      entitaet: "treffpunkt",
      source_url: "https://data.example.org/dataset/geo_park",
    });
    expect(publicQuelleHref(park, indexById([park]))).toBe(
      "https://data.example.org/dataset/geo_park",
    );
  });

  it("returns null when nothing is a public page", () => {
    const event = entity({
      id: "ak_1",
      source_url: "file:kalender.ics",
    });
    expect(publicQuelleHref(event, indexById([event]))).toBeNull();
  });

  it("quelleLinkText uses the chosen href hostname", () => {
    const event = entity({
      id: "ak_1",
      weblokalisierung: "https://gz-example.test/gz-x/angebote/yoga/",
      source_url: "https://gz-example.test/",
    });
    const href = publicQuelleHref(event, indexById([event]));
    expect(href).not.toBeNull();
    expect(quelleLinkText(href as string)).toBe("gz-example.test");
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npm test -- test/quelle-href.test.ts`

Expected: FAIL — cannot find module `../src/lib/detail/quelle-href`

- [ ] **Step 3: Implement the helper**

Create `core/web/src/lib/detail/quelle-href.ts`:

```ts
import type { JoinedEntity } from "../types";
import { stringField } from "./accessors";
import { resolveRef } from "./related";

function icalQueryIsCalendar(value: string | null): boolean {
  if (value === null) {
    return false;
  }
  const lowered = value.toLowerCase();
  return lowered === "1" || lowered === "true";
}

export function isPublicWebpage(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const path = parsed.pathname.toLowerCase();
    if (path.endsWith(".ics") || path.includes("ical.php")) {
      return false;
    }
    if (icalQueryIsCalendar(parsed.searchParams.get("ical"))) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function candidate(url: string | null): string | null {
  if (url === null || !isPublicWebpage(url)) {
    return null;
  }
  return url;
}

export function publicQuelleHref(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string | null {
  const fromWeb = candidate(stringField(entity, "weblokalisierung"));
  if (fromWeb !== null) {
    return fromWeb;
  }
  const fromSource = candidate(stringField(entity, "source_url"));
  if (fromSource !== null) {
    return fromSource;
  }
  const org = resolveRef(entity.organisation_id, byId);
  if (org === null) {
    return null;
  }
  return candidate(stringField(org, "website"));
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/quelle-href.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/detail/quelle-href.ts core/web/test/quelle-href.test.ts
git commit -m "Resolve public Quelle pages instead of calendar feed URLs."
```

---

### Task 2: Cards and abo digest

**Files:**
- Modify: `core/web/src/lib/liste/card.ts`
- Modify: `core/web/test/liste.test.ts`
- Modify: `core/web/test/abo-additions.test.ts`

**Interfaces:**
- Consumes: `publicQuelleHref(entity, byId)`
- Produces: `cardModel(…).quelleHref` / `quelleText` from the helper (abo already uses those)

- [ ] **Step 1: Add failing card and abo tests**

In `core/web/test/liste.test.ts`, inside `describe("cardModel")`, add:

```ts
  it("uses the event page as Quelle, not an ics feed", () => {
    const labels = new Map([["meet", "Treffen"]]);
    const event = entity({
      id: "ak_ics",
      entitaet: "aktivitaet",
      slug: "ics-event",
      titel: { de: "ICS Event" },
      start: "2026-09-03T19:00:00+02:00",
      weblokalisierung: "https://8004.example/events/ping",
      source_url: "https://8004.example/api/events.ics",
      organisation_id: "og_src-a",
    });
    const card = cardModel(event, [event, org], labels, "/");
    expect(card.quelleHref).toBe("https://8004.example/events/ping");
    expect(card.quelleText).toBe("8004.example");
  });
```

In `core/web/test/abo-additions.test.ts`, add after the existing digest mapping test:

```ts
  it("digest Quelle prefers weblokalisierung over an ics source_url", () => {
    const aktivitaet = entity({
      id: "ak_ics",
      entitaet: "aktivitaet",
      slug: "ics-event",
      titel: { de: "ICS Event" },
      first_seen: "2026-09-03T12:00:00+02:00",
      weblokalisierung: "https://8004.example/events/ping",
      source_url: "https://8004.example/api/events.ics",
    });

    const result = selectAdditions(buildInput([aktivitaet]));

    expect(result.items[0]?.sourceUrl).toBe("https://8004.example/events/ping");
    expect(result.items[0]?.sourceLabel).toBe("8004.example");
  });

  it("rejects ics-only source URLs with a typed entity error", () => {
    const invalid = entity({
      id: "ak_ics_only",
      entitaet: "aktivitaet",
      slug: "ics-only",
      titel: { de: "Secret Title" },
      first_seen: "2026-09-04T12:00:00+02:00",
      source_url: "https://8004.example/api/events.ics",
    });
    expectDigestEntityError(
      () => selectAdditions(buildInput([invalid])),
      "ak_ics_only",
    );
  });
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npm test -- test/liste.test.ts test/abo-additions.test.ts`

Expected: FAIL — card/digest still use `source_url` (`.ics`)

- [ ] **Step 3: Wire `cardModel`**

In `core/web/src/lib/liste/card.ts`, import `publicQuelleHref` from `../detail/quelle-href`.

Replace the `sourceUrl` / `quelleHref` block inside `cardModel` (the function already builds `byId` via `indexById(entities)`):

```ts
  const quelleHref = publicQuelleHref(entity, byId);
```

And in the returned object:

```ts
    quelleHref,
    quelleText: quelleHref === null ? null : quelleLinkText(quelleHref),
```

Remove the unused `const sourceUrl = stringField(entity, "source_url");`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/liste.test.ts test/abo-additions.test.ts`

Expected: PASS (including the existing `rejects missing or invalid source URLs` cases)

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/liste/card.ts core/web/test/liste.test.ts core/web/test/abo-additions.test.ts
git commit -m "Point card and abo Quelle links at public event pages."
```

---

### Task 3: Detail pages and beispiel `file:` fallback

**Files:**
- Modify: `core/web/src/pages/de/aktivitaet/[slug].astro`
- Modify: `core/web/src/pages/de/treffpunkt/[slug].astro`
- Modify: `core/web/src/pages/de/ressource/[slug].astro`
- Modify: `core/web/test/build-beispiel.test.ts`

**Interfaces:**
- Consumes: `publicQuelleHref(entity, indexById(entities))`
- Produces: hero Quelle `<a href>` and Korrekturhinweis `sourceUrl` use the helper

- [ ] **Step 1: Change the failing beispiel assertion first**

In `core/web/test/build-beispiel.test.ts`, `orte` has `url: file:treffpunkte.json` and organisation `website: https://example.org`. After the helper, Quelle must not be `file:`.

Replace the Nullpunkt Quelle/Korrekturhinweis expectations with:

```ts
      expect(nullpunktHtml).toMatch(/<p>Quelle: <a class="marker-link"/);
      expect(nullpunktHtml).toMatch(
        /Quelle: <a class="marker-link" href="https:\/\/example\.org">example\.org<\/a>/,
      );
      expect(nullpunktHtml).not.toContain("file:treffpunkte.json");
      const nullpunktKorrektur = nullpunktHtml.slice(
        nullpunktHtml.indexOf("Stimmt etwas nicht?"),
        nullpunktHtml.indexOf('<form class="meldung-form"'),
      );
      expect(nullpunktKorrektur).toMatch(
        /Quelle: <a href="https:\/\/example\.org">orte<\/a>/,
      );
      expect(nullpunktKorrektur).not.toMatch(/Quelle:<a/);
```

- [ ] **Step 2: Run the beispiel build test to verify it fails**

Run: `cd core/web && npm test -- test/build-beispiel.test.ts`

Expected: FAIL — HTML still contains `file:treffpunkte.json` as Quelle href (detail pages still read `source_url`)

- [ ] **Step 3: Use the helper on all three detail templates**

In each of `aktivitaet/[slug].astro`, `treffpunkt/[slug].astro`, `ressource/[slug].astro`:

1. Import `publicQuelleHref` from `../../../lib/detail/quelle-href`.
2. Keep `const byId = indexById(entities);` (already present). If `sourceUrl` is currently declared *before* `byId`, move the Quelle resolution after `byId`.
3. Replace `const sourceUrl = stringField(entity, "source_url");` with:

```ts
const sourceUrl = publicQuelleHref(entity, byId);
```

Leave the existing `{sourceUrl !== null && (` Quelle paragraph and `KorrekturhinweisForm sourceUrl={sourceUrl}` as they are. Do not change `quelleLinkText`.

On `aktivitaet/[slug].astro`, `stringField(entity, "source_url")` must not remain as the Quelle href. Org website in the hero (`orgWebsite`) is a separate line; do not reuse it instead of the helper.

- [ ] **Step 4: Re-run beispiel plus a faster detail HTML test**

Run: `cd core/web && npm test -- test/build-beispiel.test.ts test/build-diagnosis.test.ts test/public-forms.test.ts`

Expected: PASS. Mini-instance park Quelle stays `https://example.org/park` (already a webpage).

- [ ] **Step 5: Commit**

```bash
git add core/web/src/pages/de/aktivitaet/[slug].astro core/web/src/pages/de/treffpunkt/[slug].astro core/web/src/pages/de/ressource/[slug].astro core/web/test/build-beispiel.test.ts
git commit -m "Use public Quelle pages on detail heroes and correction forms."
```

---

### Task 4: ICS `URL:` (GeoJSON unchanged)

**Files:**
- Modify: `core/web/src/lib/export/ics.ts`
- Modify: `core/web/src/lib/export/build.ts`
- Modify: `core/web/test/export.test.ts`
- Modify: `core/web/test/build-beispiel.test.ts` (ICS bytes)

**Interfaces:**
- Consumes: `publicQuelleHref`, `indexById`
- Produces: `buildCalendarIcs(events, calName, byId?: Map<string, JoinedEntity>): string` — `URL:` is the public page or omitted

- [ ] **Step 1: Write failing ICS tests**

In `core/web/test/export.test.ts`, inside `describe("buildCalendarIcs")`, add:

```ts
  it("writes URL from weblokalisierung, not an ics source_url", () => {
    const event: JoinedEntity = {
      ...oneOff,
      weblokalisierung: "https://8004.example/events/ping",
      source_url: "https://8004.example/api/events.ics",
    };
    const ics = buildCalendarIcs([event], "Aktivitäten");
    expect(ics).toContain("URL:https://8004.example/events/ping");
    expect(ics).not.toContain("events.ics");
  });

  it("omits URL when only an ics source_url exists", () => {
    const event: JoinedEntity = {
      ...oneOff,
      source_url: "https://8004.example/api/events.ics",
    };
    const ics = buildCalendarIcs([event], "Aktivitäten");
    const block = ics.split("BEGIN:VEVENT").find((part) =>
      part.includes("UID:ak_kurs@chreisplus"),
    );
    expect(block).toBeDefined();
    expect(block).not.toContain("URL:");
  });

  it("falls back to organisation website when the feed is not a page", () => {
    const org: JoinedEntity = {
      id: "og_src-a",
      external_id: "src-a:src-a",
      source: "src-a",
      last_seen: null,
      first_seen: "2026-08-28T12:00:00+02:00",
      entitaet: "organisation",
      slug: "src-a",
      name: "Quelle A",
      website: "https://verein.example",
    };
    const event: JoinedEntity = {
      ...oneOff,
      source_url: "file:kalender.ics",
      organisation_id: "og_src-a",
    };
    const ics = buildCalendarIcs([event], "Aktivitäten", indexById([event, org]));
    expect(ics).toContain("URL:https://verein.example");
  });
```

Add `import { indexById } from "../src/lib/detail/related";` at the top of `export.test.ts`.

In the existing GeoJSON `describe("buildTreffpunkteGeojson")` (or a new `it` next to it), assert provenance stays on `source_url` even when a public page exists:

```ts
  it("keeps feed source_url on GeoJSON when weblokalisierung is set", () => {
    const json = JSON.parse(
      buildTreffpunkteGeojson([
        {
          id: "tp_park",
          external_id: "src-a:park-1",
          source: "src-a",
          last_seen: "2026-08-28T12:00:00+02:00",
          first_seen: "2026-08-28T12:00:00+02:00",
          entitaet: "treffpunkt",
          slug: "park",
          titel: { de: "Park" },
          lat: 47.38,
          lon: 8.54,
          source_url: "https://data.example.org/dataset/geo_park",
          weblokalisierung: "https://stadt.example/park-letten",
        },
      ]),
    ) as { features: { properties: { source_url: string } }[] };
    expect(json.features[0]?.properties.source_url).toBe(
      "https://data.example.org/dataset/geo_park",
    );
  });
```

If the current GeoJSON test entity is missing required fields, copy the shape from the existing `buildTreffpunkteGeojson` test in the same file (include `lat`/`lon`).

In `core/web/test/build-beispiel.test.ts`, after reading `aktivitaeten.ics`, add:

```ts
      const ics = readFileSync(join(exportDir, "aktivitaeten.ics"), "utf8");
      expect(ics).toContain("URL:https://example.org/ping");
      expect(ics).not.toContain("file:kalender.ics");
```

(`core/fixtures/kalender.ics` already has `URL:https://example.org/ping`, mapped to `weblokalisierung`.)

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npm test -- test/export.test.ts`

Expected: FAIL — `URL:` still copies `source_url` (including `.ics`)

- [ ] **Step 3: Implement ICS URL resolution**

In `core/web/src/lib/export/ics.ts`:

```ts
import { indexById } from "../detail/related";
import { publicQuelleHref } from "../detail/quelle-href";
```

Change `vevent` to take `byId`:

```ts
function vevent(
  entity: JoinedEntity,
  byId: Map<string, JoinedEntity>,
): string[] | null {
```

Replace the `source_url` URL block with:

```ts
  const quelleHref = publicQuelleHref(entity, byId);
  if (quelleHref !== null) {
    lines.push(`URL:${quelleHref}`);
  }
```

Change the export signature:

```ts
export function buildCalendarIcs(
  events: JoinedEntity[],
  calName: string,
  byId: Map<string, JoinedEntity> = indexById(events),
): string {
```

Pass `byId` into `vevent(entity, byId)`.

In `core/web/src/lib/export/build.ts`, `byId` already exists. Pass it:

```ts
    buildCalendarIcs(aktivitaeten, "Aktivitäten", byId),
```

and the quartier/kategorie calls likewise: `buildCalendarIcs(slice, q.name, byId)` / `buildCalendarIcs(slice, k.labelDe, byId)`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd core/web && npm test -- test/export.test.ts test/build-beispiel.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/export/ics.ts core/web/src/lib/export/build.ts core/web/test/export.test.ts core/web/test/build-beispiel.test.ts
git commit -m "Emit public event pages as ICS URL instead of feed files."
```

---

### Task 5: Treffpunkt `weblokalisierung` + GZ Standorte

**Files:**
- Modify: `core/schemas/treffpunkt.json`
- Modify: `core/tests/transform/test_validate.py`
- Modify: `instance-zuerich/quellen/gz-zh-standorte.yml`
- Modify: `core/tests/test_zuerich_gz_quellen_load.py`
- Modify: `core/tests/test_e2e_gz_zh.py`

**Interfaces:**
- Consumes: existing crawl selector `url`
- Produces: treffpunkt documents may include `weblokalisierung` (http URL); GZ Standorte map `weblokalisierung: url`

Treffpunkt schema is `additionalProperties: false` and currently has no `weblokalisierung`. Mapping it without a schema change fails validation.

- [ ] **Step 1: Write a failing schema test**

In `core/tests/transform/test_validate.py`, add:

```python
def test_treffpunkt_accepts_weblokalisierung():
    doc = _base_tp()
    doc["weblokalisierung"] = "https://example.org/gz-oerlikon/"
    assert validate_entity(doc, "treffpunkt", ALLOWED) == []
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd core && python -m pytest tests/transform/test_validate.py::test_treffpunkt_accepts_weblokalisierung -v`

Expected: FAIL — additional properties / `weblokalisierung` is not allowed

- [ ] **Step 3: Add the field to the schema**

In `core/schemas/treffpunkt.json` `properties`, next to `source_url`, add:

```json
    "weblokalisierung": {"type": ["string", "null"]},
```

Do not add it to `required`.

- [ ] **Step 4: Re-run the schema test**

Run: `cd core && python -m pytest tests/transform/test_validate.py::test_treffpunkt_accepts_weblokalisierung -v`

Expected: PASS

- [ ] **Step 5: Failing register/e2e assertions**

In `core/tests/test_zuerich_gz_quellen_load.py` replace:

```python
    assert "weblokalisierung" not in treffpunkt.mapping
```

with:

```python
    assert treffpunkt.mapping["weblokalisierung"] == "url"
```

In `core/tests/test_e2e_gz_zh.py` `TREFFPUNKT_QUELLE` mapping, add `weblokalisierung: url` next to `titel: name`.

In `test_offline_gz_sources_write_linked_valid_entities_idempotently`, after loading treffpunkte, add:

```python
    assert all(
        treffpunkt["weblokalisierung"].startswith("https://example.org/gz-")
        for treffpunkt in treffpunkte
    )
```

- [ ] **Step 6: Run those tests to verify they fail**

Run: `cd core && python -m pytest tests/test_zuerich_gz_quellen_load.py tests/test_e2e_gz_zh.py -v`

Expected: FAIL — mapping still missing / documents lack `weblokalisierung`

- [ ] **Step 7: Update live YAML**

In `instance-zuerich/quellen/gz-zh-standorte.yml` `mapping:`, add:

```yaml
  weblokalisierung: url
```

Keep existing `url` selector and enrichments.

- [ ] **Step 8: Re-run GZ tests**

Run: `cd core && python -m pytest tests/test_zuerich_gz_quellen_load.py tests/test_e2e_gz_zh.py tests/transform/test_validate.py::test_treffpunkt_accepts_weblokalisierung -v`

Expected: PASS

- [ ] **Step 9: Commit**

```bash
git add core/schemas/treffpunkt.json core/tests/transform/test_validate.py instance-zuerich/quellen/gz-zh-standorte.yml core/tests/test_zuerich_gz_quellen_load.py core/tests/test_e2e_gz_zh.py
git commit -m "Store GZ location pages as Treffpunkt weblokalisierung."
```

---

### Task 6: Zürich 1 listing instead of `ical.php`

**Files:**
- Modify: `instance-zuerich/quellen/qv-zuerich1.yml`
- Modify: `core/tests/test_zuerich_qv_zuerich1_quellen_load.py`

**Interfaces:**
- Consumes: crawl selector `url` still `a.list-ical` for `external_id`
- Produces: `weblokalisierung` is the agenda listing URL, never `ical.php`

Aktivität schema requires `treffpunkt_id`, `organisation_id`, or `weblokalisierung`. Removing the mapping without a default would invalidate every Zürich 1 event. Default the listing page (same URL as `source.url`).

- [ ] **Step 1: Write the failing register test**

In `core/tests/test_zuerich_qv_zuerich1_quellen_load.py`, after the existing selector assertions, add:

```python
    assert "weblokalisierung" not in (source.mapping or {})
    assert (source.defaults or {}).get("weblokalisierung") == (
        "https://www.zuerich1.ch/agenda"
    )
```

Keep `assert source.selectors["url"] == "a.list-ical::attr(href)"` and the fixture loop that requires `"ical.php?id=" in row["url"]`.

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd core && python -m pytest tests/test_zuerich_qv_zuerich1_quellen_load.py -v`

Expected: FAIL — mapping still has `weblokalisierung: url`

- [ ] **Step 3: Update YAML**

`instance-zuerich/quellen/qv-zuerich1.yml` mapping and defaults become:

```yaml
mapping:
  titel: title
defaults:
  kategorien:
    - treffen
  weblokalisierung: https://www.zuerich1.ch/agenda
```

Do not remove `selectors.url` or `external_id: url`.

- [ ] **Step 4: Re-run the test**

Run: `cd core && python -m pytest tests/test_zuerich_qv_zuerich1_quellen_load.py -v`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add instance-zuerich/quellen/qv-zuerich1.yml core/tests/test_zuerich_qv_zuerich1_quellen_load.py
git commit -m "Point Zürich 1 Quelle at the agenda listing, not ical.php."
```

---

### Task 7: Lint and focused regression

**Files:** none new; verify the slice

- [ ] **Step 1: Web lint + typecheck + targeted tests**

Run:

```bash
cd core/web && npm run lint && npm run typecheck && npm test -- test/quelle-href.test.ts test/liste.test.ts test/abo-additions.test.ts test/export.test.ts test/build-beispiel.test.ts test/build-diagnosis.test.ts test/public-forms.test.ts
```

Expected: all PASS

- [ ] **Step 2: Python targeted tests**

Run:

```bash
cd core && python -m pytest tests/transform/test_validate.py::test_treffpunkt_accepts_weblokalisierung tests/test_zuerich_gz_quellen_load.py tests/test_e2e_gz_zh.py tests/test_zuerich_qv_zuerich1_quellen_load.py -v
```

Expected: all PASS

- [ ] **Step 3: Commit only if lint/format rewrote files**

If Biome or the test run changed files, commit those formatting-only diffs. If the tree is clean, skip.

---

## Spec coverage

| Spec section | Task |
|---|---|
| §4.1 `isPublicWebpage` | Task 1 |
| §4.2 fallback order | Task 1 |
| §4.3 cards | Task 2 |
| §4.3 detail + Korrekturhinweis | Task 3 |
| §4.3 abo via `card.quelleHref` | Task 2 |
| §4.3 ICS `URL:` + `byId` | Task 4 |
| GeoJSON unchanged | Task 4 |
| §5.1 GZ Standorte + schema | Task 5 |
| §5.2 Zürich 1 | Task 6 |
| §6 omit / abo throw | Tasks 1–2, 4 |
| §8 helper/card/ICS/register tests | Tasks 1–6 |
| `file:` beispiel Quelle | Task 3 |
| No pipeline `source_url` rewrite | no transform/pipeline edits |

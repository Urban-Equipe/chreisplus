# chreisplus — Kreis-Filter

Date: 2026-09-24  
Status: draft for review  
Depends on: [Block 2.5 Filter](./2026-09-01-block2.5-filter-design.md), [Browse filter chrome](./2026-09-10-browse-filter-chrome-design.md), [Header default views](./2026-09-10-header-default-views-design.md).  
Amends: browse-filter-chrome §5.4 (Ort `<details>`); 2.5 path grammar (one extra place token). Header mounts stay as in Header default views.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Filter URLs stay path segments, usable **without JavaScript**.

A Kreis is a parent of Quartiere. In `geo/quartiere.geojson` each feature already has `properties.name` and `properties.kreis` (Zürich: 34 Quartiere, Kreise 1–12). The pipeline already stores `kreis` on Treffpunkt and Aktivität. This slice does **not** match that stored field. It treats Kreis as a grouping of Quartiere.

Follow-up (not this spec): landing pages per Kreis (overview of next Aktivitäten and Treffpunkte). This slice is the addressable filter those pages will link into.

---

## 1. Goal

Liste, Karte, and Agenda can filter by Kreis the same way they filter by Quartier: a canonical path, the same hits for the same URL, no JavaScript. The Ort control lists Kreise and Quartiere as exclusive place choices. Headings say **im Kreis 4**.

Success is the acceptance tests in §12, run offline in CI against `core/beispiel-stadt`.

## 2. Non-goals

- Kreis landing pages or front-page design
- Matching stored `entity.kreis`
- New geojson, new polygons, or Python `assign_quartier` changes
- Kreis ICS slices (2.2 stays one Quartier **or** one category)
- `im` for Quartier names (Quartier stays `in` / `In`)
- Mixed-type (`typ === null`) Ort UI beyond existing mixed URLs still rendering
- Query-string URLs, client-side filtering without reload, `client:` / filter `<script>`
- Changing Ansicht mounts, category icons, Zeit chips, cards, hub `/de/liste/`, Diagnose, or legal pages

## 3. Decisions

| Topic | Choice |
|---|---|
| Scope | Filter only: URL, matching, browse chrome |
| Place | Exclusive: Kreis **or** Quartier, never both |
| Matching | Expand `knr` → Quartier slugs from geojson; reuse `effectiveQuartier` |
| Path | `kreis/{n}` with the integer from `properties.kreis` |
| Label | `Kreis {n}` everywhere; place phrase uses **im** |
| Ort control | One `<details>`: **Alle Orte**, then Kreise, then Quartiere |
| Data | `FilterState.kreis` + `QuartierDef.kreis`; no separate `loadKreise()` |
| Sitemap | Simple Kreis facets (one `knr`, no category, no Quartier), hit-only, page 1 |

---

## 4. Data model

### 4.1 `FilterState`

```ts
type FilterState = {
  typ: ListType | null;
  kategorien: string[];
  quartier: string | null;
  kreis: number | null;
  zeit: ZeitFacette | null;
  page: number;
};
```

**Invariant:** `kreis` and `quartier` are never both non-null. Helpers enforce it; `parse` rejects both tokens.

Every existing `FilterState` literal gains `kreis: null`.

### 4.2 `QuartierDef`

```ts
type QuartierDef = { name: string; slug: string; kreis: number | null };
```

`loadQuartiere` reads `properties.kreis`:

| Value | Result |
|---|---|
| Absent or JSON `null` | `kreis: null` |
| Non-negative integer (JSON number) | that integer |
| Anything else (string, float, negative, `true`) | throw — same class of error as a missing `name` |

Allowed Kreis numbers are the distinct non-null `QuartierDef.kreis` values, sorted numerically (`1`, `2`, … `12`, or `99` in GZ fixtures). A helper `kreisNumbers(quartiere): number[]` is the only place that list is derived.

Quartiere with `kreis: null` still appear in the Quartiere list and on `quartier/{slug}` URLs. They belong to no Kreis URL.

### 4.3 Href helpers

- `withKreis(state, n | null)` — sets `kreis`, sets `quartier: null`, page 1. `n === null` clears place.
- `withQuartier(state, slug | null)` — sets `quartier`, sets `kreis: null`, page 1. Already-clearing `slug === null` also clears `kreis`.
- `forPortalType` / `ensureKategorie` / `toggleKategorie` / `withZeit` keep `kreis` (spread), the same way they keep Quartier.

Header empty `typeState()` includes `kreis: null`. When `filterState` is present, “Alle {Typ}” and category links keep Kreis like Quartier and Zeit.

---

## 5. URLs

Place occupies **one** slot, after `kategorie`, before `zeit`:

```
ort   := kreis | quartier
kreis := "kreis" "/" knr
knr   := [0-9]+           # in kreisNumbers; no leading zeros except the number 0 (`kreis/04` 404, `kreis/1` valid unlike page `/1/`)
```

`serialize` emits `kreis` **or** `quartier`, never both. Examples (`{base}` `/`):

- `/de/liste/kreis/4/`
- `/de/karte/treffpunkt/kreis/4/`
- `/de/agenda/aktivitaet/kreis/4/zeit/woche/`
- `/de/liste/kreis/4/2/` — Kreis 4, page 2
- `/de/liste/quartier/langstrasse/` — unchanged

`parse` returns `null` (404) when:

- both `kreis` and `quartier` appear
- `knr` is unknown, empty, has leading zeros (`kreis/04`), or is not all digits
- `kreis` with no `knr` segment
- any previous 2.5 / Zeit grammar failure

`/de/liste/kreis/4/quartier/langstrasse/` is 404, not a drill-down.

`parseFilterPath(segments, allowedKeys, quartierSlugs, allowedKreis, options?)` — `allowedKreis` is a required `Set<number>` after Quartier slugs. Every call site including Abo `parseAboFilter` is updated. Empty-root `allowRoot` still requires `kreis === null`.

---

## 6. Matching

`applyFilter` does **not** read `entity.kreis`.

When `state.kreis !== null`:

1. Collect **slugs** of `QuartierDef`s whose `kreis === state.kreis`.
2. Keep the entity if `effectiveQuartier(entity, byId)` is non-null and `slugifyQuartier(name)` is in that slug set (same comparison as a Quartier URL).
3. Null / unresolved Quartier → exclude.

`applyFilter` options include the Quartier list (`quartiere: QuartierDef[]`). If `state.kreis !== null` and that list is missing, throw (programming error). Call sites that already load quartiere pass them through; enumerate, sitemaps, Abo, and tests do the same.

When `state.quartier !== null`, matching is unchanged (`slugifyQuartier(name) === state.quartier`).

Aktivität / Ressource inheritance stays in `effectiveQuartier` (own → Treffpunkt → Organisation). No second `effectiveKreis`.

---

## 7. Wording

Visible Kreis label is always `Kreis {n}` (no padding: `Kreis 4`, `Kreis 11`).

Place phrase:

| Place | Mid-sentence | Mixed-only heading | Meta core |
|---|---|---|---|
| Quartier `Langstrasse` | `in Langstrasse` | `In Langstrasse` | `… in Langstrasse` |
| Kreis 4 | `im Kreis 4` | `Im Kreis 4` | `… im Kreis 4` |

Examples:

- Type + Kreis: `Treffpunkte im Kreis 4`
- Type + cats + Kreis: `Treffpunkte – Essen im Kreis 4`
- Mixed + Kreis: `Im Kreis 4`
- Type + Kreis + Zeit: `Treffpunkte im Kreis 4 – Diese Woche`
- Meta type + Kreis: `Liste der Treffpunkte im Kreis 4.`
- Meta mixed + Kreis: `Liste im Kreis 4.`

JSON-LD `name` uses `filterHeading` (visually hidden `h1` unchanged in role). `filterHeading` / `filterPageTitle` / `filterMetaDescription` / `agendaPageTitle` / Karte title resolve Kreis from `state.kreis` directly; they do not need a name map.

Abo scope heading uses the same helper. `normalizeAboState` keeps `kreis`. `exactCalendarHref` returns `null` when `kreis !== null` (no Kreis ICS).

---

## 8. Browse chrome

Liste, Karte, and Agenda keep one Ort `<details>` in `FilterBar.astro` (browse-filter-chrome §5.4 amended).

**Summary:** `Kreis {n}` if `state.kreis !== null`; else current Quartier **name**; else **Quartier**.

**Panel**, no JavaScript, native `<details>`:

1. **Alle Orte** — the only clear control; `withKreis(state, null)` (also clears Quartier). Replaces **Alle Quartiere**.
2. **Kreise** — omit this group when `kreisNumbers(quartiere)` is empty. Otherwise one item per `knr`, sorted numerically, text `Kreis {n}`, href `withKreis(state, n)`. Current Kreis is `aria-current="true"` and is **not** a self-clear link (`<span>`, same as today’s current Quartier).
3. **Quartiere** — existing names in `loadQuartiere` order; `withQuartier` (clears Kreis). Current Quartier is still not a self-clear.

Group labels are not extra `h2`s (browse pages already have a visually hidden `h1`). Use a `<p>` (or equivalent) plus `role="group"` / `aria-label` on each list (`Kreise`, `Quartiere`).

Styling stays the existing select-like `<details>` (cut corner, ink border, `NavArrow`). Do not add a second dropdown or a Kreis chip row.

beispiel-stadt and mini-instance have `kreis: 1` on Testquartier: the Kreise group shows **Kreis 1**. That is enough for chrome in CI.

---

## 9. Enumeration, prerender, sitemap

Place values in `enumerateFilterStates` are `null | { quartier } | { kreis }`, **not** a cartesian product of slugs × `knr`s. Skip the empty combination (no typ, no categories, no place, no Zeit) as today.

Hit-only prerender and 0-hit on-demand `noindex` are unchanged. `staticFilterPathsWithHits` / catch-all `parse` use allowed `knr`s.

**Sitemap** (Liste `listLocs` and Karte `karteLocs`): after existing Quartier singles, add page-1 URLs with **exactly one** Kreis, no `kategorie`, no Quartier, no Zeit, each `typ` plus mixed, skip 0 hits. Do not add `kategorie/…/kreis/{n}`, Kreis page 2+, or Kreis+Zeit as simple facets.

Agenda sitemap stays type/hub only (no simple Kreis locs in this slice).

---

## 10. Architecture

```
loadQuartiere() → QuartierDef[] { name, slug, kreis }
        │
        ├─ kreisNumbers
        ├─ parse(…, quartierSlugs, allowedKreis)
        ├─ applyFilter(…, { quartiere })
        ├─ withKreis / withQuartier (XOR)
        └─ FilterBar Ort panel + filterHeading im/in

/de/{liste|karte|agenda}/…/kreis/{n}/
```

Python, instance geojson files, 2.2 export paths, and 2.3 detail JSON-LD shape are unchanged.

Layout on disk (existing files; no new package):

- `core/web/src/lib/filter/state.ts`, `parse.ts`, `hrefs.ts`, `apply.ts`, `heading.ts`, `enumerate.ts`
- `core/web/src/lib/export/load-config.ts`
- `core/web/src/components/FilterBar.astro`, `Header.astro` (`typeState`)
- `core/web/src/lib/liste/sitemap.ts`, `karte/sitemap.ts`
- `core/web/src/lib/abo/canonical-filter.ts`
- Catch-alls already call `parse`; they pass allowed `knr`s
- Tests: `filter.test.ts` plus chrome assertions in list/karte/agenda build tests

---

## 11. Errors

| Event | Result |
|---|---|
| Unknown / padded `knr`, both place tokens, extra segments | not generated → 404 |
| Valid Kreis, 0 hits | page 1 responds; **Keine Einträge.**; `noindex` when on-demand |
| Quartier `kreis: null` | Quartiere list only; no Kreis membership |
| `properties.kreis` present but not a non-negative integer | `loadQuartiere` throws at startup / test |
| Related Treffpunkt missing | `effectiveQuartier` null → excluded from Kreis URLs |
| Abo stored path with `kreis/{n}` | `parseAboFilter` accepts when `knr` is allowed; heading `Im Kreis {n}` / type variant |

---

## 12. Testing

No network. Do not commit generated JSON. Do not hardcode Zürich Quartier names in `core/web/` production code; unit tests may use invented names (Hard / Escher Wyss are fine in a test `QuartierDef[]`).

**Unit**

- `parse` / `serialize` round-trip: `kreis/4`; `aktivitaet/kreis/4/zeit/woche/2`. `kreis/04`, `kreis/999` (not in allowed set), `kreis/4/quartier/x` → `null`
- `withKreis` clears Quartier; `withQuartier` clears Kreis; `withKreis(state, null)` clears both
- `applyFilter`: two defs (Kreis 4: Hard + Langstrasse; Kreis 5: Escher Wyss). Kreis 4 keeps Hard/Langstrasse via own or inherited Quartier; drops Escher Wyss; drops null Quartier
- Headings: type+Kreis → `Treffpunkte im Kreis 4`; mixed → `Im Kreis 4`; Quartier still `Treffpunkte in Testquartier` / `In Testquartier`
- Meta: `Liste der Treffpunkte im Kreis 4.`
- Sitemap helper: includes `/de/liste/kreis/1/` when that URL has hits; excludes `kategorie/meet/kreis/1/` even if prerendered; excludes Kreis page 2
- `exactCalendarHref` is null when `kreis` is set

**Build (mini-instance)**

Mini-instance Testquartier has `kreis: 1`. `/de/liste/kreis/1/` has the same hits as `/de/liste/quartier/testquartier/`. `/de/karte/treffpunkt/kreis/1/` has the same hits as `/de/karte/treffpunkt/quartier/testquartier/`. Ort panel contains **Alle Orte**, **Kreis 1**, and **Testquartier**. On the Kreis URL, **Kreis 1** is `aria-current="true"` and not an `<a>`. No `client:` in FilterBar.

**CI (`CHREISPLUS_BEISPIEL_BUILD`)**

After pipeline `--force` on `core/beispiel-stadt`, at least one `/de/liste/kreis/<n>/index.html` exists for an `n` from that instance’s geojson. Two-Kreis exclusivity stays a unit test (beispiel-stadt has a single `knr`).

---

## 13. Out of scope reminders

Do not build Kreis landing pages. Do not match stored `entity.kreis`. Do not add ICS per Kreis. Do not import `instance-zuerich` from `core/web` or `core/src/chreisplus`. Do not change Python geo assignment. Do not reopen 2.5 Boolean logic for categories, Zeit windows, or Ansicht mounts.

Next spec (later): a Kreis landing that composes Karte + next Aktivitäten on `kreis/{n}`.

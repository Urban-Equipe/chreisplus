# chreisplus — Quellenverzeichnis

Date: 2026-09-14  
Status: draft for review  
Authoritative product spec: [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — *Datenmodell → Organisation → Quellenverzeichnis*; Abnahmekriterium *Offenheit* («Das Quellenverzeichnis ist öffentlich und wird aus dem Quellregister generiert»)  
Field names and types: [Datenmodell – Feldreferenz](https://app.notion.com/p/3c96f6354c4d81438bfee4c3bd173403) — *Organisation*, *Quellregister-Eintrag*  
Amends: `docs/superpowers/specs/2026-09-10-site-footer-design.md` §2 (the public Quellenverzeichnis is no longer a non-goal) and §4.1 (one extra footer link)

This spec is the implementation contract for the first public **Quellenverzeichnis**: a footer link and a static page of organisation cards, each listing that organisation’s active sources. The YAML files remain the **Quellregister**; the page is generated from them at Astro build time.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Do not recreate `LICENSE`, `NOTICE`, or `DATA-LICENSE.md`. Do not change the Python pipeline.

---

## 1. Goal

A visitor can open **Quellenverzeichnis** from the site footer and see, without JavaScript, which organisations are currently harvested and from which sources. The page cannot drift from the register: it is built from `quellen/*.yml` plus `state/source_runs.json` and the existing entity join.

Success is the acceptance tests in §8, run offline in CI against `core/beispiel-stadt`.

## 2. Non-goals

- Opt-out / Abmeldung form, moderation, or mail
- Analytics or «Aufrufe» on the directory
- Adapter, Frequenz, Lizenz, Selektoren, Mapping, or other crawl internals on the page
- Inactive sources (`aktiv: false`)
- Organisation detail routes (`/de/organisation/…`)
- Reusing `EntryCard` (no image, no category chips)
- Filtering the catalogue lists by source
- A pipeline-written `quellenverzeichnis.json` (or any new canonical artifact)
- Driving cards from `data/organisationen/` JSON
- English locale
- Changing Apache vs CC-BY-SA 4.0
- Opening external links in a new tab
- Redesigning Header, AboPanel, or the rest of the footer (logos, CC, GitHub)

## 3. Decisions

| Topic | Choice |
|---|---|
| Public name | **Quellenverzeichnis** (Quellregister stays the internal YAML name) |
| URL | `{base}de/quellen/` |
| Card unit | One card per organisation; active sources listed on that card |
| Source row | Name, entity type, last harvest, public link — **no licence** |
| Visibility | Only `aktiv: true`. An organisation whose every source is inactive does not appear |
| Data path | Astro reads `quellen/*.yml` at build (package `yaml` already in `core/web`) |
| Grouping key | Exact `organisation.name` (no website merge, no fuzzy match) |
| Harvest stand | `state/source_runs.json` keyed by source `id`, not entity `last_seen` |
| Public link | `public_url` if set, else `url` only when it starts with `http://` or `https://`. Never `file:` |
| Quartier | Only if present on the YAML `organisation` object; never inferred from coordinates |
| Sort | `localeCompare` with `de`: organisations by name; sources on a card by source `name` |
| Shell | Same as Rechtliches / Open Data: `page-shell--detail-prose` |
| Footer slot | After Open Data, before Fehlende Quelle melden? |

## 4. Data (`loadQuellenverzeichnis`)

Add `core/web/src/lib/quellen/register.ts` (name may vary; keep it under `lib/quellen/`). It takes the same `instanceDir` as `loadEntities` (`CHREISPLUS_INSTANCE` via existing `resolveInstanceDir`).

### 4.1 Load

1. Glob `quellen/*.yml` in the instance directory, sorted by path.
2. Parse each file with `yaml`. If the file is not a mapping, or any of `id`, `name`, `organisation.name`, `aktiv`, `entitaet`, `url` is missing, **throw** and fail the build. Do not skip broken files.
3. Keep only `aktiv === true`.
4. Do not import mapping, selectors, adapter, lizenz, frequenz, or pagination into the public model.

Missing `quellen/` directory, or zero active sources: return an empty list. The page still builds.

### 4.2 Group

Group by exact `organisation.name`. If websites differ inside the group, still one card; do not split and do not warn at runtime.

For **website** and **quartier** independently: walk the group in the same `de` sort as the source list and take the first non-empty string. If none, omit that field.

### 4.3 Join

- **Stand (source):** `state/source_runs.json` value for that source `id`. Missing file or missing key → no stand for that source.
- **Stand (organisation):** the latest instant among the group’s source stands, compared as ISO-8601 timestamps. If every source lacks a stand, omit the organisation stand.
- **Counts:** from `loadEntities(instanceDir)`, counting records whose `source` equals the YAML `id`. Public catalogue types only: `treffpunkt`, `aktivitaet`, `ressource`. Do not count `organisation` JSON files on the card.

### 4.4 Public href

```
href = public_url
  ?? (url starts with http:// or https:// ? url : null)
```

`file:` and any other scheme yield `null` (name is text, not a link).

## 5. Page `/de/quellen/`

New Astro page, `lang="de"`, `Header` with `activeType={null}`, `ThemeStyles`, `SiteFuss`, `WebPage` JSON-LD like `de/rechtliches/`. `prerender` remains the static default. Include in `sitemap.xml` via `fussLocs` (or a sibling helper that `buildSeoFiles` already concatenates — extend `fussLocs` rather than a third footer sitemap).

**`h1`:** Quellenverzeichnis

**Intro (exactly, always):** `Diese Übersicht zeigt, welche Organisationen derzeit erfasst werden.`

**Empty (exactly, in addition to the intro, only when the grouped list is empty):** `Zurzeit sind keine aktiven Quellen eingetragen.`

**Document title / meta description:** short factual German (e.g. title `Quellenverzeichnis`, description `Organisationen und Quellen, die Chreisplus derzeit erfasst.`). Indexable.

No JavaScript. No third-party hosts. No new typefaces, brand colours, or motion. `prefers-reduced-motion` needs no extra rule.

## 6. Card

New component (e.g. `QuelleOrgCard.astro`). **Do not** reuse `EntryCard`.

Markup outline:

- Outer list of cards (`<ul>`), one `<li>` per organisation, one column.
- Each card is an `<article>`. Organisation name is `h2`. If `organisation.website` is a non-empty string, wrap the name in `<a href={website}>`. Otherwise plain text.
- Quartier: one line, only when the YAML value is a non-empty string.
- Erfasste Entitäten: one line, only when at least one of the three counts is > 0. Format with middle dots, **omit zero types**, plural labels from `LIST_HEADING`: `Treffpunkte` · `Aktivitäten` · `Ressourcen`. Example: `12 Treffpunkte · 4 Aktivitäten`. Not links.
- Stand (organisation): only when a timestamp exists. Visible text via `formatStandVisible(iso)` (never call it with `null` — that helper’s `Stand unbekannt` must not appear on this page). Wrap in `<time datetime={iso}>`. Prefix `Stand: ` like the detail pages.
- Nested list of sources, `de`-sorted by `name`:
  - Name: `<a>` when href is non-null, else text
  - Entity type label: `TYPE_LABEL` for `treffpunkt` / `aktivitaet` / `ressource`; `Organisation` for `organisation`
  - Source stand: same `<time>` rule as the organisation stand; omit when missing

Hit areas for in-card links follow the site’s 44px-equivalent where the control is a standalone link; inline name links in the heading follow existing `h2 a` practice on list cards.

## 7. Footer (`SiteFuss`)

Keep the single footer. Insert one link in Block 1, visible text **Quellenverzeichnis**, `href={`${base}de/quellen/`}`.

Order of page links:

1. Rechtliches → `{base}de/rechtliches/`
2. Open Data → `{base}de/open-data/`
3. Quellenverzeichnis → `{base}de/quellen/`
4. Fehlende Quelle melden? → `{base}de/quelle-melden/`

Layout, logos, CC, GitHub, mobile stacking, and 44px-equivalent targets stay as in the 2026-09-10 footer spec. External links stay same-tab.

## 8. Acceptance

Run offline in CI against `core/beispiel-stadt` after the usual web build (pipeline `--force` is not required for the YAML-only grouping; entity counts and stands use whatever `data/` and `state/` the harness already provides).

1. `SiteFuss` HTML contains the four page links in the order in §7. Existing `href="…/de/quelle-melden/"` remains on every `SiteFuss` surface.
2. `/de/quellen/` builds to 200 with `h1` Quellenverzeichnis and the intro sentence in §5.
3. **Test Org** is exactly one card. It lists source names **Test Orte** and **Test Programm** (YAML ids `orte`, `programm`). Those sources are not separate organisation cards.
4. Inside the card list, visible copy does not name adapters (`ics`, `rss`, `jsonld`, `rest`, `crawl`, `geojson`, `manuell`), licence enum tokens (`cc0`, `cc-by`, `cc-by-sa`, `proprietaer`, `unklar`), or `file:`. The footer CC badge (`BY-SA 4.0`) is unchanged and is not this check.
5. A `file:` source URL is not an `href`. A source with `public_url` uses that href, not the fetch `url`.
6. `{base}de/quellen/` appears in `sitemap.xml`. `fussLocs` includes it after Open Data.
7. Helper: missing `quellen/` or only `aktiv: false` returns `[]`. Page with an empty list still shows the intro, plus the empty sentence in §5, and no `<article>`.
8. Invalid YAML or a YAML file missing a required field in §4.1 throws (unit test).
9. Helper omits stands when `source_runs.json` is missing; HTML for that fixture has no `Stand unbekannt`.
10. `core/web` tests, typecheck, and `astro build` against `core/beispiel-stadt` stay green. `core/web` and `core/src/chreisplus` still do not mention `instance-zuerich`.

## 9. Out of scope later

- Opt-out from the directory
- Aufrufzahlen per organisation
- Inactive sources marked as such
- Quartier inferred from harvested Treffpunkte
- Per-source filter URLs into Liste / Karte / Agenda
- English locale of this page

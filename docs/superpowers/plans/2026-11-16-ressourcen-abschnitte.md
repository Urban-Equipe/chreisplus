# Plan: Ressourcen in Abschnitten

**Spec:** `docs/superpowers/specs/2026-11-16-ressourcen-abschnitte-design.md`
**Branch / PR:** `feat/ressourcen-abschnitte`
**Date:** 2026-11-16

Each step ends green (Biome, `astro check`/tsc, Vitest; Ruff and pytest where Python changes) and is one commit.

## 1. Data model

- `core/schemas/ressource.json`: enum `raeume, material, finanzierung, wissen, unterstuetzung`; drop the `anyOf` place requirement; add `weblokalisierung` (string|null).
- `instance-zuerich/quellen/stadt-zuerich-nachbarschaftshilfe.yml`: map `weblokalisierung: properties.www`.
- Tests: `core/tests/transform/test_validate.py` (no place is valid; new enum values valid; unknown value invalid); NBH quellen-load test expects `weblokalisierung`.
- `core/web/src/lib/export/load-config.ts`: `RESSOURCENARTEN` defaults and `loadRessourcenarten(instanceDir)`; `instance-zuerich/ressourcenarten.yml` with the copy of spec §3.1. Test: defaults, override order, unknown key throws.

## 2. Link target and card model

- `lib/ressource/link.ts`: `ressourceHref(entity, byId)` (= `publicQuelleHref`) and `shortlink(url)` (host without `www.`).
- `lib/liste/card.ts`: `CardModel.external`, `href: string | null`; Ressourcen get the website.
- Callers that assumed a string `href`: `EntryCard`, `KartenAuswahl`/`resolve-pin.ts`, `hervorhebung/model.ts`, `kreis/landing.ts`, `liste/jsonld.ts`. Ressourcen without a link are skipped where a link is required (JSON-LD, highlights) and rendered unlinked elsewhere.
- Tests: card model for a Ressource with `weblokalisierung`, with only `source_url`, with neither.

## 3. Ressourcen page

- `lib/ressource/abschnitte.ts`: `ressourcenAbschnitte(entities, arten)` → ordered sections with entries (sorted by title), located count, band ground (from the end: last = paper).
- `components/RessourceKarte.astro`, `components/RessourcenSeite.astro`, `styles/ressourcen.css`, `scripts/ressourcen-client.ts` (Alle anzeigen).
- `pages/de/liste/[...pfad].astro`: `typ === "ressource"` renders `RessourcenSeite`; `page ≥ 2` → 301 to the page-less path.
- Section map: `Karte mode="area"` with the section's located Ressourcen (`buildMapFeatures` on the subset).
- Tests: sections order/empty/ground parity; page renders sections and external links (build harness).

## 4. Filter

- `lib/filter/apply.ts`: Ressourcen without place pass Ort facets.
- `lib/filter/sentence.ts`, `SatzTitel.astro`: mount `ressourcen` (no count, category part only when set).
- `FilterBlatt.astro`: mount `ressourcen` shows Ort only; `lib/filter/redirect.ts` + `pages/de/filter.ts`: `mount=ressourcen` → `filterPagePath`.
- Abo: check `AboPanel`/abo-blatt wording for `typ: ressource`.
- Tests: apply (place-less stays), sentence, redirect.

## 5. Old detail URLs

- `pages/de/ressource/[slug].astro` → forwarding page (spec §7); remove `TypeFallback.astro` if unused.
- `lib/detail/seo-files.ts`: drop Ressourcen.
- Treffpunkt detail: Ressourcen list uses `RessourceKarte`.
- Tests: sitemap without Ressourcen; forwarding page has refresh, canonical, noindex.

## 6. Docs and verification

- DESIGN.md: new section "Ressourcen" (spec §4–§7, short), update Cards (Image Cascade: Ressource has no card media now), Layout ("Ressourcen Liste keeps FilterBar" goes), Do's/Don'ts.
- Import the Nachbarschaftshilfe locally (`chreisplus run`), run the dev server, check desktop and mobile, axe.

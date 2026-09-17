# Detail mini-map

**Date:** 2026-09-17
**Status:** accepted
**Authoritative product spec:** [chreisplus – Technisches Konzept](https://app.notion.com/p/3746f6354c4d807abaa5e9ef7efef406) — *Ansichten & Filter*, *Präsentationsteil* (MapLibre / PMTiles)
**Visual system:** `DESIGN.md` — Quiet Seasonal Atlas
**Delivers:** Block 2.6 follow-up C — *Embed map on detail pages (mini-map)* (`docs/superpowers/specs/2026-09-01-block2.6-kartenansicht-design.md` §10.3)
**Amends:** that 2.6 spec only by closing follow-up C; `/de/karte/…` behaviour, pin resolution, and the no-foreign-hosts rule stay as written

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains `core/beispiel-stadt`. Tests and CI perform no network requests and do not require WebGL.

This spec is the implementation contract for a one-pin MapLibre locator on Aktivität, Ressource, and Treffpunkt detail pages. It does not geocode, does not add a second map stack, and does not change list/map browse.

---

## 1. Goal

A visitor on a detail page can see **where this offering is**, on the same local basemap as `/de/karte/`, without leaving the page.

- Aktivität and Ressource: the map sits **immediately to the right** of the linked Treffpunkt card when both exist.
- Treffpunkt, or any detail page with a pin but no linked place-card: the map occupies **that same lower slot**, full width of the wide shell. Hero description does not move.

Success is the acceptance tests in §9, run offline in CI.

## 2. Non-goals

- Embedding the map on Liste (2.6 follow-up B)
- Changing `/de/karte/…` filter pages, clustering, popups, zoom pullback, or JS-hint copy
- Client-side or map-click geocoding; filling missing `lat`/`lon` in the web app
- Per-entity map URLs, “open in Karte” deep links, or Organisation pins
- Foreign tile hosts, geo.admin.ch embeds, raster snapshots, or a second MapLibre bundle
- Moving description, Quelle, Stand, or Korrekturhinweis out of the hero
- New colours, type families, drop shadows, or card radii
- Denormalizing Treffpunkt coordinates onto Aktivitäten in canonical JSON

## 3. Decisions

| Topic | Choice |
|---|---|
| Pages | Aktivität, Ressource, Treffpunkt detail (`de/{typ}/[slug].astro`) |
| Placement | Lower related slot (below hero + Korrekturhinweis), never in the hero |
| With linked Treffpunkt card + pin | One section, heading `Treffpunkt`. Card and map occupy adjacent listing-grid tracks (not 50% of the shell); same row height |
| Pin, no linked place-card | Same slot, heading `Ort`, map full width of the wide shell (`page-shell--wide`, not the 48rem prose column) |
| Card, no pin | Today’s card-only section; no empty map |
| No card, no pin | Nothing new |
| Description | Stays in the hero on all three pages |
| Missing coordinates | Omit the map (`resolveMapPin` null) |
| Stack | Existing `Karte.astro` + `karte-client.ts` + local PMTiles / `basemap-style.json` |
| Interactivity | Pan and zoom on; navigation control on |
| Clustering | Off in locator mode (one point) |
| Popup | Off in locator mode (already on the entry) |
| Camera | Tight pad around the point, street-level; **no** browse `zoomForDefaultView` pullback |
| Pin colour | Page entity type × season marker fill/stroke. Browse `/de/karte/` still passes Treffpunkt marker colours; do not change that here |
| Without JS | Canvas hidden; one line `Die Karte benötigt JavaScript.` Card (if any) remains usable |
| Related Aktivitäten / Ressourcen on Treffpunkt | Unchanged, **below** the Ort map |

## 4. Layout

The related slot already lives in `page-shell--wide` (today’s Treffpunkt card on Aktivität). The map joins that slot. It does not enter `page-shell--detail-prose`.

### 4.1 With linked Treffpunkt card and pin

Section heading: **Treffpunkt** (existing copy).

The card keeps **listing-column width** (today’s `.eintrags-liste` track: one of three from 64rem, one of two from 40rem, full slot below 40rem). The map is the **next track** in that same grid: directly adjacent, same column width, `align-items: stretch` so the canvas matches the card’s row height (3:2 media plus body). The third track on desktop stays empty. Do not grow the card or the map to 50% of the 90rem shell — that would be wider than every other `EntryCard`.

Narrow (< 40rem): one column; card then map; map full width of the slot; canvas `aspect-ratio: 3 / 2` (card-media tall). Do not use browse `min-height: 28rem`.

`.detail-ort` is the grid. Direct children: the one-item card list, then `Karte`. The list is a single grid item (not a nested 3-column `.eintrags-liste`). The map is not an `li` inside the card list.

### 4.2 Pin without linked place-card

Section heading: **Ort**.

No `EntryCard`. Map full width of the wide slot. Canvas `aspect-ratio: 3 / 2`. Used on:

- Treffpunkt detail when `resolveMapPin` is non-null
- Aktivität or Ressource with a pin but no resolvable Treffpunkt (own `lat`/`lon` only)

On Treffpunkt, Aktivitäten and Ressourcen lists keep their current headings and cards and render **after** this Ort section.

### 4.3 Chrome

Quiet Seasonal Atlas, same frame as browse:

- Muted wash, mixed-ink hairline, cut-corner canvas `border-radius: 0 1rem 1rem 1rem`
- No drop shadow, no square card radius on the map
- Attribution: existing German line, Regular 0.75rem, always visible (not hover-only)
- Map wrap has no extra 1.5rem browse block margin that would unbalance the card+map row; spacing follows the related-section gap already used for `h2` + `eintrags-liste`

## 5. Architecture

One MapLibre stack. Locator is a **mode** on the existing module, not a fork.

```
detail [slug].astro
  → resolveMapPin(entity, byId, base)
  → DetailOrt { heading, cardEntity | null, pin | null, … }
       → optional EntryCard
       → Karte mode=locator (one-feature GeoJSON)
```

| Unit | Responsibility |
|------|----------------|
| `resolveMapPin` | Unchanged. Own finite `lat`/`lon`, else linked Treffpunkt coords, else null |
| `buildMapFeatures([entity], byId, base)` | One-feature FeatureCollection when the pin exists; do not add a second pin builder |
| `DetailOrt.astro` | Heading, optional card, locator `Karte`, the 4.1 / 4.2 grid |
| `Karte.astro` | New `mode` (`browse` default, `locator`). Locator: unique `containerId` (`chreisplus-detail-karte`), locator JS-hint, `data-karte-mode="locator"` |
| `karte-client.ts` | Locator: `cluster: false`, no cluster layers, no popup / unclustered click, no `zoomForDefaultView` pullback, hide canvas until `karte-ist-aktiv` |
| `karte.css` / `detail.css` | Locator sizing (stretch vs 3:2), hide `.karte-canvas` until `.karte-ist-aktiv`, do not change browse `.karte-canvas { min-height: 28rem }` |

`transform_record`, geocoder, and canonical JSON are out of this slice. If a record has no stored coords, the map is omitted until a pipeline run stores them.

### 5.1 `Karte` locator contract

Browse remains the default. Every new flag defaults to today’s browse behaviour.

Locator:

- Features: exactly the one Point from `buildMapFeatures` for the **page** entity (properties `id` / `href` / `titel` / `entitaet` of that entity, even when coords were inherited)
- `styleUrl`: `{base}karte/basemap-style.json` (same as browse)
- `pinColor` / `pinStrokeColor`: `theme.types[entity.entitaet].markerFill` / `markerText` for `treffpunkt` \| `aktivitaet` \| `ressource`
- JS hint: `Die Karte benötigt JavaScript.` — not the browse sentence about the list below
- Until `karte-ist-aktiv`: do not show the empty canvas (no large muted box). Hint + attribution may show; canvas is shown when MapLibre has mounted
- `aria-label="Interaktive Karte"` stays

If `mountKarte` throws, the wrap does not gain `karte-ist-aktiv`; the visitor keeps the hint.

### 5.2 Page wiring

`de/aktivitaet/[slug].astro` and `de/ressource/[slug].astro`:

- `treffpunktOk` as today (resolved Treffpunkt or null)
- `pin = resolveMapPin(entity, byId, base)`
- Render `DetailOrt` when `treffpunktOk !== null || pin !== null`
- Pass the Treffpunkt into the card only when `treffpunktOk !== null`

`de/treffpunkt/[slug].astro`:

- `pin = resolveMapPin(entity, byId, base)`
- Render `DetailOrt` with no card when `pin !== null`, **before** the Aktivitäten / Ressourcen sections
- Do not put the map beside related Aktivität cards

## 6. Errors

Best-effort UI. A missing map never fails the build and never blocks the rest of the page.

| Situation | UI |
|-----------|----|
| `resolveMapPin` null | No `Karte`, no `Ort` section. Treffpunkt card still renders if `treffpunktOk` is set |
| `weblokalisierung` only, no coords | No map |
| Linked Treffpunkt missing from the entity index | No inherited pin; own coords still map |
| Incomplete pair (only `lat` or only `lon`) | No pin (existing `resolveMapPin`) |
| JavaScript disabled | Hint only; canvas hidden; card usable |
| MapLibre / WebGL failure | Hint remains; canvas stays hidden |
| Zero or several map nodes | One locator per detail page (`containerId` `chreisplus-detail-karte`) |

Do not show “Kein Ort hinterlegt.” Do not zoom to instance default bounds without a pin. Do not link to `/de/karte/` as a substitute.

## 7. Accessibility and constraints

- WCAG 2.2 AA. Focus outline on map controls uses `--focus-color`. Pan/zoom is additive; the card and the rest of the page remain the no-JS path.
- Public copy is German. No new locales.
- No foreign hosts: MapLibre, PMTiles, style, fonts, and the brush stay on-origin (existing build contract).
- Touch: MapLibre navigation control stays; do not invent a second control set. Related cards keep 2.75rem hits.
- `prefers-reduced-motion`: keep MapLibre’s existing camera jumps; do not add decorative motion on the locator.

## 8. Tests

TDD. Fixture-only. No GeoAdmin. No WebGL in CI (pure functions + HTML assertions).

**HTML (detail, `beispiel-stadt` / mini-instance / pin fixture)**

1. Aktivität with linked Treffpunkt and a pin: section `Treffpunkt` contains `EntryCard` markup and `[data-karte][data-karte-mode="locator"]` with a FeatureCollection of **one** Point. Feature `properties.href` is the Aktivität detail path. Pin colour data attributes are the Aktivität marker tokens, not Treffpunkt’s.
2. Same page, coordinates null on both Aktivität and Treffpunkt: Treffpunkt card present; **no** `[data-karte]`.
3. Aktivität with own `lat`/`lon` and no `treffpunkt_id`: section `Ort`, locator map, **no** Treffpunkt `EntryCard`.
4. Treffpunkt with coords: `Ort` + locator **before** Aktivitäten / Ressourcen lists; no place-card in that Ort section.
5. Treffpunkt without coords: no `Ort` section; related lists unchanged.
6. Ressource with linked Treffpunkt + pin: same pattern as (1) with Ressource marker tokens.
7. Locator hint text is `Die Karte benötigt JavaScript.` and does **not** contain `Liste darunter`. Browse `/de/karte/` hint is unchanged.
8. Detail HTML has no `fonts.googleapis.com` and no third-party script `src`. `data-style-url` is same-origin `…/karte/basemap-style.json`.

**CSS**

9. Card+map share the listing grid: adjacent columns from 40rem up (map in the second track); stack below 40rem. The card does not become a 50% shell column.
10. Locator canvas is not given browse `min-height: 28rem`. Full-width / stacked locator uses `aspect-ratio: 3 / 2`. Beside a card, the map stretch rule is present (`align-items: stretch` / height 100%).
11. `.karte-canvas` inside a locator wrap is not visible until `.karte-ist-aktiv` (or equivalent selector asserted in CSS).

**Client unit tests (`karte-client.ts`, no WebGL)**

12. Locator path: GeoJSON source `cluster: false`; no cluster layer ids; no popup registration. Browse path unchanged (`cluster: true`, popup on unclustered click).
13. Locator camera does not apply `zoomForDefaultView` pullback. Browse still does.

Existing `resolveMapPin` / `buildMapFeatures` tests remain the pin-resolution contract. Do not duplicate them except where a detail page assertion needs the HTML outcome.

## 9. Acceptance criteria

1. Aktivität and Ressource detail: when a linked Treffpunkt card and a pin both exist, the map is directly to the right of that card on a wide viewport and stacked under it on a narrow one.
2. Treffpunkt detail (and any pin-only page): the map is in that same lower slot, full width, heading `Ort`; the hero description is unchanged.
3. No pin → no map. No empty slot, no default city view.
4. One existing MapLibre / PMTiles stack; locator mode does not alter browse clustering, popups, zoom pullback, or list-fallback copy.
5. Pin colour follows the **page** type × season markers.
6. Without JavaScript the map canvas is not shown; the rest of the detail page works.
7. CI is offline and WebGL-free; generated instance data is not committed.
8. Shared core and web never hardcode `instance-zuerich`.

## 10. Global constraints

- Shared core must not import or hardcode `instance-zuerich` or source IDs
- Proof instance for CI remains `core/beispiel-stadt`
- Tests and CI perform no network requests and do not require WebGL
- No resources from foreign hosts
- Do not stage `.superpowers/`, `graphify-out/`, test results, generated instance data/state, caches, or unrelated handovers
- Visual: Quiet Seasonal Atlas (`DESIGN.md`); no drop shadows; map is a cut-corner canvas, not a floating card

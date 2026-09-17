# Map viewport card filter

**Date:** 2026-09-17
**Status:** draft for review
**Amends:** `docs/superpowers/specs/2026-09-01-block2.6-kartenansicht-design.md` — this slice delivers a **narrow** follow-up to §10.1: the card list on `/de/karte/…` hides geo cards whose pins sit outside the visible map. It does **not** deliver filter-chip re-filtering without reload, `history.pushState`, or bbox URLs. §3.7 still forbids those.

This spec is the implementation contract for viewport-synced cards on the map view. Server-side `applyFilter`, pin resolution, clustering, JSON-LD, Abo, and the no-JS HTML list stay as 2.6 shipped them.

Hard rules unchanged: `core/src/chreisplus/` never imports or hardcodes `instance-zuerich/`. Proof instance for CI remains `core/beispiel-stadt`. Tests and CI perform no network requests and do not run a live MapLibre / tile session.

---

## 1. Goal

On `/de/karte/…`, with JavaScript enabled, the card list always follows the map camera: a card with a pin is shown only while that pin’s coordinates sit inside `map.getBounds()`. Cards without a pin stay visible. When the excerpt would leave the list empty, a German empty note appears.

Without JavaScript, the page still renders the full filtered HTML list. Viewport state is never written to the URL.

Success is the acceptance tests in §8, run offline in CI.

---

## 2. Non-goals (this slice)

- Filter chips, type links, or map/list toggle without a full navigation (`history`, client `applyFilter`)
- Bounding-box query parameters or shareable viewport URLs
- Filtering by currently rendered cluster/marker features (`queryRenderedFeatures`)
- An opt-in control (“Liste dem Kartenausschnitt anpassen”)
- Changing list view (`/de/liste/…`), detail related lists, Abo, sitemap, or JSON-LD
- Geocoding, new pin rules, or changing `resolveMapPin`
- Announcing every pan/zoom to screen readers
- Antimeridian / world-wrap bounds (instance data is in Switzerland)

---

## 3. Decisions

| Topic | Choice |
|---|---|
| When it runs | Always, on map view only; no toggle |
| Geographic rule | Pin `[lon, lat]` inside the visible canvas bounds, inclusive |
| Clusters | Ignored. A card follows the place’s coordinates, not the cluster icon |
| Pinless cards | Always visible |
| Empty excerpt | Pinless cards remain; if none remain, show *Keine Einträge in diesem Kartenausschnitt.* |
| URL / SEO / Abo | Unchanged; still the server-filtered set |
| No JS | Full list; empty note stays `hidden` |
| Matching | Entity id: feature `properties.id` ↔ `data-entity-id` on the card `<li>` |
| Camera events | `idle` once after initial load fit, then `moveend` and `resize` |

---

## 4. Architecture

The HTML document is still **map ⊆ list** as in 2.6: every pin is an entity in the server-filtered list; pinless entities appear only as cards. Viewport filtering is a client visibility layer on top of that document.

```
applyFilter (SSR)
  ├─ buildMapFeatures → MapLibre pins (unchanged)
  └─ EntryCard list (full filtered set, unchanged membership)
        └─ karte-client: show/hide geo <li> by getBounds()
```

Units:

| File | Responsibility |
|---|---|
| `core/web/src/lib/karte/viewport-cards.ts` | `idsInBounds`, `applyViewportCardFilter` (no MapLibre import) |
| `core/web/src/lib/liste/card.ts` | Add `id` to `CardModel` from `entity.id` |
| `core/web/src/components/EntryCard.astro` | `data-entity-id={model.id}` on the wrapping `<li>` |
| `core/web/src/components/KarteSeite.astro` | `data-karte-liste` on the `<ul>`; hidden empty note |
| `core/web/src/scripts/karte-client.ts` | Read bounds, call the helper, bind list + empty note |
| `core/web/src/components/Karte.astro` | Pass list and empty-note elements into `mountKarte` |
| `core/web/test/karte-viewport-cards.test.ts` | Pure helper + DOM toggling tests |

`idsInBounds` is the only geographic function. `applyViewportCardFilter` is the only DOM mutation for this feature. `karte-client.ts` must not inline either.

### 4.1 `idsInBounds`

```ts
export type ViewportBounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export function idsInBounds(
  features: FeatureCollection,
  bounds: ViewportBounds,
): Set<string>;
```

For each Point feature with a string `properties.id` and numeric `[lon, lat]`:

- include the id when `west <= lon <= east` and `south <= lat <= north`
- skip non-Point geometries, missing ids, and non-finite coordinates

Assume `west <= east` and `south <= north`. Do not unwrap antimeridian bounds.

### 4.2 `applyViewportCardFilter`

```ts
export function applyViewportCardFilter(opts: {
  list: HTMLElement;
  pinIds: ReadonlySet<string>;
  inBoundsIds: ReadonlySet<string>;
  emptyNote: HTMLElement;
}): void;
```

For each `li[data-entity-id]` in `list`:

- if `id` is in `pinIds` and not in `inBoundsIds` → set `hidden`
- otherwise → clear `hidden` (pinless, or pin in bounds)

Then: `emptyNote.hidden` is `false` only when every such `li` is `hidden`. If the list has no `li[data-entity-id]`, leave the empty note `hidden` (the server already rendered *Keine Einträge.*).

Do not remove nodes. Do not change `href`, order, or card contents.

### 4.3 Map client

`mountKarte` gains optional `list: HTMLElement | null` and `emptyNote: HTMLElement | null`. When either is missing, skip viewport filtering (map still mounts).

`pinIds` is the set of `properties.id` on `opts.features` (the same GeoJSON already passed to the map). On each sync:

1. `const b = map.getBounds()`
2. `idsInBounds(features, { west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth() })`
3. `applyViewportCardFilter(...)`

Hook `map.once("idle", sync)` after the existing `load` handler has started the initial `easeTo` / `fitBounds`, plus `map.on("moveend", sync)` and `map.on("resize", sync)`. Do not sync on every `move` frame.

`Karte.astro` looks up `[data-karte-liste]` and `[data-karte-leerer-ausschnitt]` on `document` (siblings of the map wrap, not children of the canvas).

---

## 5. Markup

**EntryCard** (all mounts, including list and detail):

```html
<li data-entity-id={model.id}>
```

Harmless where no map script runs.

**KarteSeite** (only when `filtered.length > 0`):

```html
<p hidden data-karte-leerer-ausschnitt aria-live="polite">
  Keine Einträge in diesem Kartenausschnitt.
</p>
<ul class="eintrags-liste" data-karte-liste>
  …
</ul>
```

Server HTML must ship the note with `hidden`. The existing *Keine Einträge.* (empty filter) and *Keine Einträge mit Ort.* (filter nonempty, zero pins) stay. The new note is only for a nonempty list that JS has fully hidden.

---

## 6. Accessibility and fallback

- Without JS, the list is complete and the empty note is not shown.
- `hidden` on a card `<li>` removes it from the accessibility tree.
- `aria-live="polite"` is on the empty note only, so a fully empty excerpt is announced. Do not live-announce card counts on every pan.
- The existing *Die interaktive Karte benötigt JavaScript…* note is unchanged.

---

## 7. Error handling

- Missing `data-entity-id`: ignore that `li`.
- Feature without `properties.id` or without a Point: ignore that feature (same as today for drawing; it simply cannot match a card).
- `list` or `emptyNote` not in the DOM: map works; cards stay as SSR rendered them.
- Invalid bounds from MapLibre: if `getWest` etc. are non-finite, skip the sync (leave the previous visibility).

---

## 8. Testing

No MapLibre, PMTiles, or browser pan in CI.

**`idsInBounds`**

- pin strictly inside → id present
- pin strictly outside → id absent
- pin on west/east/south/north edge → id present (inclusive)
- two pins, one in / one out → only the inside id
- empty FeatureCollection → empty set
- bounds that contain nothing → empty set
- feature missing `properties.id` or non-finite coordinates → skipped

**`applyViewportCardFilter`** (jsdom / Vitest DOM)

- geo card whose id is in `pinIds` but not `inBoundsIds` → `hidden`
- geo card in `inBoundsIds` → not `hidden`
- card whose id is **not** in `pinIds` (pinless) → not `hidden`, even when `inBoundsIds` is empty
- all remaining cards `hidden` → empty note visible
- at least one card visible → empty note `hidden`
- empty list (no `li[data-entity-id]`) → empty note stays `hidden`

**Markup contracts** (source or build, matching existing Karte/EntryCard tests)

- `EntryCard.astro` emits `data-entity-id`
- `KarteSeite.astro` emits `data-karte-liste` and a `hidden` `data-karte-leerer-ausschnitt` with the German sentence above

Existing layout/card tests that snapshot `EntryCard` markup must accept `data-entity-id`.

---

## 9. Follow-ups (not this slice)

- 2.6 §10.1 remainder: client-side filter chips / `history` without reload
- Bbox in the URL
- Filter by rendered clusters
- Live region for “N Einträge in diesem Ausschnitt” (optional later)

---

## Spec self-review notes (authors)

- No TBD. Inclusive bounds, pinless rule, empty-note rule, and event hooks are explicit.
- §2.6 **map ⊆ list** still holds for HTML membership; JS only hides a subset of geo cards.
- This is not full §10.1; chip filters remain full navigations.
- Tests never need a map runtime; `viewport-cards.ts` must not import `maplibre-gl`.

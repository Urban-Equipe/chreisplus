# chreisplus — Browse filter chrome

Date: 2026-09-10  
Status: draft for review  
Depends on: Block 2.4 Liste, Block 2.5 Filter URLs, Block 2.6 Karte, Block 2.7 Agenda, [Header default views](2026-09-10-header-default-views-design.md).  
Visual layout locked in the 2026-09-10 brainstorm (one wrapping toolbar; type identity in the header).

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Filter URLs stay path segments, usable **without JavaScript**.

This spec **does not** change `FilterState`, `parse` / `serialize`, `applyFilter`, sitemaps, Abo, or Ansicht mount URLs. Header **default mounts** stay as in Header default views (Aktivitäten → Agenda, Treffpunkte → Karte, Ressourcen → Liste). This spec changes header **filter state** in those links and the visible browse chrome.

---

## 1. Goal

On Liste, Karte, and Agenda, type is shown by the **active header menu item**, not by a page heading or a type chip row. Categories, time, and quartier sit in **one wrapping toolbar** with Ansicht. Filters stay link-based and share one component across the three views.

Success is the acceptance tests in §8, run offline in CI against `core/beispiel-stadt`.

## 2. Non-goals

- Mixed-type (`typ === null`) UI. Existing mixed URLs still render; nothing new links to them. A later spec may add Alle back.
- Changing path dialect, query strings, or adding a filter `<script>`
- Client-side filtering without reload
- Remembering the last Ansicht (Header default views still owns mounts)
- Redesigning the Ressourcen header flyout placeholders (räume / wissen / unterstützung)
- Redesigning cards, Abo, pager, Suche, hub `/de/liste/`, diagnosis, or legal pages
- New category keys or `ressourcenart` as a facet
- Changing JSON-LD / `<title>` / meta **wording** (`filterHeading` / `filterPageTitle` / `filterMetaDescription` stay)

## 3. Decisions

| Topic | Choice |
|---|---|
| Views | Liste, Karte, and Agenda share the chrome |
| Type row | Removed. Header is the only type switcher |
| Mixed-type UI | Dropped for now |
| Categories | Multi-select icon toggles (card glyphs), several may be on |
| Time | Text toggle group, exclusive, tap active to clear |
| Quartier | `<details>` styled as a select; options are links |
| Layout | One wrapping row: Ansicht · icons · time · quartier |
| Header “Alle {Typ}” | That type, **no** categories, keep quartier and time |
| Header category link | Same type: toggle. Other type: switch type, keep quartier/time/other categories, **ensure** the clicked key is on |
| Header mounts | Unchanged from Header default views |
| Visible `h1` | Removed. Visually hidden `h1` keeps `filterHeading` |
| Hub `/de/liste/` | Unchanged: no filled type, no toolbar |

## 4. Page chrome

### 4.1 Heading

On typed and mixed browse pages (Liste / Karte / Agenda templates):

- Do **not** render a visible `h1` with class `liste-page-heading`.
- Render `<h1 class="visually-hidden">{heading}</h1>` with the existing `filterHeading(...)` string (empty string is allowed; do not invent a fallback label).
- `<title>`, meta description, and JSON-LD keep using the current heading helpers.

`/de/liste/` hub is out of scope (its `h1` **Liste** stays). Remove unused `.liste-page-heading` CSS once nothing renders it.

### 4.2 Header active type

When `Header` has a non-null active type, that group’s `<summary>` is the filled state:

- Background: `var(--color-type-{typ})`
- Label and `NavArrow`: `var(--color-type-{typ}-marker-text)` (APCA-gated: paper when the fill is dark enough, ink otherwise)
- `aria-current="true"` on that `<summary>`

Inactive groups keep today’s underline + type-coloured arrow. No fill when `activeType` is null (hub, diagnosis, Suche, footer pages).

### 4.3 Toolbar

Directly under the header, one flex row that wraps. Order:

1. Existing `AnsichtNav` (unchanged glyphs and hrefs)
2. Category icon toggles
3. Time toggles
4. Quartier dropdown (`margin-inline-start: auto` when the row fits; on wrap it follows time)

Do not shrink controls below the existing 2.75rem touch minimum. Groups wrap as wholes when possible.

No type links (`Alle` / Treffpunkte / Aktivitäten / Ressourcen) in this bar.

## 5. Components

### 5.1 Shared toolbar

Extract the duplicated filter `<nav aria-label="Filter">` from `ListeSeite.astro`, `KarteSeite.astro`, and `AgendaSeite.astro` into `FilterBar.astro`. That component **also** renders `AnsichtNav` as the first item in the wrapping row (the three pages stop placing `AnsichtNav` themselves).

Props: `state`, `base`, `current` (`liste` | `karte` | `agenda`), plus whatever the page already loads (`kategorien`, `quartiere`, theme assets for icons). Each view passes its mount path helper (`filterPagePath` / `karteFilterPath` / `agendaFilterPath`). Filter links **never** change Ansicht; only `AnsichtNav` does that.

### 5.2 Category icons

Reuse the card glyph (`CategoryIconChip` or the same mask URLs from `theme.assets`). Icon-only; accessible name = `labelDe`. Active keys: filled with the **current page type** colour (same marker pair as the header fill when `state.typ` is set; when `state.typ` is null, use ink/paper). Inactive: outline + type/marker colour, matching card chips.

Each control is an `<a>` to `toggleKategorie(state, key)` on the **current mount**. `aria-current="true"` when selected. Missing icon asset: keep the existing chip fallback glyph.

Show the instance’s category list on all three types (including Ressourcen). Do not special-case Ressourcen in the toolbar.

### 5.3 Time

Labels stay **Heute**, **Dieses Wochenende**, **Diese Woche**. One selected at a time. Href: `withZeit(state, state.zeit === value ? null : value)` on the current mount. `aria-current="true"` when selected. Agenda today uses a non-link `<span>` for the active zeit (cannot clear); this spec **changes** Agenda to the same tap-to-clear links as Liste and Karte.

### 5.4 Quartier dropdown

A `<details>` that looks like a select (cut corner `0 0.75rem 0.75rem 0.75rem`, ink border, `NavArrow` or equivalent).

- Closed summary text: current quartier **name**, or **Quartier** when `state.quartier === null`
- Panel: **Alle Quartiere** (the only clear control; `withQuartier(state, null)`) then one link per `loadQuartiere` name. The current quartier is `aria-current="true"` and is **not** a self-clear link. Other names use `withQuartier(state, slug)`.

No JavaScript. Open/close is native `<details>`.

## 6. Header filter state

### 6.1 Props

Browse pages pass the current `FilterState` into `Header`. `activeType` is `filterState.typ`. Pages without a filter (hub, diagnosis, Suche, Rechtliches, Open Data, Quelle melden, 404) omit `filterState` and keep today’s empty `typeState`: links do not invent a quartier.

### 6.2 Hrefs when `FilterState` is present

Keep Header default views **mounts**. Change only the `FilterState` used to build the path. Always `page: 1`.

Let `kept` be `{ quartier: state.quartier, zeit: state.zeit }`.

| Control | Resulting state |
|---|---|
| Alle Aktivitäten / Treffpunkte / Ressourcen | `{ typ, kategorien: [], ...kept }` |
| Category, **same** `typ` | `toggleKategorie` on current state (quartier/zeit unchanged) |
| Category, **other** `typ` | `{ typ: menuTyp, kategorien: unique sorted (current keys ∪ {clicked}), ...kept }` — do **not** toggle the clicked key off when crossing types |

Without `FilterState`, keep today’s `typeState(typ)` / `toggleKategorie(typeState(typ), key)` (reset quartier/zeit/categories).

### 6.3 Ressourcen flyout

Placeholder labels stay. **Alle Ressourcen** still uses §6.2 when `FilterState` is present.

## 7. Edge cases

- Empty result set: existing **Keine Einträge.** (and map’s **Keine Einträge mit Ort.**) unchanged.
- Mixed-type URL: hidden `h1`, no header fill, toolbar still shows icons/time/quartier, no type row.
- Paging: any filter change still resets to page 1 via existing href helpers.
- `filterHeading` may be empty (untyped, no facets); hidden `h1` may be empty. Do not substitute “Liste”.
- Quartier list length follows the instance (beispiel-stadt is small; Zürich is 34). Dropdown is the scalability measure.

## 8. Acceptance

Run offline in CI against `core/beispiel-stadt` after a pipeline `--force` run as today’s web tests already do. Do not commit generated JSON.

- Typed Liste / Karte / Agenda HTML: no `liste-page-heading`; a visually hidden `h1` contains `filterHeading`.
- Active header `<summary>` has the fill treatment, marker-text colour, and `aria-current="true"`. Inactive summaries do not.
- Filter chrome is one wrapping toolbar including Ansicht. No type chip row.
- Category controls are icon links with accessible names; `toggleKategorie` hrefs on the current mount; `aria-current="true"` when on.
- Time is exclusive with tap-to-clear; quartier is a `<details>` of links plus **Alle Quartiere**.
- On a page with quartier (and optional zeit), header **Alle Aktivitäten** keeps those facets, clears categories, and uses an agenda URL. Header **Essen** on that same typed Aktivitäten page toggles Essen on the agenda mount. Header **Essen** from a Treffpunkte page switches to Aktivitäten on the agenda mount with Essen **on**, quartier/zeit kept.
- Header default mounts unchanged: Aktivitäten → agenda, Treffpunkte → karte, Ressourcen → liste.
- Hub `/de/liste/`: no toolbar, no filled type.
- Mixed filter URL still **200**s; no new mixed-type control.
- JavaScript-disabled: every toolbar and header filter link is a real `href`; `<details>` opens.

Existing tests that require `liste-page-heading` or a visible type row (`build-diagnosis`, `reference-layout`, filter HTML assertions) are updated to the above. Do not weaken Header default views assertions.

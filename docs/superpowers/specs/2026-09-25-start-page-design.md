# chreisplus — Startseite

Date: 2026-09-25  
Status: approved  
Depends on: [Kreis-Startseite](./2026-09-24-kreis-landing-design.md).

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Kreis matching stays the filter’s Quartier expansion. It does not read stored `entity.kreis`. The Kreis landing page stays usable without JavaScript. This start page’s Kreis dropdown is the exception: choosing a Kreis redirects immediately when JavaScript runs, and the arrow button submits the same choice when it does not.

---

## 1. Goal

`/` and `/de/` are the public start page for a city instance. The visitor finishes the sentence **Was läuft im** by opening one Kreis, or stays and scans what is on in the whole city.

Success is the acceptance tests in §11, run offline in CI.

## 2. Non-goals

- Highlighted content (a later spec fills the slot this page leaves empty)
- A public header or footer link to Diagnose
- Dropping the `/de/` prefix from any URL other than serving this same page at `/`
- A map, filter bar, Ansicht switch, week rail, “Vergangene anzeigen”, or Abo panel
- Matching stored `entity.kreis`
- Ressourcen on this page
- Changing the Kreis landing template, Liste, Karte, or Agenda behavior

## 3. Decisions

| Topic | Choice |
|---|---|
| `/` | Renders this page. No redirect document, no link the visitor must press |
| `/de/` | The same page. Canonical URL and sitemap entry |
| Diagnose | Moved unchanged to `/diagnostics/` |
| Kreis control | `<select>` of every configured Kreis, plus an arrow button |
| With JavaScript | `change` sets `location` to that Kreis landing |
| Without JavaScript | The button submits `GET ?kreis={n}`; the server redirects |
| Activities | Kreis-landing rules, no Kreis filter |
| Treffpunkte | Up to 6, publish-stable hash, scope `stadt` |
| **Alle anzeigen** | City Agenda and city Karte, always |
| Highlight | `StartHighlight` renders nothing |
| Index | Always indexable. Canonical is `/de/` on both URLs |

---

## 4. Routes

### 4.1 Start page

`core/web/src/pages/index.astro` and `core/web/src/pages/de/index.astro` both render one shared page component. Both set `prerender = false`.

A request to `/` or `/de/` with no `kreis` query, or with a `kreis` value that fails §6, returns 200 and the page. `Cache-Control: private, no-store`.

A request whose `kreis` query passes §6 returns **302** to `kreisLandingPath(n, base)`, with `Cache-Control: private, no-store`. The redirect is not the old static redirect document. The parameter is `searchParams.get("kreis")` (the first value).

Other public URLs stay under `/de/`. `/de/kreis/{n}/` is unchanged.

### 4.2 Canonical and sitemap

Both HTML responses use `canonicalUrl(startPath(base), site)`, and `startPath` is `{base}de/`. The document at `/` links its canonical to `/de/`. `buildSeoFiles` keeps the existing `/de/` loc and does not add `/` or `/diagnostics/`.

### 4.3 Diagnose

The current Diagnose page moves to `core/web/src/pages/diagnostics/index.astro`. It stays a static page: same sections, same copy, same `page-shell--diagnose`, same header with `activeType={null}`. It is not linked from the portal header or footer. `/de/` is no longer Diagnose.

---

## 5. Page

Shell matches the Kreis landing: `page-shell page-shell--wide`, `Header`, `SiteFuss`, `DetailHead`, `liste.css`, `theme.css`. Header gets `activeType={null}` and no `filterState`, so portal links are city-wide and no type group is current.

Visible `h1`: `Was läuft im`. Document title is the same string. Meta description: `Aktivitäten und Treffpunkte.`

Order:

1. Hero (§5.1).
2. Agenda stand line: `formatAgendaPageStand(resolveBuildInstant())`.
3. `StartHighlight`. No element and no heading.
4. Aktivitäten (§5.2).
5. Treffpunkte (§5.3).

No filter bar, Ansicht switch, week rail, past disclosure, or Abo panel.

### 5.1 Hero

One line: the `h1`, then a form.

```html
<form method="get">
  <select id="start-kreis" name="kreis" aria-labelledby="start-was">
    <option value="" selected>Kreis wählen</option>
    <!-- one option per kreisNumbers(), numeric order -->
  </select>
  <button type="submit" aria-label="Weiter"><!-- NavArrow --></button>
</form>
```

The `h1` has `id="start-was"`. The form has no `action`, so it submits to the URL that rendered it (`/` or `/de/`).

Each Kreis option’s value is the decimal `n` with no leading zero. Its label is `Kreis {n}`. It carries `data-href` set to `kreisLandingPath(n, base)`, so the script does not rebuild the path and does not assume the base is `/`.

`kreisNumbers(quartiere)` supplies every Kreis, including a Kreis with no Treffpunkt and no Aktivität.

The button is the primary button: ink fill, paper glyph, square corners, min-height `2.75rem`, same padding and type size as `.kreis-more`. The glyph is `NavArrow` (`aria-hidden`). The accessible name is **Weiter**. The button stays in the page when JavaScript runs.

The select is a native control, square corners, min-height `2.75rem`, 2px ink border, paper fill, ink text.

A same-origin module (not an inline script; production CSP is `script-src 'self'` without `unsafe-inline`) listens for `change`. If the selected option has `data-href`, it assigns `location.href` to that value. The empty placeholder does nothing.

### 5.2 Aktivitäten

`h2`: `Das läuft heute`.

Cards, day headings, empty copy, and **Alle anzeigen** match the Kreis landing (§5.1 of that spec), with these substitutions:

- The filter passed to `cardModel` is `cityActivityState()`: `{ typ: "aktivitaet", kategorien: [], quartier: null, kreis: null, zeit: null, page: 1 }`.
- **Alle anzeigen** `href` is `agendaFilterPath` of that state: `/de/agenda/aktivitaet/`.

### 5.3 Treffpunkte

`h2`: `Warst du schon mal hier?`

Cards, empty copy, and **Alle anzeigen** match the Kreis landing (§5.2 of that spec), with these substitutions:

- The filter passed to `cardModel` is `cityPlaceState()`: `{ typ: "treffpunkt", kategorien: [], quartier: null, kreis: null, zeit: null, page: 1 }`.
- **Alle anzeigen** `href` is `karteFilterPath` of that state: `/de/karte/treffpunkt/`.

---

## 6. Query redirect

`kreis` is accepted when `parseKreisKnr(value, allowed)` returns a number. `allowed` is `kreisNumbers(quartiere)`. Otherwise the start page renders. No error text.

Examples: `?kreis=4` redirects when 4 is configured. `?kreis=04`, `?kreis=99`, `?kreis=`, and a missing parameter render the page.

The redirect target is always `kreisLandingPath`, including when the form was submitted on `/`.

---

## 7. Selection

`lib/kreis/landing.ts` keeps `selectKreisActivities` and `selectKreisPlaces` as the Kreis entry points. Their results do not change.

Shared internals take `kreis: number | null`. `null` does not set a Kreis filter, so `applyFilter` keeps every Quartier. `selectCityActivities` and `selectCityPlaces` pass `null`.

Activity rules are the Kreis rules: visit clock `resolveNow()`, Agenda mount, `cutPast: false`, 7-day window, remaining rows only, today is a floor of nine and not a cap.

Treffpunkt candidates are `applyFilter` with `cityPlaceState()`, `mount: "liste"`. Rank uses `treffpunktSampleRank(buildInstant, "stadt", slug)`. Sort by that rank, then slug. Take six. The string `"stadt"` is the scope, so the city sample is not the Kreis sample for any `n`. The visit time does not change the sample.

`cityLanding(...)` returns `{ activities, places }`. It does not compute `indexable`.

`cityLandingJsonLd`, only when at least one card is shown, is the Kreis CollectionPage shape with `name` `Was läuft im` and `@id` / `url` of `startPath`. Card order is activities, then the Treffpunkt sample.

---

## 8. Files

| File | Role |
|---|---|
| `core/web/src/lib/kreis/landing.ts` | City selection, `startPath`, `cityLanding`, `cityLandingJsonLd` |
| `core/web/src/components/StartSeite.astro` | Shared page |
| `core/web/src/pages/index.astro` | `/` |
| `core/web/src/pages/de/index.astro` | `/de/` |
| `core/web/src/pages/diagnostics/index.astro` | Moved Diagnose page |
| `core/web/src/components/StartHighlight.astro` | Empty slot, no props |
| `core/web/src/scripts/start-kreis.ts` | `change` → `data-href` |

`pages/de/kreis/[knr].astro` is not edited. `selectKreisActivities` and `selectKreisPlaces` keep their names and results. The shared `kreis: number | null` helpers live in `landing.ts`.

`StartHighlight` is the insertion point for the later highlight spec. This slice does not put a heading or a box in its place.

---

## 9. Copy

| Place | Text |
|---|---|
| `h1`, `<title>` | `Was läuft im` |
| Meta | `Aktivitäten und Treffpunkte.` |
| Placeholder option | `Kreis wählen` |
| Kreis option | `Kreis {n}` |
| Button accessible name | `Weiter` |
| Aktivitäten `h2` | `Das läuft heute` |
| Later-day `h3` | Agenda long date |
| Treffpunkte `h2` | `Warst du schon mal hier?` |
| Both links | `Alle anzeigen` |
| Empty section | `Keine Einträge.` |
| Stand | Existing `Stand: DD.MM.YYYY, HH:MM` |

---

## 10. Acceptance

Unit tests extend `core/web/test/kreis-landing.test.ts`. Freeze `now` and `buildInstant`. No site build.

- `startPath("/")` is `/de/`. `startPath("/app")` is `/app/de/`.
- `agendaFilterPath(cityActivityState(), "/")` is `/de/agenda/aktivitaet/`.
- `karteFilterPath(cityPlaceState(), "/")` is `/de/karte/treffpunkt/`.
- One Aktivität in Kreis 4 and one in Kreis 5 both appear in `selectCityActivities`, in Agenda order.
- `selectCityPlaces` includes a Treffpunkt from a second Kreis, returns at most six, and is stable for one `buildInstant`.
- `cityLandingJsonLd` uses `@id` `https://example.test/de/` and `name` `Was läuft im` when a card is shown, and is `null` when none are.

Render test (existing SSR harness, one fixture build):

- `GET /` and `GET /de/` are 200, `Cache-Control: private, no-store`, and both contain `h1` `Was läuft im`.
- The select lists every Kreis in the fixture, including one with no entries.
- The button’s accessible name is `Weiter`, and it contains the header arrow.
- The two `h2` texts are `Das läuft heute` and `Warst du schon mal hier?`.
- **Alle anzeigen** points at `/de/agenda/aktivitaet/` and `/de/karte/treffpunkt/`, not at a `/kreis/` path.
- The highlight slot adds no heading.
- `GET /?kreis={n}` and `GET /de/?kreis={n}` for a known `n` are 302 to `/de/kreis/{n}/`.
- `GET /?kreis=04` and `GET /?kreis=99` are 200 and render the start page.
- The redirect script is an external same-origin module, not an inline script.
- Canonical on both URLs is `/de/`.
- `GET /diagnostics/` is 200 and contains `h1` `Diagnose` and `Einträge je Entität`.
- The static build does not emit `de/index.html`. Diagnose HTML assertions that used to read `de/index.html` read `diagnostics/index.html`.

Existing Kreis landing tests stay green. `selectKreisActivities` and `selectKreisPlaces` keep their current results.

---

## 11. Out of scope reminders

Do not design the highlight. Do not add a public link to Diagnose. Do not remove `/de/` from Liste, Karte, Agenda, or detail URLs. Do not change the Kreis page’s markup. Do not match stored `entity.kreis`. Do not import `instance-zuerich` from `core/web` or `core/src/chreisplus`.

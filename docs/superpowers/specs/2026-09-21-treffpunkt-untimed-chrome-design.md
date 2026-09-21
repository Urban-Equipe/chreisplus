# chreisplus — Treffpunkte: no Agenda, dormant Zeit

Date: 2026-09-21  
Status: draft for review  
Depends on: Block 2.5 Filter, Block 2.6 Karte, Block 2.7 Agenda, [Browse filter chrome](2026-09-10-browse-filter-chrome-design.md), [Header default views](2026-09-10-header-default-views-design.md).

Treffpunkte are places. They have no occurrence dates. The browse toolbar currently still offers **Agenda** and **Heute / Dieses Wochenende / Diese Woche**, which empty the set (`applyFilter` drops Treffpunkte when a calendar window is active).

This spec amends browse-filter-chrome §4.3 / §5.3 (time chips on every type) and header-default-views §3 (Ansicht still offers Agenda after landing on Treffpunkte). Path grammar, Header type-switch (`kept.zeit`), and 2.7 rules for mixed type / Ressourcen / Agenda mount stay.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains **`core/beispiel-stadt`**. Browse stays usable **without JavaScript**.

---

## 1. Goal

On typed Treffpunkte Liste and Karte (`state.typ === "treffpunkt"`):

1. Do not show Agenda in **Ansicht**.
2. Do not show time chips.
3. If `zeit` is already in the URL (visitor came from Aktivitäten), keep it so Header links back to Aktivitäten restore the facet.
4. Do not apply that `zeit` to Treffpunkte hits. Places still list/map.
5. Title, hidden `h1`, and meta omit the time label.

Success is the acceptance tests in §6, run offline in CI against `core/beispiel-stadt`.

## 2. Non-goals

- Ressourcen (also untimed; out of scope)
- Mixed-type pages (`typ === null`)
- Changing Agenda mount behaviour (still time-filters; Treffpunkte still drop)
- Treffpunkt detail mini-agenda of related Aktivitäten
- Redirects or 404s for `/de/agenda/treffpunkt/…` or `…/treffpunkt/zeit/…`
- New path grammar, query params, cookies, or `sessionStorage`
- Sitemap / prerender enumeration of Treffpunkte+`zeit` (already omitted)
- Redesigning chips, quartier, cards, or header flyouts

## 3. Decisions

| Topic | Choice |
|---|---|
| Scope | Typed Treffpunkte only (`state.typ === "treffpunkt"`) |
| Persistence | `zeit` stays in `FilterState` / URL; no extra store |
| Hits | Skip calendar window on Liste and Karte when typ is Treffpunkte |
| Chrome | Hide Agenda (Ansicht) and `.filter-bar__zeit` |
| Copy | Headings/meta omit zeit suffix for Treffpunkte |
| Deep Agenda URL | Still parses; stays empty; nothing new links there |
| Ressourcen / mixed | Unchanged |

## 4. Behaviour

### 4.1 Ansicht

`AnsichtNav` omits the Agenda item when `state.typ === "treffpunkt"`, except when `current === "agenda"` (typed URL on Agenda: show Agenda as the current page so the toggle matches the URL). Liste and Karte hrefs use the raw `FilterState`, including dormant `zeit`.

### 4.2 Time chips

`FilterBar` does not render `.filter-bar__zeit` when `state.typ === "treffpunkt"`. Category icons and quartier stay. The visitor cannot change or clear `zeit` while on Treffpunkte.

### 4.3 Hits

In `applyFilter`, when `state.typ === "treffpunkt"` and the mount is `liste` or `karte` (or mount is omitted, which is Liste behaviour today): do not apply a calendar window. Category and quartier still apply.

When the mount is `agenda`, keep today’s window (Treffpunkte drop). Mixed + `zeit` and Ressourcen + `zeit` still drop untimed types.

### 4.4 Headings

`filterHeading` and `filterMetaDescription` skip the zeit suffix when `state.typ === "treffpunkt"`, even if `state.zeit !== null`. JSON-LD and `<title>` follow that heading. `/de/karte/treffpunkt/zeit/woche/` reads as Treffpunkte (plus any category/quartier), not «Treffpunkte – Diese Woche».

### 4.5 Round-trip

Header already keeps `zeit` when switching type. Sequence:

1. Aktivitäten with `zeit/woche` → Header Treffpunkte → `/de/karte/treffpunkt/zeit/woche/` (or with categories). Places visible. No time chips. No Agenda Ansicht.
2. Header Alle Aktivitäten → `/de/agenda/aktivitaet/zeit/woche/`. Facet restored.

### 4.6 Cache

Typed Treffpunkte Liste/Karte do not send `Cache-Control: private, no-store` solely because `zeit` is in the URL. Hits do not depend on the request clock. Header hrefs still contain `zeit`.

## 5. Files

| File | Change |
|---|---|
| `AnsichtNav.astro` | Gate Agenda on typ / current |
| `FilterBar.astro` | Gate `.filter-bar__zeit` |
| `lib/filter/apply.ts` | Skip calendar window for typed Treffpunkte on Liste/Karte |
| `lib/filter/heading.ts` | Omit zeit suffix for Treffpunkte |
| `ListeSeite.astro` / `KarteSeite.astro` | No-store not driven by dormant zeit on Treffpunkte |

Parse, serialize, Header, sitemaps, Abo: no change.

## 6. Acceptance

Run offline in CI against `core/beispiel-stadt`. Do not commit generated JSON.

- `applyFilter`: `{ typ: "treffpunkt", zeit: "heute" }` on Liste/Karte keeps the Treffpunkt; mixed `{ typ: null, zeit: "heute" }` still drops it. Agenda mount still drops Treffpunkte.
- `filterHeading({ typ: "treffpunkt", zeit: "woche", … })` has no «Diese Woche». The same state with `typ: "aktivitaet"` still has the suffix.
- Treffpunkte list/map HTML: filter bar has no «Heute» / «Dieses Wochenende» / «Diese Woche»; Ansicht has Liste and Karte, no Agenda link. Aktivitäten pages still have time chips and Agenda.
- Deep `/de/agenda/treffpunkt/` (if fetched) still renders; Ansicht may show Agenda as current.
- Portal nav still carries `zeit` from a Treffpunkte+`zeit` page onto Aktivitäten Agenda URLs.
- Existing parse/serialize, sitemap exclusion of `/de/liste/treffpunkt/zeit/heute/`, and Header default mounts stay.

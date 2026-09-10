# chreisplus — Header default views

Date: 2026-09-10  
Status: approved  
Depends on: Block 2.4 Liste, Block 2.6 Karte, Block 2.7 Agenda.

This spec is the implementation contract for portal-nav default mounts. Visual chrome of the header does not change.

Hard rules unchanged: `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`. Proof instance for CI remains `core/beispiel-stadt`.

---

## 1. Goal

Opening any link in the **Aktivitäten** header menu lands on **Agenda**. Opening any link in the **Treffpunkte** header menu lands on **Karte**. **Ressourcen** stays on **Liste**.

Success is the acceptance tests in §5, run offline in CI against `core/beispiel-stadt`.

## 2. Non-goals

- Remembering the last Ansicht across visits
- Changing in-page **Ansicht** toggles (Liste / Karte / Agenda)
- Changing cards, search, Abo, sitemaps, or other non-header entry points
- Changing Ressourcen menu behaviour
- Visual redesign of the header

## 3. Decisions

| Topic | Choice |
|---|---|
| Scope | `Header.astro` portal nav only |
| Aktivitäten | All items (Alle + categories) use `agendaFilterPath` |
| Treffpunkte | All items (Alle + categories) use `karteFilterPath` |
| Ressourcen | Unchanged: `filterPagePath` (Liste) |
| After landing | Visitors can still switch Ansicht with the existing toggle |

## 4. Behaviour

`typeHref` / `categoryHref` in `core/web/src/components/Header.astro` pick the mount from the menu’s entity type:

- `aktivitaet` → `/de/agenda/aktivitaet/` and `/de/agenda/aktivitaet/kategorie/{key}/`
- `treffpunkt` → `/de/karte/treffpunkt/` and `/de/karte/treffpunkt/kategorie/{key}/`
- `ressource` → `/de/liste/ressource/`

Filter state (typ, categories) is unchanged; only the path prefix (mount) changes.

## 5. Acceptance

- Header source / rendered portal nav: Aktivitäten links are agenda URLs; Treffpunkte links are karte URLs; Ressourcen remain liste.
- `expectSiteKopf` (or equivalent) asserts those hrefs inside portal nav, not merely anywhere on the page (Ansicht still links to Liste).
- Existing Ansicht, list, map, and agenda behaviour stays the same outside the header.

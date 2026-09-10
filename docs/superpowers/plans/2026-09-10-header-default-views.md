# Header Default Views Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aktivitäten header links open Agenda; Treffpunkte header links open Karte; Ressourcen stay on Liste.

**Architecture:** Keep path helpers as they are. In `Header.astro`, route Aktivitäten through `agendaFilterPath` and Treffpunkte through `karteFilterPath`. Do not change `AnsichtNav` or other callers of `filterPagePath`.

**Tech Stack:** Astro header, existing filter path helpers, Vitest source and HTML assertions.

## Global Constraints

- Proof instance: `core/beispiel-stadt`
- No `instance-zuerich/` imports in `core/web/`
- Do not change Ansicht toggle behaviour
- Do not persist last view

---

### Task 1: Header mount defaults

**Files:**
- Modify: `core/web/src/components/Header.astro`
- Modify: `core/web/test/header-ressourcen.test.ts` (or add `core/web/test/header-nav-defaults.test.ts`)
- Modify: `core/web/test/build-diagnosis.test.ts` (`expectSiteKopf`)

**Interfaces:**
- Consumes: `agendaFilterPath(state, base)`, `karteFilterPath(state, base)`, `filterPagePath(state, base)`
- Produces: portal-nav hrefs as in the spec §4

- [ ] **Step 1: Write the failing tests**

Assert Header source uses agenda for Aktivitäten and karte for Treffpunkte. In `expectSiteKopf`, slice portal nav and expect `/de/agenda/aktivitaet/` and `/de/karte/treffpunkt/` (plus category `meet` variants); Ressourcen stays `/de/liste/ressource/`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- test/header-ressourcen.test.ts` from `core/web` (or the new nav-defaults file).

Expected: FAIL because Header still calls `filterPagePath` for all types.

- [ ] **Step 3: Minimal Header change**

Import `agendaFilterPath` and `karteFilterPath`. Map `aktivitaet` → agenda, `treffpunkt` → karte, else liste. Use that helper from `typeHref` and `categoryHref`.

- [ ] **Step 4: Run tests to verify they pass**

Run the header unit tests, then any `expectSiteKopf` tests that do not require a full rebuild if fixtures already exist; otherwise run the diagnosis suite as the project usually does.

- [ ] **Step 5: Commit**

Skip unless the user asks. User rule: do not commit unless requested.

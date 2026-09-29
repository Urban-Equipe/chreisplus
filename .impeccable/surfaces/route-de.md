---
version: 1
slug: "route-de"
primary_target: "route:/de"
related_targets: ["route:/diagnostics"]
---

# Startseite

Mode: Operate. Audience: residents and visitors opening a city instance. Job: choose a Kreis, or scan what is on in the whole city right now. Action: open a Kreis landing, an activity, a Treffpunkt, or the full Agenda and Karte.

Content, in order: highlight, hero, Demnächst, Treffpunkte in der Stadt. Activities and Treffpunkte use the Kreis-landing rules across every Quartier. No filter bar, Ansicht switch, week rail, or Abo panel. Usable without JavaScript. `core/` stays city-agnostic.

## Direction contract

THESIS: The highlight leads. Under it, the unfinished sentence “Was läuft im” and a choice of every Kreis. It refuses a filter dashboard.

OWN-WORLD: Ink on paper, Roboto Black and Regular, square 2.75rem controls, type colour only on listing cards. Kreis choice is a native select with a bare ink chevron and a NavArrow submit button (accessible name Weiter).

STORY: The visitor completes “Was läuft im” by opening a Kreis, or stays for today’s city-wide activities and a publish-stable Treffpunkt sample.

FIRST VIEWPORT: the highlight leads, on purpose. Under it, sentence-case h1 “Was läuft im”, the visible hint “Die Wahl öffnet den Kreis.”, a native select whose options name the Quartiere, and a NavArrow submit button (accessible name Weiter) pointing across, not down. Choosing a Kreis opens that page. Then “Demnächst”, then “Treffpunkte in der Stadt”.

FORM: Specified composition inherited from the Kreis landing. Concept seed skipped: the brief named the sections and the incumbent world.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

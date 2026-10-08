---
version: 1
slug: "route-de"
primary_target: "route:/de"
related_targets: ["route:/diagnostics"]
---

# Startseite

Mode: Operate. Audience: residents and visitors opening a city instance. Job: choose a Kreis, or scan what is on in the whole city right now. Action: open a Kreis landing, an activity, a Treffpunkt, or the full Agenda and Karte.

Content, in order: hero, highlight, Demnächst, map. The hero holds the instance title and subtitle when `start.yml` supplies them, then “Was läuft im” and the Kreis select. Circles in the season’s three type colours sit beside that stack and stay whole while they drift. A static basemap of the area sits behind those circles and vignettes into the paper: the whole city here, that Kreis on a Kreis page. It is an instance image, not a live map, and it has no pan or controls. Activities and Treffpunkte use the Kreis-landing rules across every Quartier. No filter bar, Ansicht switch, week rail, or Abo panel. Usable without JavaScript. `core/` stays city-agnostic; a city name in the title lives in the instance.

## Direction contract

THESIS: The hero leads. Title, subtitle, then “Was läuft im” and a choice of every Kreis. The highlight follows. It refuses a filter dashboard.

OWN-WORLD: Ink on paper, Roboto Black and Regular, square 2.75rem controls, type colour only on listing cards. Kreis choice is a native select with a bare ink chevron and a NavArrow submit button (accessible name Weiter). That submit is the primary action: ink fill, paper icon; hover swaps to paper fill, ink icon, ink border, 180ms. Highlight step, play, and “Mehr anzeigen” are the secondary face and swap the other way.

STORY: The visitor completes “Was läuft im” by opening a Kreis, or stays for today’s city-wide activities and a publish-stable Treffpunkt sample.

FIRST VIEWPORT: the hero. When the instance has `start.yml`, that title is the h1 and “Was läuft im” names the select. Otherwise the sentence stays the h1. Native select, NavArrow submit (accessible name Weiter) pointing across. Choosing a Kreis opens that page. Then the highlight, “Demnächst”, then the map.

FORM: Specified composition inherited from the Kreis landing. Concept seed skipped: the brief named the sections and the incumbent world.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

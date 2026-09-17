# Agenda Card Layout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render Agenda occurrences (and Treffpunkt related Aktivitäten) as list photo-cards in the existing 3/2/1 grid, grouped by date, with a type-coloured start–end time box on the photo top-right.

**Architecture:** Keep 2.7 occurrence expansion, windows, and past partition. Add an optional `timeOverlay` on `EntryCard` (Liste/Karte omit it). Share day-group markup via `AgendaDayGroups.astro`. Treffpunkt detail stays static and uses a 28-day window from `resolveBuildInstant()`.

**Tech Stack:** Astro 7, TypeScript, Vitest, existing `cardModel` / `agendaRows` / `partitionAgendaRows`, self-hosted theme tokens (`--marker-bg` / `--marker-text`).

**Spec:** `docs/superpowers/specs/2026-09-17-agenda-card-layout-design.md`

## Global Constraints

- `core/` must not import or hardcode `instance-zuerich/`. Proof instance for CI is `core/beispiel-stadt`.
- Usable without JavaScript. No foreign hosts (fonts, scripts, tiles, cookies).
- WCAG 2.2 AA + APCA per season; overlay uses the existing marker pair, not a new colour.
- Do not change filter dialect, `windowFor` agenda/list/map facets, RRULE rules, or past partition.
- Do not add overlay to Liste, Karte, Ressourcen cards, or Treffpunkt cards.
- Do not convert Treffpunkt detail to SSR. Do not add `Vergangene anzeigen` on detail.
- Times stay off the card **body**; overlay is photo-only. No drop shadows, no second card family.
- Do not edit `core/src/chreisplus/`.

---

## File map

| File | Responsibility |
|------|----------------|
| `core/web/src/lib/zeit/windows.ts` | Add `relatedAktivitaetenWindow(now)` — 28 Zürich days, exclusive end |
| `core/web/src/lib/liste/time-overlay.ts` | `CardTimeOverlay` + `timeOverlayForOccurrence` |
| `core/web/src/lib/detail/related-agenda.ts` | Remaining related-Aktivität rows for a Treffpunkt |
| `core/web/src/components/EntryCard.astro` | Optional overlay on media |
| `core/web/src/components/AgendaDayGroups.astro` | Day `h2` + `ul.eintrags-liste` + `EntryCard` |
| `core/web/src/components/AgendaSeite.astro` | Use day groups + cards; load theme for `cardModel` |
| `core/web/src/pages/de/treffpunkt/[slug].astro` | Mini-agenda related Aktivitäten |
| `core/web/src/styles/liste.css` | `.entry-card__time`; drop compact row article rules |
| `DESIGN.md` | Cards: overlay, not compact agenda rows |
| Tests listed in each task | |

---

### Task 1: Window and overlay helpers

**Files:**
- Modify: `core/web/src/lib/zeit/windows.ts`
- Create: `core/web/src/lib/liste/time-overlay.ts`
- Modify: `core/web/test/zeit.test.ts`
- Create: `core/web/test/time-overlay.test.ts`

**Interfaces:**
- Consumes: existing `TimeWindow`, `windowFromMidnights` / `addDaysYmd` (private in `windows.ts`), `Occurrence` from `core/web/src/lib/zeit/occurrences.ts` (`{ start: Date; ende: Date | null }`)
- Produces:

```ts
export function relatedAktivitaetenWindow(now: Date): TimeWindow;

export type CardTimeOverlay = {
  startIso: string;
  startVisible: string;
  endeIso: string | null;
  endeVisible: string | null;
};

export function timeOverlayForOccurrence(occurrence: {
  start: Date;
  ende: Date | null;
}): CardTimeOverlay;
```

`timeOverlayForOccurrence` owns a module-level `Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit", hour12: false })`. Visible strings are that formatter’s output. ISO fields are `date.toISOString()`. When `ende` is `null`, `endeIso` and `endeVisible` are `null`.

- [ ] **Step 1: Write the failing window tests**

In `core/web/test/zeit.test.ts`, next to the existing `windowFor` describe (the `tue` instant `2026-09-01T10:30:00+02:00` is already there), add:

```ts
import { relatedAktivitaetenWindow } from "../src/lib/zeit/windows";

describe("relatedAktivitaetenWindow", () => {
  const tue = new Date("2026-09-01T10:30:00+02:00");

  it("is 28 Zürich days from that calendar day’s midnight", () => {
    const w = relatedAktivitaetenWindow(tue);
    expect(iso(w.start)).toBe(
      new Date("2026-09-01T00:00:00+02:00").toISOString(),
    );
    expect(iso(w.end)).toBe(
      new Date("2026-09-29T00:00:00+02:00").toISOString(),
    );
  });

  it("starts at midnight even when now is after noon", () => {
    const late = new Date("2026-09-01T22:15:00+02:00");
    const w = relatedAktivitaetenWindow(late);
    expect(iso(w.start)).toBe(
      new Date("2026-09-01T00:00:00+02:00").toISOString(),
    );
  });
});
```

- [ ] **Step 2: Run the window tests to verify they fail**

Run: `cd core/web && npm test -- test/zeit.test.ts -t "relatedAktivitaetenWindow"`

Expected: FAIL — `relatedAktivitaetenWindow` is not exported.

- [ ] **Step 3: Implement `relatedAktivitaetenWindow`**

In `core/web/src/lib/zeit/windows.ts`, export:

```ts
export function relatedAktivitaetenWindow(now: Date): TimeWindow {
  const today = getZurichParts(now);
  return windowFromMidnights(
    today,
    addDaysYmd(today.year, today.month, today.day, 28),
  );
}
```

Do not add a `BrowseMount`. Do not change `windowFor`.

- [ ] **Step 4: Re-run window tests**

Run: `cd core/web && npm test -- test/zeit.test.ts -t "relatedAktivitaetenWindow"`

Expected: PASS.

- [ ] **Step 5: Write failing overlay tests**

Create `core/web/test/time-overlay.test.ts`:

```ts
import { describe, expect, it } from "vitest";

import { timeOverlayForOccurrence } from "../src/lib/liste/time-overlay";

const clock = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

describe("timeOverlayForOccurrence", () => {
  it("formats start and end as Zurich HH:MM with ISO datetime", () => {
    const start = new Date("2026-09-01T08:30:00.000Z");
    const ende = new Date("2026-09-01T10:00:00.000Z");
    const overlay = timeOverlayForOccurrence({ start, ende });
    expect(overlay.startIso).toBe("2026-09-01T08:30:00.000Z");
    expect(overlay.endeIso).toBe("2026-09-01T10:00:00.000Z");
    expect(overlay.startVisible).toBe(clock.format(start));
    expect(overlay.endeVisible).toBe(clock.format(ende));
    expect(overlay.startVisible).toMatch(/^\d{2}:\d{2}$/);
    expect(overlay.startVisible).not.toMatch(/\d{2}\.\d{2}\.\d{4}/);
  });

  it("omits end when ende is null", () => {
    const start = new Date("2026-09-01T08:30:00.000Z");
    const overlay = timeOverlayForOccurrence({ start, ende: null });
    expect(overlay.endeIso).toBeNull();
    expect(overlay.endeVisible).toBeNull();
    expect(overlay.startIso).toBe("2026-09-01T08:30:00.000Z");
  });
});
```

- [ ] **Step 6: Run overlay tests to verify they fail**

Run: `cd core/web && npm test -- test/time-overlay.test.ts`

Expected: FAIL — module not found.

- [ ] **Step 7: Implement `time-overlay.ts`**

Create `core/web/src/lib/liste/time-overlay.ts` with the type, the module-level formatter, and `timeOverlayForOccurrence` as specified in Interfaces.

- [ ] **Step 8: Re-run overlay tests**

Run: `cd core/web && npm test -- test/time-overlay.test.ts test/zeit.test.ts -t "relatedAktivitaetenWindow"`

Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add core/web/src/lib/zeit/windows.ts core/web/src/lib/liste/time-overlay.ts core/web/test/zeit.test.ts core/web/test/time-overlay.test.ts
git commit -m "$(cat <<'EOF'
feat(web): add 4-week related window and occurrence time overlay helper

Agenda cards and Treffpunkt mini-agenda need a shared HH:MM overlay DTO and a 28-day Zürich window that is not a browse mount.
EOF
)"
```

---

### Task 2: EntryCard overlay and CSS

**Files:**
- Modify: `core/web/src/components/EntryCard.astro`
- Modify: `core/web/src/styles/liste.css`
- Modify: `core/web/test/eintrags-karte.test.ts`
- Modify: `DESIGN.md` (Cards / Containers)

**Interfaces:**
- Consumes: `CardTimeOverlay` from `../lib/liste/time-overlay`
- Produces: `EntryCard` props `{ model: CardModel; heading: "h2" | "h3"; timeOverlay?: CardTimeOverlay | null }`. When `timeOverlay` is missing or null, markup matches today.

- [ ] **Step 1: Write failing source-contract tests**

In `core/web/test/eintrags-karte.test.ts`, extend the existing `"renders media, category icon chips, and marker source link"` test (keep `not.toContain("model.times")` — body must still not read `model.times`):

```ts
expect(component).toContain("timeOverlay");
expect(component).toContain('class="entry-card__time"');
expect(component).toContain("timeOverlay.startIso");
expect(component).toContain("timeOverlay.endeIso");
```

Add a new test in the same file:

```ts
it("does not require timeOverlay on list cards", () => {
  const liste = readFileSync(
    join(webRoot, "src/components/ListeSeite.astro"),
    "utf8",
  );
  const karte = readFileSync(
    join(webRoot, "src/components/KarteSeite.astro"),
    "utf8",
  );
  expect(liste).not.toContain("timeOverlay");
  expect(karte).not.toContain("timeOverlay");
});

it("places the time overlay top-right on media with marker colours", () => {
  const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
  const rule = /\.entry-card__time\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
  expect(rule).toContain("position: absolute;");
  expect(rule).toContain("top: 0.75rem;");
  expect(rule).toContain("right: 0.75rem;");
  expect(rule).toContain("pointer-events: none;");
  expect(rule).toContain("background: var(--marker-bg");
  expect(rule).toContain("color: var(--marker-text");
  expect(rule).toContain("border-radius: 0 0.75rem 0.75rem 0.75rem;");
  expect(rule).toContain("font-weight: 900");
  expect(rule).toContain("font-variant-numeric: tabular-nums");
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd core/web && npm test -- test/eintrags-karte.test.ts`

Expected: FAIL — `timeOverlay` / `.entry-card__time` absent.

- [ ] **Step 3: Implement EntryCard overlay**

Update `core/web/src/components/EntryCard.astro`:

```astro
---
import type { CardModel } from "../lib/liste/card";
import type { CardTimeOverlay } from "../lib/liste/time-overlay";
import CategoryIconChip from "./CategoryIconChip.astro";

interface Props {
  model: CardModel;
  heading: "h2" | "h3";
  timeOverlay?: CardTimeOverlay | null;
}

const { model, heading: Heading, timeOverlay = null } = Astro.props;
const typeStyles = [
  `--card-type: var(--color-type-${model.typeKey})`,
  `--marker-bg: var(--color-type-${model.typeKey}-marker)`,
  `--marker-text: var(--color-type-${model.typeKey}-marker-text)`,
].join(";");
---

<li>
  <article class="entry-card" style={typeStyles}>
    <div class="entry-card__media">
      {model.image.kind === "url" && (
        <img
          src={model.image.src}
          alt={model.image.alt}
          loading="lazy"
          width="600"
          height="400"
        />
      )}
      {model.image.kind === "tint" && (
        <div class="entry-card__tint" aria-hidden="true"></div>
      )}
      {model.categoryIcons.length > 0 && (
        <ul class="entry-card__chips" aria-label="Kategorien">
          {model.categoryIcons.map((icon) => (
            <li><CategoryIconChip icon={icon} /></li>
          ))}
        </ul>
      )}
      {timeOverlay !== null && (
        <p class="entry-card__time">
          <time datetime={timeOverlay.startIso}>{timeOverlay.startVisible}</time>
          {timeOverlay.endeIso !== null && timeOverlay.endeVisible !== null && (
            <>
              {"–"}
              <time datetime={timeOverlay.endeIso}>{timeOverlay.endeVisible}</time>
            </>
          )}
        </p>
      )}
    </div>
    <div class="entry-card__body">
      <Heading>
        <a href={model.href}>{model.title}</a>
      </Heading>
      {model.beschreibung !== null && <p>{model.beschreibung}</p>}
      {model.quelleHref !== null && model.quelleText !== null && (
        <p>
          <a class="marker-link" href={model.quelleHref}>{model.quelleText}</a>
        </p>
      )}
    </div>
  </article>
</li>
```

Keep body free of `model.times`.

- [ ] **Step 4: Add `.entry-card__time` CSS**

In `core/web/src/styles/liste.css`, after `.entry-card__chips` (chips stay `inset: 0.75rem auto auto 0.75rem`), add:

```css
.entry-card__time {
  background: var(--marker-bg, var(--color-type-aktivitaet-marker));
  border-radius: 0 0.75rem 0.75rem 0.75rem;
  color: var(--marker-text, var(--color-type-aktivitaet-marker-text));
  font-family: var(--font-sans, "Roboto", system-ui, sans-serif);
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
  font-weight: 900;
  line-height: 1.2;
  margin: 0;
  padding: 0.28rem 0.45rem;
  pointer-events: none;
  position: absolute;
  right: 0.75rem;
  top: 0.75rem;
  z-index: 1;
  white-space: nowrap;
}
```

`z-index: 1` matches chips and the stretched title `::after`, so the overlay does not steal clicks (`pointer-events: none`).

- [ ] **Step 5: Update DESIGN.md Cards / Containers**

Replace the Border and Body bullets in `DESIGN.md` under Cards / Containers with:

- **Border:** none on the card; map uses a mixed ink hairline.
- **Internal Padding:** 0.75rem gap between media and body; body stack gap 0.25rem; chips inset 0.75rem from the media top-left; agenda/detail occurrence time box inset 0.75rem from the media top-right.
- **Body:** Black uppercase title (detail link), optional Regular description, hostname marker-link with no “Quelle:” prefix. Place, category text, and times are not in the body. Category icon chips stay on the media. On Agenda and on Treffpunkt related Aktivitäten, occurrence start/end clock times sit in a small cut-corner box on the photo (top-right) using `--marker-bg` / `--marker-text`. Liste, Karte, Ressourcen, and Treffpunkt cards have no time box.

Remove the phrase that agenda rows use a hairline.

- [ ] **Step 6: Re-run EintragsKarte tests**

Run: `cd core/web && npm test -- test/eintrags-karte.test.ts`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add core/web/src/components/EntryCard.astro core/web/src/styles/liste.css core/web/test/eintrags-karte.test.ts DESIGN.md
git commit -m "$(cat <<'EOF'
feat(web): add optional occurrence time overlay on EntryCard

Agenda and Treffpunkt related Aktivität cards can show HH:MM–HH:MM on the photo; list and map cards omit the prop.
EOF
)"
```

---

### Task 3: Agenda day groups as cards

**Files:**
- Create: `core/web/src/components/AgendaDayGroups.astro`
- Modify: `core/web/src/components/AgendaSeite.astro`
- Modify: `core/web/src/styles/liste.css` (drop compact `.agenda-day ul` / `.agenda-day article` row rules; keep `.agenda-day` type-colour day rule, `.agenda-stand`, `.agenda-past`)
- Modify: `core/web/test/agenda-ssr.test.ts`
- Modify: `core/web/test/build-diagnosis.test.ts` (agenda assertions around the `Wöchentlich` / ISO `<time>` checks)

**Interfaces:**
- Consumes: `AgendaRow[]` groups from `agendaDayGroups`; `cardModel(entity, entities, labelByKey, base, state, themeAssets)`; `timeOverlayForOccurrence(occurrence)`
- Produces: `AgendaDayGroups` props:

```ts
interface Props {
  groups: [string, AgendaRow[]][];
  entities: JoinedEntity[];
  labelByKey: Map<string, string>;
  base: string;
  themeAssets: CardThemeAssets;
  filter: FilterState | null;
  dayFormatter: Intl.DateTimeFormat;
}
```

Each item is `<EntryCard heading="h3" timeOverlay={...} />` inside `<ul class="eintrags-liste">`. Day heading stays `h2` + `<time datetime={dayKey}>`.

- [ ] **Step 1: Write failing SSR assertions**

In `core/web/test/agenda-ssr.test.ts`, in `"serves agenda HTML from Node with past details at 15:00"`, after the existing ISO `<time datetime="2026-09-01T08:30:00.000Z"` assertion, add:

```ts
expect(html).toContain('class="entry-card"');
expect(html).toContain('class="entry-card__time"');
expect(html).toContain('class="eintrags-liste"');
expect(html).toContain('class="agenda-day"');
```

In `"shows past details and empty remaining on heute"`, keep `details.agenda-past`, `Vergangene anzeigen (1)`, `Keine Einträge.`, and the ISO time; add:

```ts
expect(html).toContain('class="entry-card__time"');
```

In `core/web/test/build-diagnosis.test.ts`, where agenda HTML is fetched and currently expects `>Wöchentlich</a>` and the ISO time, also expect `class="entry-card"` and `class="eintrags-liste"` on that HTML (do not remove the ISO time or title link assertions).

- [ ] **Step 2: Run SSR/diagnosis tests to verify they fail**

Run: `cd core/web && npm test -- test/agenda-ssr.test.ts`

Expected: FAIL — agenda HTML has no `entry-card`.

(Skip `build-diagnosis.test.ts` until Step 5 if the file’s other tests make the run too long; it must pass before the commit.)

- [ ] **Step 3: Create `AgendaDayGroups.astro`**

```astro
---
import type { FilterState } from "../lib/filter/state";
import { cardModel, type CardThemeAssets } from "../lib/liste/card";
import { timeOverlayForOccurrence } from "../lib/liste/time-overlay";
import type { JoinedEntity } from "../lib/types";
import {
  type AgendaRow,
  dayHeadingInstant,
} from "../lib/zeit/rows";
import EntryCard from "./EntryCard.astro";

interface Props {
  groups: [string, AgendaRow[]][];
  entities: JoinedEntity[];
  labelByKey: Map<string, string>;
  base: string;
  themeAssets: CardThemeAssets;
  filter: FilterState | null;
  dayFormatter: Intl.DateTimeFormat;
}

const {
  groups,
  entities,
  labelByKey,
  base,
  themeAssets,
  filter,
  dayFormatter,
} = Astro.props;
---

{groups.map(([dayKey, dayRows]) => (
  <section class="agenda-day">
    <h2>
      <time datetime={dayKey}>{dayFormatter.format(dayHeadingInstant(dayKey))}</time>
    </h2>
    <ul class="eintrags-liste">
      {dayRows.map(({ entity, occurrence }) => (
        <EntryCard
          model={cardModel(
            entity,
            entities,
            labelByKey,
            base,
            filter,
            themeAssets,
          )}
          heading="h3"
          timeOverlay={timeOverlayForOccurrence(occurrence)}
        />
      ))}
    </ul>
  </section>
))}
```

- [ ] **Step 4: Switch `AgendaSeite.astro` to cards**

- Import `loadTheme`, `cardModel` is used inside `AgendaDayGroups` so AgendaSeite only needs `loadTheme` + `AgendaDayGroups`.
- `const themeAssets = loadTheme(instanceDir).assets;`
- Keep `dayFormatter`. **Delete** `timeFormatter` (overlay helper owns the clock).
- Replace both inner day-group loops (past + remaining) with:

```astro
<AgendaDayGroups
  groups={pastDayGroups}
  entities={entities}
  labelByKey={labelByKey}
  base={base}
  themeAssets={themeAssets}
  filter={state}
  dayFormatter={dayFormatter}
/>
```

and the same for `dayGroups` in the remaining branch.

- Keep FilterBar, Stand, empty `Keine Einträge.`, AboPanel, past `<details class="agenda-past">` wrapper, `Cache-Control`, JSON-LD `uniqueEntities`.
- Do not wrap the remaining empty state in `AgendaDayGroups`.

- [ ] **Step 5: Drop compact row CSS**

In `core/web/src/styles/liste.css`, **delete** `.agenda-day ul`, `.agenda-day article`, `.agenda-day article h3, .agenda-day article p`, and `.agenda-day article p` tabular-nums rules. Keep:

```css
.agenda-day {
  border-block-start: 2px solid var(--color-type-aktivitaet, #ffd84d);
  margin-top: 2rem;
  padding-block-start: 0.5rem;
}

.agenda-day h2 {
  margin-block: 0 0.75rem;
}
```

Day lists now use `.eintrags-liste` (already 3/2/1). Overlay tabular-nums live on `.entry-card__time`.

- [ ] **Step 6: Run agenda tests**

Run: `cd core/web && npm test -- test/agenda-ssr.test.ts test/abo-panel.test.ts test/eintrags-karte.test.ts test/build-diagnosis.test.ts`

Expected: PASS. `abo-panel.test.ts` still finds `class="agenda-day"` afterMarkers. Diagnosis still sees `>Wöchentlich</a>` and the ISO time (now inside the overlay).

If `reference-layout.test.ts` or `remaining-surfaces-css.test.ts` asserts removed compact selectors, update those assertions to `.eintrags-liste` / `.entry-card__time` instead of inventing new layout.

- [ ] **Step 7: Commit**

```bash
git add core/web/src/components/AgendaDayGroups.astro core/web/src/components/AgendaSeite.astro core/web/src/styles/liste.css core/web/test/agenda-ssr.test.ts core/web/test/build-diagnosis.test.ts
git commit -m "$(cat <<'EOF'
feat(web): render agenda occurrences as day-grouped list cards

Keep date groups and past disclosure; each occurrence is an EntryCard with a top-right time overlay in the list grid.
EOF
)"
```

---

### Task 4: Treffpunkt related mini-agenda

**Files:**
- Create: `core/web/src/lib/detail/related-agenda.ts`
- Create: `core/web/test/related-agenda.test.ts`
- Modify: `core/web/src/pages/de/treffpunkt/[slug].astro`
- Modify: `core/web/test/build-diagnosis.test.ts` (park Aktivitäten section)
- Modify: `core/web/test/detail.test.ts` only if a source/HTML assertion requires the empty copy

**Interfaces:**
- Consumes: `relatedAktivitaetenWindow`, `agendaRows`, `remainingWindow`, `partitionAgendaRows`, `agendaDayGroups`
- Produces:

```ts
export function relatedAktivitaetenRemaining(
  related: JoinedEntity[],
  now: Date,
): AgendaRow[];
```

Page logic:

1. `const related = relatedAktivitaeten(entity.id, entities)` (no `sortByTitelDe` on this list).
2. If `related.length === 0`, omit the Aktivitäten section (unchanged).
3. `const remaining = relatedAktivitaetenRemaining(related, resolveBuildInstant())`.
4. If `remaining.length === 0`: `<h2>Aktivitäten</h2>` plus `<p>Keine Termine in den nächsten 4 Wochen.</p>`.
5. Else: `<h2>Aktivitäten</h2>` plus `<AgendaDayGroups groups={agendaDayGroups(remaining)} ... filter={null} />` using the same `dayFormatter` as Agenda (`de-CH`, Zurich, weekday long + date).

Ressourcen section unchanged (`sortByTitelDe`, `EntryCard` without `timeOverlay`).

- [ ] **Step 1: Write failing remaining-row tests**

Create `core/web/test/related-agenda.test.ts`. Reuse the `ak()` helper pattern from `zeit.test.ts` (minimal `JoinedEntity` with `entitaet: "aktivitaet"`).

```ts
import { describe, expect, it } from "vitest";

import { relatedAktivitaetenRemaining } from "../src/lib/detail/related-agenda";
import type { JoinedEntity } from "../src/lib/types";

function ak(
  partial: Partial<JoinedEntity> & Pick<JoinedEntity, "id">,
): JoinedEntity {
  return {
    entitaet: "aktivitaet",
    external_id: partial.id,
    slug: "x",
    source: "t",
    titel: { de: "X" },
    last_seen: null,
    ...partial,
  } as JoinedEntity;
}

describe("relatedAktivitaetenRemaining", () => {
  const now = new Date("2026-09-01T10:30:00+02:00");

  it("keeps a one-off inside the next 28 days", () => {
    const rows = relatedAktivitaetenRemaining(
      [ak({ id: "ak_soon", slug: "soon", start: "2026-09-10T18:00:00+02:00" })],
      now,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].dayKey).toBe("2026-09-10");
  });

  it("drops a one-off that is already past", () => {
    const rows = relatedAktivitaetenRemaining(
      [ak({ id: "ak_old", slug: "old", start: "2026-08-20T18:00:00+02:00" })],
      now,
    );
    expect(rows).toHaveLength(0);
  });

  it("drops a one-off after the 28-day end", () => {
    const rows = relatedAktivitaetenRemaining(
      [ak({ id: "ak_far", slug: "far", start: "2026-10-05T18:00:00+02:00" })],
      now,
    );
    expect(rows).toHaveLength(0);
  });

  it("explodes a weekly series inside the window", () => {
    const rows = relatedAktivitaetenRemaining(
      [
        ak({
          id: "ak_w",
          slug: "w",
          start: "2026-09-02T18:00:00+02:00",
          wiederholung: "FREQ=WEEKLY;BYDAY=WE",
        }),
      ],
      now,
    );
    expect(rows.map((r) => r.dayKey)).toEqual([
      "2026-09-02",
      "2026-09-09",
      "2026-09-16",
      "2026-09-23",
    ]);
  });
});
```

- [ ] **Step 2: Run to verify fail**

Run: `cd core/web && npm test -- test/related-agenda.test.ts`

Expected: FAIL — module not found.

- [ ] **Step 3: Implement `related-agenda.ts`**

```ts
import type { JoinedEntity } from "../types";
import {
  agendaRows,
  partitionAgendaRows,
  type AgendaRow,
} from "../zeit/rows";
import { relatedAktivitaetenWindow, remainingWindow } from "../zeit/windows";

export function relatedAktivitaetenRemaining(
  related: JoinedEntity[],
  now: Date,
): AgendaRow[] {
  const cal = relatedAktivitaetenWindow(now);
  const remaining = remainingWindow(cal, now);
  return partitionAgendaRows(
    agendaRows(related, cal),
    remaining,
    now,
    cal,
  ).remaining;
}
```

- [ ] **Step 4: Re-run unit tests**

Run: `cd core/web && npm test -- test/related-agenda.test.ts`

Expected: PASS.

- [ ] **Step 5: Write failing page/build assertions**

In `core/web/test/build-diagnosis.test.ts`, after `expectEntryCardInSection(parkHtml, "Aktivitäten", { title: "Wöchentlich", href: "/de/aktivitaet/woche/", expectChipMask: true })`, add:

```ts
const aktivitaetenBlock = parkHtml.slice(
  parkHtml.indexOf("<h2>Aktivitäten</h2>"),
  parkHtml.indexOf("<h2>Ressourcen</h2>"),
);
expect(aktivitaetenBlock).toContain('class="agenda-day"');
expect(aktivitaetenBlock).toContain('class="entry-card__time"');
expect(
  (aktivitaetenBlock.match(/href="\/de\/aktivitaet\/woche\/"/g) ?? []).length,
).toBeGreaterThan(1);
expect(aktivitaetenBlock).toContain('<time datetime="2026-09-02T16:00:00.000Z"');
```

(`ak_woche` start is `2026-09-02T18:00:00+02:00` → `2026-09-02T16:00:00.000Z`. Mini build uses `CHREISPLUS_BUILD_TIME: 2026-09-01T10:30:00+02:00`.)

In `core/web/src/pages/de/treffpunkt/[slug].astro` **tests via source contract** — add to `core/web/test/detail.test.ts` (or a small new it in `build-diagnosis` if you prefer not to open detail.test):

```ts
it("treats related Aktivitäten as a remaining mini-agenda", () => {
  const src = readFileSync(
    join(webRoot, "src/pages/de/treffpunkt/[slug].astro"),
    "utf8",
  );
  expect(src).toContain("relatedAktivitaetenRemaining");
  expect(src).toContain("Keine Termine in den nächsten 4 Wochen.");
  expect(src).toContain("AgendaDayGroups");
  expect(src).not.toContain("sortByTitelDe(relatedAktivitaeten");
});
```

Import `readFileSync` / `webRoot` if that file does not already have them.

- [ ] **Step 6: Run those tests to verify they fail**

Run: `cd core/web && npm test -- test/detail.test.ts -t "mini-agenda" test/build-diagnosis.test.ts`

(Use the actual test name you chose.) Expected: FAIL — park HTML is still one title-sorted card, no `agenda-day`.

- [ ] **Step 7: Update `treffpunkt/[slug].astro`**

- Import `resolveBuildInstant` from `../../../lib/zeit/build-instant`.
- Import `relatedAktivitaetenRemaining` and `agendaDayGroups`.
- Import `AgendaDayGroups`.
- Keep `relatedAktivitaeten` / `relatedRessourcen`.
- Replace `const aktivitaeten = sortByTitelDe(relatedAktivitaeten(...))` with:

```ts
const relatedAk = relatedAktivitaeten(entity.id, entities);
const remainingAk = relatedAktivitaetenRemaining(
  relatedAk,
  resolveBuildInstant(),
);
const akDayGroups = agendaDayGroups(remainingAk);
const dayFormatter = new Intl.DateTimeFormat("de-CH", {
  timeZone: "Europe/Zurich",
  weekday: "long",
  day: "2-digit",
  month: "long",
  year: "numeric",
});
```

- Replace the Aktivitäten section:

```astro
{relatedAk.length > 0 && (
  <section>
    <h2>Aktivitäten</h2>
    {remainingAk.length === 0 ? (
      <p>Keine Termine in den nächsten 4 Wochen.</p>
    ) : (
      <AgendaDayGroups
        groups={akDayGroups}
        entities={entities}
        labelByKey={labelByKey}
        base={base}
        themeAssets={themeAssets}
        filter={null}
        dayFormatter={dayFormatter}
      />
    )}
  </section>
)}
```

- Ressourcen block unchanged.

- [ ] **Step 8: Run Treffpunkt + agenda + card tests**

Run: `cd core/web && npm test -- test/related-agenda.test.ts test/detail.test.ts test/build-diagnosis.test.ts test/agenda-ssr.test.ts test/eintrags-karte.test.ts`

Expected: PASS. Park Ressourcen card still has no `entry-card__time` in the Ressourcen section. Aktivität detail Treffpunkt card still has no overlay (do not pass `timeOverlay` there).

- [ ] **Step 9: Mechanical layout scan**

Run: `node /Users/lars/.cursor/skills/impeccable/scripts/detect.mjs --json --scope layout core/web/src/components/EntryCard.astro core/web/src/components/AgendaDayGroups.astro core/web/src/components/AgendaSeite.astro core/web/src/pages/de/treffpunkt/[slug].astro core/web/src/styles/liste.css`

Expected: no unexplained findings on the new overlay (palette tokens only; no new hex). Fix any real layout hits before committing.

- [ ] **Step 10: Commit**

```bash
git add core/web/src/lib/detail/related-agenda.ts core/web/src/pages/de/treffpunkt/[slug].astro core/web/test/related-agenda.test.ts core/web/test/detail.test.ts core/web/test/build-diagnosis.test.ts
git commit -m "$(cat <<'EOF'
feat(web): show Treffpunkt related Aktivitäten as a 4-week mini-agenda

Static detail pages explode remaining occurrences from the build clock into the same day-grouped cards as Agenda.
EOF
)"
```

---

## Self-review (spec coverage)

| Spec requirement | Task |
|---|---|
| Agenda day groups + `eintrags-liste` 3/2/1 | Task 3 |
| One card per occurrence, sort by start | Task 3 (existing `agendaRows`) |
| Overlay top-right, marker colours, cut-corner, HH:MM | Tasks 1–2 |
| Missing end / overnight grouping | Task 1 (format) + existing `dayKey` |
| `<time datetime>` ISO | Task 2 markup + Task 3 tests |
| Chips top-left, body unchanged | Task 2 |
| Liste/Karte no overlay | Task 2 source test |
| Past details on Agenda | Task 3 (wrapper kept) |
| Empty remaining `Keine Einträge.` | Task 3 |
| Shared `EntryCard` overlay prop | Task 2 |
| Treffpunkt 28-day static mini-agenda | Tasks 1 + 4 |
| Empty related copy / omit if no entities | Task 4 |
| Ressourcen unchanged | Task 4 |
| DESIGN.md | Task 2 |
| No filter/RRULE/SSR-detail change | Global constraints |

No placeholders remain. Names `relatedAktivitaetenWindow`, `CardTimeOverlay`, `timeOverlayForOccurrence`, `relatedAktivitaetenRemaining`, `AgendaDayGroups` are consistent across tasks.

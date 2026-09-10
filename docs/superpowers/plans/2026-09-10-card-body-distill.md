# Card Body Distill Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Liste, Karte, and related-entry cards show only title, optional description, and a hostname marker-link; the whole card opens detail except the hostname; agenda same-day order stays start instant then slug.

**Architecture:** Render-only change to `EntryCard.astro` plus stretched-link CSS on `.entry-card`. `CardModel` still computes `place` / `times` / `categories` for Abo and unit tests. Agenda production sort is unchanged; a unit test documents same-day time order.

**Tech Stack:** Astro, `liste.css`, Vitest source and build HTML assertions, Playwright a11y touch-target check.

## Global Constraints

- Proof instance: `core/beispiel-stadt`
- `core/src/chreisplus/` and `core/web/` never import or hardcode `instance-zuerich/`
- Browse stays usable without JavaScript
- Do not change `CardModel` fields used outside the card (Abo still reads `place` / `quelleText`)
- Detail heroes keep `Quelle:`; Abo mail and Korrekturhinweis keep `Quelle:`
- Agenda stays compact day-rows (do not edit `AgendaSeite.astro` row markup)
- Do not change `capBeschreibung`, `quelleLinkText`, `FilterState`, or browse chrome
- Do not wrap `<article class="entry-card">` in `<a>`
- User rule: do not create git commits unless the user explicitly asks

---

## File map

| File | Responsibility |
|---|---|
| `core/web/src/components/EntryCard.astro` | Body: title, optional description, hostname only |
| `core/web/src/styles/liste.css` | Body gap `0.25rem`; stretched title hit target; drop `.entry-card li > a` |
| `core/web/test/zeit.test.ts` | Same-day earlier-time-before-later |
| `core/web/test/eintrags-karte.test.ts` | Source contract: no Quelle, no metadata lists, stretch CSS |
| `core/web/test/touch-targets.test.ts` | Hub links keep 2.75rem; no `.entry-card li > a` |
| `core/web/test/reference-layout.test.ts` | Body gap `0.25rem` |
| `core/web/test/build-diagnosis.test.ts` | List HTML: no address/times/Quelle on cards; detail still has Quelle |
| `core/web/test/a11y/axe.spec.ts` | Touch target is the card, not `.entry-card li > a` |
| `DESIGN.md` | Cards contract |
| `.impeccable/design.json` | Entry Card snippet matches the distilled body |

---

### Task 1: Same-day agenda sort test

**Files:**
- Modify: `core/web/test/zeit.test.ts`
- Test: `core/web/test/zeit.test.ts`

**Interfaces:**
- Consumes: `agendaRows(entities, windowTue)`, existing `ak()` helper
- Produces: no production API change

- [ ] **Step 1: Write the failing test**

In `core/web/test/zeit.test.ts`, inside `describe("agendaRows")`, immediately after the existing `it("sorts by occurrence start then slug", ...)`, add:

```ts
  it("orders the same Zurich day by start time before slug", () => {
    const rows = agendaRows(
      [
        ak({
          id: "ak_late",
          slug: "aaa-late",
          start: "2026-09-02T18:00:00+02:00",
        }),
        ak({
          id: "ak_early",
          slug: "zzz-early",
          start: "2026-09-02T10:00:00+02:00",
        }),
      ],
      windowTue,
    );

    expect(rows.map((row) => row.entity.slug)).toEqual([
      "zzz-early",
      "aaa-late",
    ]);
    expect(rows.map((row) => row.dayKey)).toEqual([
      "2026-09-02",
      "2026-09-02",
    ]);
  });
```

Do **not** edit `core/web/src/lib/zeit/rows.ts`. This test documents current behaviour. If it fails, stop and report — that is a real sort bug, not a missing feature.

- [ ] **Step 2: Run the test**

Run:

```bash
cd core/web && npx vitest run test/zeit.test.ts -t "orders the same Zurich day"
```

Expected: PASS (current sort is `occurrence.start.getTime()` then slug). If FAIL, stop.

- [ ] **Step 3: Commit** (only if the user asked for commits)

```bash
git add core/web/test/zeit.test.ts
git commit -m "test(web): document agenda same-day sort by start time"
```

---

### Task 2: Distill the card body and stretch the detail hit target

**Files:**
- Modify: `core/web/src/components/EntryCard.astro`
- Modify: `core/web/src/styles/liste.css`
- Test: `core/web/test/eintrags-karte.test.ts`
- Test: `core/web/test/touch-targets.test.ts`
- Test: `core/web/test/reference-layout.test.ts`
- Test: `core/web/test/build-diagnosis.test.ts`
- Test: `core/web/test/a11y/axe.spec.ts`

**Interfaces:**
- Consumes: `CardModel` (`href`, `title`, `beschreibung`, `quelleHref`, `quelleText`, `image`, `categoryIcons`, `typeKey`)
- Produces: card body markup and CSS as specified in `docs/superpowers/specs/2026-09-10-card-body-distill-design.md` §§4–5

- [ ] **Step 1: Write the failing tests**

In `core/web/test/eintrags-karte.test.ts`, extend the existing `it("renders media, category icon chips, and marker source link")` so it also asserts:

```ts
    expect(component).not.toContain("Quelle:");
    expect(component).not.toContain("model.categories");
    expect(component).not.toContain("model.place");
    expect(component).not.toContain("model.times");
    expect(component).not.toContain("wiederholung");
    expect(component).toContain("model.quelleHref");
    expect(component).toContain("model.quelleText");
```

Add a new case in the same `describe("EintragsKarte theming")`:

```ts
  it("stretches the title link across the card and stacks the hostname above it", () => {
    const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
    const cardRule = /\.entry-card\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const bodyRule = /\.entry-card__body\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const overlayRule =
      /\.entry-card__body\s+:is\(h2,\s*h3\)\s+a::after\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    const markerRule =
      /\.entry-card\s+\.marker-link\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const chipsRule = /\.entry-card__chips\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(cardRule).toContain("position: relative;");
    expect(bodyRule).toContain("gap: 0.25rem;");
    expect(overlayRule).toContain("content: \"\";");
    expect(overlayRule).toContain("position: absolute;");
    expect(overlayRule).toContain("inset: 0;");
    expect(overlayRule).toContain("z-index: 1;");
    expect(markerRule).toContain("position: relative;");
    expect(markerRule).toContain("z-index: 2;");
    expect(chipsRule).toContain("pointer-events: none;");
  });
```

In `core/web/test/touch-targets.test.ts`, change the hub/card grouping assertion to hub-only:

```ts
    expect(listeCss).toMatch(
      /\.hub-links > li > a\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(listeCss).not.toMatch(/\.entry-card li > a/);
```

In `core/web/test/reference-layout.test.ts`, extend `it("wraps long card body copy without overflow")`:

```ts
    expect(css).toMatch(
      /\.entry-card__body\s*\{[^}]*gap:\s*0\.25rem;[^}]*overflow-wrap:\s*anywhere;/s,
    );
```

In `core/web/test/build-diagnosis.test.ts`, inside the existing build case, after reading `treffListe` / `akListe`:

- Keep `expect(treffListe).toContain(">example.org</a>");`
- Replace `expect(treffListe).toContain("Teststrasse 1");` with `expect(treffListe).not.toContain("Teststrasse 1");`
- Replace `expect(akListe).toContain("02.09.2026 18:00");` and `expect(akListe).toContain("FREQ=WEEKLY;BYDAY=WE");` with `not.toContain` for both
- Replace `expect(akListe).toContain("Quelle A");` with `expect(akListe).not.toContain("Quelle A");` (organisation name was the card place line; it remains on the detail page)
- After `expect(treffListe).toContain(">example.org</a>");`, add:

```ts
    expect(treffListe).not.toMatch(
      /<article class="entry-card"[^>]*>[\s\S]*?Quelle:/,
    );
```

Do **not** change `expect(parkHtml).toMatch(/<p>Quelle: <a class="marker-link"/)` or other detail-page Quelle assertions.

In `core/web/test/a11y/axe.spec.ts`, in `test("mobile touch targets meet 44px for filter, view, and card links")`, replace `".entry-card li > a"` with `".entry-card"`:

```ts
  for (const selector of [
    'nav[aria-label="Filter"] a',
    'nav[aria-label="Ansicht"] a',
    ".entry-card",
  ]) {
```

- [ ] **Step 2: Run tests to verify they fail**

Run:

```bash
cd core/web && npx vitest run test/eintrags-karte.test.ts test/touch-targets.test.ts test/reference-layout.test.ts test/zeit.test.ts -t "orders the same Zurich day"
```

Expected: FAIL on the new EntryCard / CSS / touch-target assertions (Quelle still present, `.entry-card li > a` still in CSS, body gap still `0.35rem`). `zeit` same-day test still PASS.

Do not run the full diagnosis build yet; it is slow. The source tests are the RED gate.

- [ ] **Step 3: Write minimal implementation**

Replace `core/web/src/components/EntryCard.astro` with:

```astro
---
import type { CardModel } from "../lib/liste/card";
import CategoryIconChip from "./CategoryIconChip.astro";

interface Props {
  model: CardModel;
  heading: "h2" | "h3";
}

const { model, heading: Heading } = Astro.props;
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

In `core/web/src/styles/liste.css`:

1. Change the opening hub/card grouping to hub-only:

```css
.hub-links > li > a {
  align-items: center;
  display: inline-flex;
  min-height: 2.75rem;
  padding-block: 0.35rem;
}
```

2. Add `position: relative;` to `.entry-card` (keep existing `display`, `gap: 0.75rem`, `--card-type`).

3. Add `pointer-events: none;` to `.entry-card__chips`.

4. Change `.entry-card__body` `gap` from `0.35rem` to `0.25rem`.

5. After the existing `.entry-card__body :is(h2, h3) a:focus-visible` rule, add:

```css
.entry-card__body :is(h2, h3) a::after {
  content: "";
  inset: 0;
  position: absolute;
  z-index: 1;
}

.entry-card .marker-link {
  position: relative;
  z-index: 2;
}
```

Do not set `position` on the title `<a>` (it must stay static so `::after` uses `.entry-card` as the containing block). Do not add hover fill, shadow, or transform.

- [ ] **Step 4: Run tests to verify they pass**

Run:

```bash
cd core/web && npx vitest run test/eintrags-karte.test.ts test/touch-targets.test.ts test/reference-layout.test.ts test/build-diagnosis.test.ts
```

Expected: PASS. Diagnosis build must still match `/<p>Quelle: <a class="marker-link"/` on detail HTML.

If `test/a11y/axe.spec.ts` is in this session’s verification set and a preview server is running, run `npm run test:a11y` from `core/web`. If the a11y server is not up, skip Playwright and note it.

- [ ] **Step 5: Commit** (only if the user asked for commits)

```bash
git add core/web/src/components/EntryCard.astro core/web/src/styles/liste.css \
  core/web/test/eintrags-karte.test.ts core/web/test/touch-targets.test.ts \
  core/web/test/reference-layout.test.ts core/web/test/build-diagnosis.test.ts \
  core/web/test/a11y/axe.spec.ts
git commit -m "feat(web): distill listing cards to title, description, and source"
```

---

### Task 3: Record the card contract in DESIGN.md and the sidecar

**Files:**
- Modify: `DESIGN.md`
- Modify: `.impeccable/design.json`

**Interfaces:**
- Consumes: shipped card markup/CSS from Task 2
- Produces: Cards section and Entry Card sidecar snippet matching the distilled body

- [ ] **Step 1: Update DESIGN.md Cards / Containers**

Replace the Cards bullets that currently read:

```
- **Internal Padding:** 0.75rem gap; chips inset 0.75rem from the media top-left.
- **Title:** Black uppercase. Body Regular. Marker-link on the Quelle line.
```

with:

```
- **Internal Padding:** 0.75rem gap between media and body; body stack gap 0.25rem; chips inset 0.75rem from the media top-left.
- **Body:** Black uppercase title (detail link), optional Regular description, hostname marker-link with no “Quelle:” prefix. Place, times, and category text are not on the card. Category icon chips stay on the media.
- **Hit target:** the title link stretches across the article to open detail; the hostname stays a separate source link above that overlay. Do not wrap the article in `<a>`.
```

Keep **The Image Cascade Rule.** unchanged.

In Overview, the sentence “photos, titles, places, times, and the marker-link” is listing *content energy*, not the card field list — leave it.

Do not add a third Roboto cut, shadows, or a FILTER dropdown.

- [ ] **Step 2: Update `.impeccable/design.json` Entry Card**

Set `generatedAt` to the current UTC ISO time.

Change the Entry Card component:

- `description`: `Listing tile: 3:2 media, circular category chip, Black caps title, optional description, hostname marker-link; whole card opens detail except the hostname.`
- `html`: drop `Kreis 4` and `Quelle:`; body is title + hostname only (description optional — omit in the snippet so the three-line contract stays obvious):

```html
<article class="ds-card"><div class="ds-card__media"><span class="ds-chip" title="machen"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 3v18M3 12h18M6 6l12 12M18 6 6 18" /></svg></span></div><div class="ds-card__body"><h3><a href="#">Offene Werkstatt</a></h3><p><a class="ds-marker" href="#">quelle.example</a></p></div></article>
```

- `css`: keep the existing distinctive rules; set `.ds-card { position: relative; }`, `.ds-card__body { gap: 0.25rem; }`, add `.ds-card__body h3 a::after { content: ""; inset: 0; position: absolute; z-index: 1; }` and `.ds-card .ds-marker { position: relative; z-index: 2; }`.

Leave the Marker Link component’s detail-style `Quelle:` snippet — that is the detail hero, not the card.

- [ ] **Step 3: Run detector once over the changed UI**

Run:

```bash
node /Users/lars/.cursor/skills/impeccable/scripts/detect.mjs --json core/web/src/components/EntryCard.astro core/web/src/styles/liste.css
```

Fix only findings that contradict this spec (nested links, Quelle prefix on the card, extra chrome). Do not “polish” beyond the spec.

- [ ] **Step 4: Commit** (only if the user asked for commits)

```bash
git add DESIGN.md .impeccable/design.json
git commit -m "docs: record distilled listing-card body in DESIGN.md"
```

---

## Self-review

| Spec § | Task |
|---|---|
| §4 body fields, no Quelle | Task 2 EntryCard + eintrags-karte / diagnosis |
| §5 stretched hit target, hostname z-index | Task 2 CSS + eintrags-karte CSS test |
| §5 drop `.entry-card li > a` | Task 2 touch-targets + axe |
| §6 agenda sort test only | Task 1 |
| §7 DESIGN.md | Task 3 |
| §8 no AgendaSeite / detail Quelle / Abo | Constraints; not in file map as edits |

# Highlight Carousel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the start-page highlight row into a wrapping full-width carousel whose neighbours stay visible but muted, and advance every 4 seconds.

**Architecture:** Keep `HighlightBanner` and the scroll-snap list. Add an on-fill text token beside the existing type colours. Pure functions in `highlight-scroller.ts` own wrapping, the timer gate, and the clone index map. The mount inserts end clones, marks the centred slide, and starts the timer. CSS paints the seasonal fill and the mute. Without the script, every real slide stays a full-opacity link.

**Tech Stack:** Astro, TypeScript, Vitest (node environment, no DOM), existing theme contrast helpers in `core/web`.

## Global Constraints

- `core/` never imports or hardcodes `instance-zuerich/`.
- Proof instance for CI remains `core/beispiel-stadt`.
- The banner stays usable without JavaScript.
- WCAG 2.2 AA + APCA per season.
- No foreign hosts.
- No new highlight fields.
- `HighlightCard` is unchanged.
- `HIGHLIGHT_ADVANCE_MS` is `4000`.
- Slide flex basis is `86%` below `64rem` and `68%` from `64rem` up. One slide is `100%`.
- Neighbour content opacity is `0.45`. The fill is not faded.
- Commands run from `core/web` with Node `>=24`. Tests: `npx vitest run <file>`.

---

## File map

- Modify `core/web/src/lib/theme/types.ts` — add `onFill` to `ThemeTypeColors` and the monochrome fallback.
- Modify `core/web/src/lib/theme/hex.ts` — `buildTypeColors` returns `onFill` via `pickMarkerText`.
- Modify `core/web/src/lib/theme/css-vars.ts` — emit `--color-type-*-on-fill`.
- Modify `core/web/test/theme-apca.test.ts`, `core/web/test/theme-load.test.ts`, `core/web/test/karte-locator.test.ts` — cover the token and satisfy the new field.
- Modify `core/web/src/scripts/highlight-scroller.ts` — wrap, timer gate, index map, mount.
- Modify `core/web/src/components/HighlightBanner.astro` — slide markup, no buttons.
- Modify `core/web/src/styles/highlight.css` — full-bleed fill, chips, mute mask.
- Modify `core/web/test/hervorhebung.test.ts` — replace clamp and button tests.
- Do not change `core/web/src/scripts/highlight-scroller-client.ts`. It already mounts `[data-highlight]`.

---

### Task 1: On-fill text token

**Files:**
- Modify: `core/web/src/lib/theme/hex.ts`
- Modify: `core/web/src/lib/theme/types.ts`
- Modify: `core/web/src/lib/theme/css-vars.ts`
- Modify: `core/web/test/theme-apca.test.ts`
- Modify: `core/web/test/theme-load.test.ts`
- Modify: `core/web/test/karte-locator.test.ts`

**Interfaces:**
- Consumes: `pickMarkerText(fill, ink, paper)` in `hex.ts`.
- Produces: `ThemeTypeColors.onFill: string`. `buildTypeColors` returns it. CSS variable `--color-type-${typeKey}-on-fill`.

- [ ] **Step 1: Write the failing test**

In `core/web/test/theme-apca.test.ts`, add `pickMarkerText` to the import from `../src/lib/theme/hex`. `SEASON_KEYS` and `ENTITY_TYPE_KEYS` are already imported. Add this test inside `describe("assertAllSeasonsApca")`, below the existing canonical-table test. `CANONICAL_THEME` is already in scope there.

```ts
it("picks on-fill text with pickMarkerText for every season", () => {
  const { ink, paper } = CANONICAL_THEME.neutrals;
  for (const season of SEASON_KEYS) {
    for (const typeKey of ENTITY_TYPE_KEYS) {
      const fill = CANONICAL_THEME.seasons[season].types[typeKey];
      expect(buildTypeColors(fill, ink, paper).onFill).toBe(
        pickMarkerText(fill, ink, paper),
      );
    }
  }
});
```

In `core/web/test/theme-load.test.ts`, inside `"emits required custom properties"`, add:

```ts
expect(css).toContain("--color-type-aktivitaet-on-fill:");
expect(css).toContain("--color-type-ressource-on-fill:");
expect(css).toContain("--color-type-treffpunkt-on-fill:");
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/theme-apca.test.ts test/theme-load.test.ts`

Expected: FAIL because `onFill` does not exist on the return value, and the CSS string has no `-on-fill` token.

- [ ] **Step 3: Write the minimal implementation**

`ThemeTypeColors` in `types.ts` gains `onFill: string` after `markerText`.

Each of the three objects in `MONOCHROME_FALLBACK.types` gains `onFill: PAPER`.

`buildTypeColors` return type and object gain:

```ts
onFill: pickMarkerText(fill, ink, paper),
```

`themeToCssVars` destructures `onFill` and emits it after the marker-text line:

```ts
parts.push(`--color-type-${typeKey}-on-fill:${onFill}`);
```

Do not add an `onFill` check inside `assertSeasonPairs`. The failure fixtures in `theme-apca.test.ts` are about marker and focus pairs. Give each hand-built `ThemeTypeColors` object an `onFill: INK` field so the type checks. In `karte-locator.test.ts`, add `onFill: "#FFFFFF"` to the aktivitaet and ressource fixtures and `onFill: "#231F20"` to treffpunkt.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run test/theme-apca.test.ts test/theme-load.test.ts test/karte-locator.test.ts`

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add core/web/src/lib/theme/hex.ts core/web/src/lib/theme/types.ts core/web/src/lib/theme/css-vars.ts core/web/test/theme-apca.test.ts core/web/test/theme-load.test.ts core/web/test/karte-locator.test.ts
git commit -m "Add on-fill text colour for type fills."
```

---

### Task 2: Wrap index and timer gate

**Files:**
- Modify: `core/web/src/scripts/highlight-scroller.ts`
- Modify: `core/web/test/hervorhebung.test.ts`
- Test: `core/web/test/hervorhebung.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces:
  - `HIGHLIGHT_ADVANCE_MS = 4000`
  - `stepIndex(current: number, direction: -1 | 1, count: number): number` wraps when `count >= 2`
  - `timerRuns(state: { count: number; pointerInside: boolean; focusInside: boolean; reducedMotion: boolean }): boolean`
  - `realIndexFromDom(domIndex: number, count: number): number`
  - `domIndexForReal(realIndex: number, count: number): number`
  - `highlightSide(domIndex: number, centeredDom: number): "before" | "center" | "after"`

- [ ] **Step 1: Write the failing test**

Replace the test named `"steps one card and clamps at the ends"` with:

```ts
it("wraps one step and stays put for a single slide", () => {
  expect(stepIndex(0, -1, 7)).toBe(6);
  expect(stepIndex(6, 1, 7)).toBe(0);
  expect(stepIndex(0, 1, 7)).toBe(1);
  expect(stepIndex(0, 1, 1)).toBe(0);
  expect(stepIndex(0, -1, 1)).toBe(0);
  expect(stepIndex(3, 1, 0)).toBe(0);
});
```

Add these tests in the same `describe("highlight scroller")`. Import the new names from `../src/scripts/highlight-scroller` beside `stepIndex`.

```ts
it("advances every 4000ms only when two slides can move unattended", () => {
  expect(HIGHLIGHT_ADVANCE_MS).toBe(4000);
  const running = {
    count: 3,
    pointerInside: false,
    focusInside: false,
    reducedMotion: false,
  };
  expect(timerRuns(running)).toBe(true);
  expect(timerRuns({ ...running, count: 1 })).toBe(false);
  expect(timerRuns({ ...running, pointerInside: true })).toBe(false);
  expect(timerRuns({ ...running, focusInside: true })).toBe(false);
  expect(timerRuns({ ...running, reducedMotion: true })).toBe(false);
});

it("maps end clones back to the real slides", () => {
  expect(domIndexForReal(0, 1)).toBe(0);
  expect(realIndexFromDom(0, 1)).toBe(0);
  expect(domIndexForReal(0, 3)).toBe(1);
  expect(domIndexForReal(2, 3)).toBe(3);
  expect(realIndexFromDom(0, 3)).toBe(2);
  expect(realIndexFromDom(1, 3)).toBe(0);
  expect(realIndexFromDom(3, 3)).toBe(2);
  expect(realIndexFromDom(4, 3)).toBe(0);
  expect(highlightSide(0, 1)).toBe("before");
  expect(highlightSide(1, 1)).toBe("center");
  expect(highlightSide(2, 1)).toBe("after");
});
```

Leave the button-driven mount tests in place for this task. They still call `mountHighlightScroller` and must keep passing until Task 4 removes the buttons.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/hervorhebung.test.ts -t "wraps one step"`

Expected: FAIL. `stepIndex(0, -1, 7)` is `0`, not `6`. The new names are not exported.

- [ ] **Step 3: Write the minimal implementation**

Replace `stepIndex` and add the exports below it. Do not change `mountHighlightScroller` in this task.

```ts
export const HIGHLIGHT_ADVANCE_MS = 4000;

export function stepIndex(
  current: number,
  direction: -1 | 1,
  count: number,
): number {
  if (count <= 1) {
    return 0;
  }
  return (current + direction + count) % count;
}

export function timerRuns(state: {
  count: number;
  pointerInside: boolean;
  focusInside: boolean;
  reducedMotion: boolean;
}): boolean {
  return (
    state.count >= 2 &&
    !state.pointerInside &&
    !state.focusInside &&
    !state.reducedMotion
  );
}

export function domIndexForReal(realIndex: number, count: number): number {
  if (count < 2) {
    return realIndex;
  }
  return realIndex + 1;
}

export function realIndexFromDom(domIndex: number, count: number): number {
  if (count < 2) {
    return 0;
  }
  if (domIndex <= 0) {
    return count - 1;
  }
  if (domIndex >= count + 1) {
    return 0;
  }
  return domIndex - 1;
}

export function highlightSide(
  domIndex: number,
  centeredDom: number,
): "before" | "center" | "after" {
  if (domIndex < centeredDom) {
    return "before";
  }
  if (domIndex > centeredDom) {
    return "after";
  }
  return "center";
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run test/hervorhebung.test.ts`

Expected: PASS, including the existing button mount tests.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/scripts/highlight-scroller.ts core/web/test/hervorhebung.test.ts
git commit -m "Wrap the highlight index and gate the advance timer."
```

---

### Task 3: Slide markup and colour field

**Files:**
- Modify: `core/web/src/components/HighlightBanner.astro`
- Modify: `core/web/src/styles/highlight.css`
- Modify: `core/web/test/hervorhebung.test.ts`
- Test: `core/web/test/hervorhebung.test.ts` describe `"HighlightBanner"`

**Interfaces:**
- Consumes: `--color-type-*-on-fill` from Task 1. `HighlightCard` fields `href`, `title`, `category`, `description`, `imageSrc`, `typeKey`, `label`.
- Produces: static markup with no Zurück / Weiter, no `data-highlight-clone`, no `aria-hidden`. Each `li.highlight-item` carries `data-highlight-item` and `data-type`. The link wraps `.highlight-content`. CSS mutes content only when the section has `data-highlight-ready`.

- [ ] **Step 1: Write the failing test**

In the `"lists every entry as a detail link with a text label"` test, replace the Zurück / Weiter / hidden / tint assertions with:

```ts
expect(html).not.toContain("Zurück");
expect(html).not.toContain("Weiter");
expect(html).not.toContain("highlight-tint");
expect(html).not.toContain("data-highlight-clone");
expect(html).not.toContain("aria-hidden");
expect(html).toContain('data-type="treffpunkt"');
expect(html).toContain('data-type="aktivitaet"');
expect(html).toContain('class="highlight-chip"');
expect(html).toContain("highlight-content");
expect(html.match(/<img\b/g)).toHaveLength(1);
```

Keep the href, label, title, description, script, and `aria-label="Hervorhebungen"` assertions.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/hervorhebung.test.ts -t "lists every entry"`

Expected: FAIL because the HTML still contains `Zurück` and `highlight-tint`.

- [ ] **Step 3: Write the minimal implementation**

Replace the banner body with:

```astro
{cards.length > 0 && (
  <section class="highlight" aria-label="Hervorhebungen" data-highlight>
    <ol class="highlight-track" tabindex="0">
      {cards.map((card) => (
        <li class="highlight-item" data-highlight-item data-type={card.typeKey}>
          <a class="highlight-card" href={card.href}>
            <span class="highlight-content">
              <span class="highlight-chips">
                {card.category !== null && (
                  <span class="highlight-chip">{card.category}</span>
                )}
                <span class="highlight-chip">{card.label}</span>
              </span>
              {card.imageSrc !== null && (
                <img class="highlight-image" src={card.imageSrc} alt="" />
              )}
              <span class="highlight-title">{card.title}</span>
              {card.description !== null && (
                <span class="highlight-text">{card.description}</span>
              )}
            </span>
          </a>
        </li>
      ))}
    </ol>
    <script src="../scripts/highlight-scroller-client.ts"></script>
  </section>
)}
```

Replace `core/web/src/styles/highlight.css` with:

```css
.highlight {
  border-block-start: 1px solid
    color-mix(in srgb, var(--color-ink, #231f20) 22%, transparent);
  margin-block-start: 2rem;
  padding-block-start: 1.5rem;
}

.highlight ::selection {
  background: var(--color-ink, #231f20);
  color: var(--color-paper, #fff);
}

.highlight-track {
  display: flex;
  gap: 0;
  list-style: none;
  margin: 0;
  overflow-x: auto;
  padding: 0;
  scroll-snap-type: x mandatory;
  scrollbar-width: none;
}

.highlight-track::-webkit-scrollbar {
  display: none;
}

.highlight-track:focus-visible,
.highlight-card:focus-visible {
  outline: 3px solid var(--focus-color, #231f20);
  outline-offset: 2px;
}

.highlight-item {
  background: var(--highlight-fill, var(--color-ink, #231f20));
  color: var(--highlight-on-fill, var(--color-paper, #fff));
  flex: 0 0 86%;
  scroll-snap-align: center;
}

.highlight-item[data-type="aktivitaet"] {
  --highlight-fill: var(--color-type-aktivitaet, #231f20);
  --highlight-on-fill: var(--color-type-aktivitaet-on-fill, #fff);
}

.highlight-item[data-type="treffpunkt"] {
  --highlight-fill: var(--color-type-treffpunkt, #231f20);
  --highlight-on-fill: var(--color-type-treffpunkt-on-fill, #231f20);
}

.highlight-item[data-type="ressource"] {
  --highlight-fill: var(--color-type-ressource, #231f20);
  --highlight-on-fill: var(--color-type-ressource-on-fill, #fff);
}

.highlight-item:only-child {
  flex-basis: 100%;
}

.highlight-card {
  color: inherit;
  display: flex;
  min-height: 100%;
  text-decoration: none;
}

.highlight-content {
  align-items: center;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 1.5rem 1rem 2rem;
  text-align: center;
  width: 100%;
}

.highlight-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  justify-content: center;
}

.highlight-chip {
  background: var(--color-paper, #fff);
  color: var(--color-ink, #231f20);
  font-size: 0.875rem;
  font-weight: 900;
  line-height: 1.2;
  padding: 0.15rem 0.4rem;
}

.highlight-image {
  display: block;
  max-height: 16rem;
  max-width: 18rem;
  object-fit: cover;
  width: 70%;
}

.highlight-title {
  font-size: 1.5rem;
  font-weight: 900;
  line-height: 0.95;
  text-transform: uppercase;
  text-wrap: balance;
}

.highlight-card:hover .highlight-title,
.highlight-card:focus-visible .highlight-title {
  text-decoration: underline;
  text-decoration-thickness: 0.12em;
  text-underline-offset: 0.16em;
}

.highlight-text {
  font-size: 1rem;
  font-weight: 400;
  line-height: 1.4;
  max-width: 36rem;
}

.highlight[data-highlight-ready]
  .highlight-item:not([data-highlight-centered])
  .highlight-content {
  opacity: 0.45;
}

.highlight[data-highlight-ready]
  .highlight-item[data-highlight-side="before"]
  .highlight-content {
  mask-image: linear-gradient(to right, transparent, #000);
}

.highlight[data-highlight-ready]
  .highlight-item[data-highlight-side="after"]
  .highlight-content {
  mask-image: linear-gradient(to left, transparent, #000);
}

@media (min-width: 64rem) {
  .highlight-item {
    flex-basis: 68%;
  }

  .highlight-item:only-child {
    flex-basis: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .highlight-track {
    scroll-behavior: auto;
  }
}
```

The mute rules do nothing until Task 4 sets `data-highlight-ready`. Static HTML stays fully opaque.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run test/hervorhebung.test.ts`

Expected: PASS. The HighlightBanner tests no longer see Zurück, Weiter, or `highlight-tint`.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/components/HighlightBanner.astro core/web/src/styles/highlight.css core/web/test/hervorhebung.test.ts
git commit -m "Lay out the highlight carousel slides."
```

---

### Task 4: Mount clones, centre, and the 4 second timer

**Files:**
- Modify: `core/web/src/scripts/highlight-scroller.ts`
- Modify: `core/web/test/hervorhebung.test.ts`
- Test: `core/web/test/hervorhebung.test.ts`

**Interfaces:**
- Consumes: `stepIndex`, `timerRuns`, `HIGHLIGHT_ADVANCE_MS`, `realIndexFromDom`, `domIndexForReal`, `highlightSide`, `highlightScrollBehavior` from Task 2. Markup from Task 3: `[data-highlight-item]`, `.highlight-track`, `a.highlight-card`.
- Produces: `mountHighlightScroller(root, reducedMotion)` which inserts clones, marks the centred real slide, ignores button selectors, and schedules `setTimeout` only when `timerRuns` is true.

- [ ] **Step 1: Write the failing test**

Delete these four tests from `describe("highlight scroller")`:

- `"does not start a carousel timer"`
- `"follows a native swipe so Weiter does not jump backward"`
- `"disables the end buttons when wide cards cannot reach the track center"`
- `"steps seven desktop cards to the next snap that actually moves"`
- `"reads snaps again on resize and on the first layout"`

Replace them with one mount test. The node environment has no DOM, so the mock below is the whole document. `cloneNode` returns a shallow item that shares the same link record.

```ts
it("centres a neighbour without following the link and arms a 4s timer", () => {
  const timeouts: Array<{ ms: number; fn: () => void }> = [];
  const view = {
    setTimeout(fn: () => void, ms: number) {
      timeouts.push({ fn, ms });
      return timeouts.length;
    },
    clearTimeout() {
      timeouts.length = 0;
    },
    addEventListener() {},
    ResizeObserver: class {
      observe() {}
    },
  };
  const scrolled: number[] = [];
  function makeItem(real: number, href: string) {
    const link = {
      href,
      tabindex: "0",
      setAttribute(name: string, value: string) {
        if (name === "tabindex") {
          this.tabindex = value;
        }
      },
      removeAttribute(name: string) {
        if (name === "href") {
          this.href = "";
        }
      },
    };
    const item = {
      real,
      attrs: new Map<string, string>(),
      link,
      parentElement: null as unknown,
      setAttribute(name: string, value: string) {
        this.attrs.set(name, value);
      },
      getAttribute(name: string) {
        return this.attrs.get(name) ?? null;
      },
      removeAttribute(name: string) {
        this.attrs.delete(name);
      },
      hasAttribute(name: string) {
        return this.attrs.has(name);
      },
      querySelector(selector: string) {
        return selector === "a" ? this.link : null;
      },
      scrollIntoView() {
        scrolled.push(this.real);
      },
      cloneNode() {
        const copy = makeItem(this.real, this.link.href);
        copy.setAttribute("data-highlight-clone", "");
        return copy;
      },
      getBoundingClientRect() {
        return { left: 0, width: 100 };
      },
    };
    return item;
  }
  const items = [0, 1, 2].map((real) => makeItem(real, `/de/x/${real}/`));
  const kids = [...items];
  const track = {
    clientWidth: 300,
    scrollWidth: 900,
    scrollLeft: 0,
    ownerDocument: { defaultView: view },
    insertBefore(node: (typeof items)[0], before: (typeof items)[0]) {
      kids.splice(kids.indexOf(before), 0, node);
      node.parentElement = track;
    },
    append(node: (typeof items)[0]) {
      kids.push(node);
      node.parentElement = track;
    },
    getBoundingClientRect() {
      return { left: 0, width: 300 };
    },
    addEventListener() {},
  };
  for (const item of items) {
    item.parentElement = track;
  }
  const listeners = new Map<string, Array<(event: { key?: string; target?: unknown; preventDefault: () => void }) => void>>();
  const root = {
    setAttribute() {},
    querySelector(selector: string) {
      return selector === ".highlight-track" ? track : null;
    },
    querySelectorAll(selector: string) {
      if (selector === "[data-highlight-item]") {
        return kids;
      }
      return [];
    },
    addEventListener(type: string, listener: (event: { key?: string; target?: unknown; preventDefault: () => void }) => void) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    contains() {
      return true;
    },
  };

  mountHighlightScroller(root as unknown as ParentNode, false);

  expect(kids).toHaveLength(5);
  expect(kids[0]?.real).toBe(2);
  expect(kids[4]?.real).toBe(0);
  expect(kids[0]?.link.href).toBe("");
  expect(kids[1]?.getAttribute("data-highlight-centered")).toBe("");
  expect(kids[1]?.link.tabindex).toBe("0");
  expect(kids[2]?.getAttribute("aria-hidden")).toBe("true");
  expect(timeouts.map((entry) => entry.ms)).toEqual([4000]);

  let prevented = false;
  const click = {
    target: kids[2],
    preventDefault() {
      prevented = true;
    },
  };
  for (const listener of listeners.get("click") ?? []) {
    listener(click);
  }
  expect(prevented).toBe(true);
  expect(scrolled).toContain(1);

  prevented = false;
  const centerClick = {
    target: kids[1],
    preventDefault() {
      prevented = true;
    },
  };
  for (const listener of listeners.get("click") ?? []) {
    listener(centerClick);
  }
  expect(prevented).toBe(false);
});
```

`target` must be the item itself. The mount uses `event.target.closest` only when `closest` exists; otherwise it treats `event.target` as the item when that object is in the item list. Implement that fallback so this mock does not need `closest`.

Add a second test that reduced motion does not arm the timer:

```ts
it("does not arm the timer when motion is reduced", () => {
  const timeouts: number[] = [];
  const view = {
    setTimeout(_fn: () => void, ms: number) {
      timeouts.push(ms);
      return 1;
    },
    clearTimeout() {},
    addEventListener() {},
    ResizeObserver: class {
      observe() {}
    },
  };
  const item = {
    attrs: new Map<string, string>(),
    link: {
      href: "/de/x/0/",
      setAttribute() {},
      removeAttribute() {},
    },
    setAttribute(name: string, value: string) {
      this.attrs.set(name, value);
    },
    getAttribute(name: string) {
      return this.attrs.get(name) ?? null;
    },
    removeAttribute(name: string) {
      this.attrs.delete(name);
    },
    hasAttribute(name: string) {
      return this.attrs.has(name);
    },
    querySelector() {
      return this.link;
    },
    scrollIntoView() {},
    cloneNode() {
      return item;
    },
    getBoundingClientRect() {
      return { left: 0, width: 100 };
    },
    parentElement: null as unknown,
  };
  const kids = [item, { ...item }];
  const track = {
    clientWidth: 300,
    scrollWidth: 600,
    scrollLeft: 0,
    ownerDocument: { defaultView: view },
    insertBefore() {},
    append() {},
    getBoundingClientRect() {
      return { left: 0, width: 300 };
    },
    addEventListener() {},
  };
  item.parentElement = track;
  const root = {
    setAttribute() {},
    querySelector() {
      return track;
    },
    querySelectorAll() {
      return kids;
    },
    addEventListener() {},
    contains() {
      return true;
    },
  };
  mountHighlightScroller(root as unknown as ParentNode, true);
  expect(timeouts).toEqual([]);
});
```

This test only asserts that no timeout is scheduled. `insertBefore` and `append` are no-ops, and `reducedMotion` is true, so `timerRuns` is false.

- [ ] **Step 2: Run the test to verify it fails**

Run: `npx vitest run test/hervorhebung.test.ts -t "centres a neighbour"`

Expected: FAIL. The current mount looks for `[data-highlight-dir]`, does not insert clones, and does not schedule a timeout.

- [ ] **Step 3: Write the minimal implementation**

Replace `mountHighlightScroller` with the behaviour below. Keep `itemSnaps`, `indexForSnaps`, `visibleItemIndex`, and `watchLayout`. Delete `stepToDifferentSnap` and every `data-highlight-dir` branch.

```ts
type HighlightClick = {
  target: EventTarget | null;
  preventDefault: () => void;
};

function isItem(value: unknown): value is HTMLElement {
  return (
    typeof value === "object" &&
    value !== null &&
    "setAttribute" in value &&
    "getAttribute" in value
  );
}

function itemFromEvent(
  event: HighlightClick,
  items: readonly HTMLElement[],
): HTMLElement | null {
  const target = event.target as
    | { closest?: (selector: string) => unknown }
    | null;
  if (target !== null && typeof target.closest === "function") {
    const found = target.closest("[data-highlight-item]");
    if (isItem(found) && items.includes(found)) {
      return found;
    }
  }
  if (isItem(target) && items.includes(target)) {
    return target;
  }
  return null;
}

export function mountHighlightScroller(
  root: ParentNode,
  reducedMotion: boolean,
): void {
  const section = root instanceof Element ? root : null;
  const track = root.querySelector<HTMLElement>(".highlight-track");
  const initial = [
    ...root.querySelectorAll<HTMLElement>(
      "[data-highlight-item]:not([data-highlight-clone])",
    ),
  ];
  const count = initial.length;
  if (track === null || count === 0) {
    return;
  }

  if (count >= 2) {
    const leading = initial[count - 1]?.cloneNode(true);
    const trailing = initial[0]?.cloneNode(true);
    for (const clone of [leading, trailing]) {
      if (!isItem(clone)) {
        continue;
      }
      clone.setAttribute("data-highlight-clone", "");
      clone.setAttribute("aria-hidden", "true");
      clone.querySelector("a")?.removeAttribute("href");
    }
    if (isItem(leading) && initial[0] !== undefined) {
      track.insertBefore(leading, initial[0]);
    }
    if (isItem(trailing)) {
      track.append(trailing);
    }
  }

  const items = [
    ...root.querySelectorAll<HTMLElement>("[data-highlight-item]"),
  ];
  let real = 0;
  let pendingDom: number | null = null;
  let pointerInside = false;
  let focusInside = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const view = track.ownerDocument?.defaultView ?? undefined;

  const mark = () => {
    section?.setAttribute("data-highlight-ready", "");
    const centeredDom = domIndexForReal(real, count);
    items.forEach((item, domIndex) => {
      const side = highlightSide(domIndex, centeredDom);
      const link = item.querySelector("a");
      const clone = item.hasAttribute("data-highlight-clone");
      if (side === "center" && !clone) {
        item.setAttribute("data-highlight-centered", "");
        item.removeAttribute("data-highlight-side");
        item.removeAttribute("aria-hidden");
        link?.setAttribute("tabindex", "0");
        return;
      }
      item.removeAttribute("data-highlight-centered");
      item.setAttribute("data-highlight-side", side === "center" ? "after" : side);
      item.setAttribute("aria-hidden", "true");
      link?.setAttribute("tabindex", "-1");
    });
  };

  const clearTimer = () => {
    if (timer !== null) {
      view?.clearTimeout(timer);
      timer = null;
    }
  };

  const arm = () => {
    clearTimer();
    if (
      view === undefined ||
      !timerRuns({ count, pointerInside, focusInside, reducedMotion })
    ) {
      return;
    }
    timer = view.setTimeout(() => {
      timer = null;
      scrollToReal(stepIndex(real, 1, count), highlightScrollBehavior(reducedMotion));
    }, HIGHLIGHT_ADVANCE_MS);
  };

  const scrollTargetDom = (fromReal: number, toReal: number): number => {
    if (count >= 2 && fromReal === count - 1 && toReal === 0) {
      return count + 1;
    }
    if (count >= 2 && fromReal === 0 && toReal === count - 1) {
      return 0;
    }
    return domIndexForReal(toReal, count);
  };

  const scrollToReal = (next: number, behavior: ScrollBehavior) => {
    const fromReal = real;
    real = count < 2 ? 0 : (next + count) % count;
    const dom = scrollTargetDom(fromReal, real);
    pendingDom = dom;
    clearTimer();
    items[dom]?.scrollIntoView({
      behavior,
      inline: "center",
      block: "nearest",
    });
    mark();
  };

  const settle = () => {
    const visible = visibleItemIndex(track, items);
    if (pendingDom !== null && visible.index !== pendingDom) {
      return;
    }
    const landed = items[visible.index];
    if (landed?.hasAttribute("data-highlight-clone") === true) {
      real = realIndexFromDom(visible.index, count);
      pendingDom = domIndexForReal(real, count);
      items[pendingDom]?.scrollIntoView({
        behavior: "instant",
        inline: "center",
        block: "nearest",
      });
      mark();
      return;
    }
    real = realIndexFromDom(visible.index, count);
    pendingDom = null;
    mark();
    arm();
  };

  track.addEventListener("scroll", settle, { passive: true });
  watchLayout(track, settle);

  section?.addEventListener("pointerenter", () => {
    pointerInside = true;
    arm();
  });
  section?.addEventListener("pointerleave", () => {
    pointerInside = false;
    arm();
  });
  section?.addEventListener("focusin", () => {
    focusInside = true;
    arm();
  });
  section?.addEventListener("focusout", (event) => {
    const next = event.relatedTarget;
    if (next instanceof Node && section?.contains(next)) {
      return;
    }
    focusInside = false;
    arm();
  });
  section?.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      return;
    }
    event.preventDefault();
    const direction = event.key === "ArrowRight" ? 1 : -1;
    scrollToReal(
      stepIndex(real, direction, count),
      highlightScrollBehavior(reducedMotion),
    );
  });
  section?.addEventListener("click", (event) => {
    const item = itemFromEvent(event, items);
    if (item === null) {
      return;
    }
    const domIndex = items.indexOf(item);
    const centeredDom = domIndexForReal(real, count);
    if (domIndex === centeredDom && !item.hasAttribute("data-highlight-clone")) {
      return;
    }
    event.preventDefault();
    scrollToReal(
      realIndexFromDom(domIndex, count),
      highlightScrollBehavior(reducedMotion),
    );
  });

  if (count >= 2) {
    items[domIndexForReal(0, count)]?.scrollIntoView({
      behavior: "instant",
      inline: "center",
      block: "nearest",
    });
  }
  mark();
  arm();
}
```

`section.addEventListener` for `click` must accept the mock event that has `target` and `preventDefault` and no `closest`. `itemFromEvent` covers that.

The mock's `cloneNode` already sets `data-highlight-clone` before mount sets it again. That is fine. `removeAttribute("href")` on the mock link clears `href`.

Do not query `[data-highlight-dir]`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run test/hervorhebung.test.ts test/csp-module-scripts.test.ts`

Expected: PASS. The banner script tag test in `csp-module-scripts.test.ts` still allows the external highlight module and rejects an inline bootstrap.

- [ ] **Step 5: Commit**

```bash
git add core/web/src/scripts/highlight-scroller.ts core/web/test/hervorhebung.test.ts
git commit -m "Advance the highlight carousel without buttons."
```

---

## Self-check against the spec

- Full-width centred slide, 86% / 68%, one slide at 100%: Task 3 CSS.
- Seasonal fill and on-fill text: Tasks 1 and 3.
- Chips, inset image, title, description, no source line: Task 3 markup. `HighlightCard` is not edited.
- Neighbour content at opacity 0.45 with an outer-edge mask, fill opaque: Task 3 CSS, armed by `data-highlight-ready` in Task 4.
- No JavaScript: no clones, no `aria-hidden`, every link works: Task 3 static markup. Clones are created only in Task 4.
- Wrap peeks: Task 2 index map, Task 4 clones.
- Click centres and does not follow the neighbour link; centred click does follow: Task 4.
- Arrow keys while focus is inside the section: Task 4 `keydown` on the section.
- Only the centred link is a tab stop; others are `aria-hidden`: Task 4 `mark`.
- 4000 ms, paused for pointer, focus, and reduced motion, off for one slide: Task 2 `timerRuns`, Task 4 `arm`.
- Zero cards render nothing: existing banner test, unchanged.
- Selection and snapshot tests: no card field changes, so those tests are not edited.

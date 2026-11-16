import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { KategorieDef, QuartierDef } from "../src/lib/export/load-config";
import {
  type HervorhebungConfig,
  loadHervorhebung,
  resetHervorhebungCache,
} from "../src/lib/hervorhebung/config";
import {
  type HighlightCard,
  highlightCards,
  ZUFALLSTREFFER,
} from "../src/lib/hervorhebung/model";
import {
  highlightRank,
  highlightWindow,
  selectHighlights,
} from "../src/lib/hervorhebung/select";
import type { QuellenAktivSnapshot } from "../src/lib/quellen/aktiv";
import { contrastRatio } from "../src/lib/theme/contrast";
import { FOCUS_MIN_RATIO } from "../src/lib/theme/hex";
import type { JoinedEntity } from "../src/lib/types";
import {
  highlightScrollBehavior,
  mountHighlightScroller,
  nearestIndex,
  stepIndex,
} from "../src/scripts/highlight-scroller";
import { webRoot } from "./helpers/build-harness";

const yml = `plaetze: 7
zyklus_stunden: 24
intervall_min_minuten: 15
tipp_laufzeit_tage: 3
aktivitaet_vorlauf_tage: 14
auswahl: reihum
`;

describe("loadHervorhebung", () => {
  const dirs: string[] = [];

  afterEach(() => {
    resetHervorhebungCache();
    for (const dir of dirs) {
      rmSync(dir, { recursive: true, force: true });
    }
    dirs.length = 0;
  });

  function instance(body: string): string {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-herv-"));
    dirs.push(dir);
    writeFileSync(join(dir, "hervorhebung.yml"), body, "utf8");
    return dir;
  }

  it("reads the instance file and does not invent the numbers", () => {
    const dir = instance(yml);
    expect(loadHervorhebung(dir)).toEqual({
      plaetze: 7,
      zyklusStunden: 24,
      intervallMinMinuten: 15,
      tippLaufzeitTage: 3,
      aktivitaetVorlaufTage: 14,
      auswahl: "reihum",
    });
  });

  it("throws when hervorhebung.yml is missing", () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-herv-miss-"));
    dirs.push(dir);
    expect(() => loadHervorhebung(dir)).toThrow(/hervorhebung\.yml/);
  });

  it("throws when auswahl is not reihum", () => {
    const dir = instance(yml.replace("reihum", "zufall"));
    expect(() => loadHervorhebung(dir)).toThrow(/reihum/);
  });

  it("rereads the file after the cache reset", () => {
    const dir = instance(yml);
    expect(loadHervorhebung(dir).plaetze).toBe(7);
    writeFileSync(
      join(dir, "hervorhebung.yml"),
      yml.replace("plaetze: 7", "plaetze: 3"),
      "utf8",
    );
    expect(loadHervorhebung(dir).plaetze).toBe(7);
    resetHervorhebungCache();
    expect(loadHervorhebung(dir).plaetze).toBe(3);
  });
});

const quartiere: QuartierDef[] = [
  { name: "Hard", slug: "hard", kreis: 4 },
  { name: "Escher Wyss", slug: "escher-wyss", kreis: 5 },
];

const config7: HervorhebungConfig = {
  plaetze: 7,
  zyklusStunden: 24,
  intervallMinMinuten: 15,
  tippLaufzeitTage: 3,
  aktivitaetVorlaufTage: 14,
  auswahl: "reihum",
};

const now = new Date("2026-09-24T18:00:00+02:00");
const buildInstant = new Date("2026-09-24T08:00:00.000Z");

function place(
  slug: string,
  quartier: string | null = "Hard",
  source = "test",
): JoinedEntity {
  return {
    id: `tp_${slug}`,
    external_id: slug,
    source,
    last_seen: null,
    first_seen: "2026-01-01T00:00:00+01:00",
    entitaet: "treffpunkt",
    slug,
    titel: { de: slug },
    bilder: [{ bild_url: `/bilder/${slug}.jpg`, bild_herkunft: "eigen" }],
    ...(quartier === null ? {} : { quartier }),
  } as JoinedEntity;
}

function activity(
  slug: string,
  start: string,
  extra: Record<string, unknown> = {},
): JoinedEntity {
  return {
    id: `ak_${slug}`,
    external_id: slug,
    source: "test",
    last_seen: null,
    first_seen: "2026-01-01T00:00:00+01:00",
    entitaet: "aktivitaet",
    slug,
    titel: { de: slug },
    quartier: "Hard",
    start,
    ...extra,
  } as JoinedEntity;
}

function withImage(entity: JoinedEntity): JoinedEntity {
  entity.bilder = [
    {
      bild_url: `/bilder/${String(entity.slug)}.jpg`,
      bild_herkunft: "eigen",
    },
  ];
  return entity;
}

function slugsOf(
  entities: JoinedEntity[],
  scope: "stadt" | number,
  cfg: HervorhebungConfig = config7,
  quellenAktiv: QuellenAktivSnapshot | null = null,
  clock: Date = now,
): string[] {
  return selectHighlights({
    entities,
    quartiere,
    scope,
    now: clock,
    buildInstant,
    config: cfg,
    quellenAktiv,
  }).map((entity) => String(entity.slug));
}

function ranked(
  slugs: string[],
  scope: "stadt" | number,
  clock: Date,
): string[] {
  const window = highlightWindow(clock, config7.zyklusStunden);
  return [...slugs]
    .sort((left, right) => {
      const diff =
        highlightRank(buildInstant, scope, left, window) -
        highlightRank(buildInstant, scope, right, window);
      return diff !== 0 ? diff : left.localeCompare(right);
    })
    .slice(0, config7.plaetze);
}

describe("selectHighlights", () => {
  const many = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"];

  it("keeps at most plaetze from the instance config", () => {
    const entities = many.map((slug) => place(slug));
    expect(slugsOf(entities, "stadt")).toHaveLength(7);
    expect(slugsOf(entities, "stadt", { ...config7, plaetze: 3 })).toHaveLength(
      3,
    );
  });

  it("repeats the same banner for the same page and frozen clock", () => {
    const entities = many.map((slug) => place(slug));
    const laterSameWindow = new Date(now.getTime() + 3_600_000);
    expect(slugsOf(entities, "stadt")).toEqual(slugsOf(entities, "stadt"));
    expect(slugsOf(entities, "stadt", config7, null, laterSameWindow)).toEqual(
      slugsOf(entities, "stadt"),
    );
  });

  it("steps the window with the cycle and ranks with the sample hash", () => {
    const entities = many.map((slug) => place(slug));
    const nextCycle = new Date(now.getTime() + 24 * 3_600_000);
    expect(highlightWindow(now, 24)).toBe(
      highlightWindow(new Date(now.getTime() + 3_600_000), 24),
    );
    expect(highlightWindow(now, 24)).not.toBe(highlightWindow(nextCycle, 24));
    expect(slugsOf(entities, "stadt")).toEqual(ranked(many, "stadt", now));
    expect(slugsOf(entities, 4)).toEqual(ranked(many, 4, now));
    expect(slugsOf(entities, "stadt", config7, null, nextCycle)).toEqual(
      ranked(many, "stadt", nextCycle),
    );
    const first = ranked(many, "stadt", now).join();
    let changedAt: Date | null = null;
    for (let step = 1; step <= 48; step += 1) {
      const clock = new Date(now.getTime() + step * 24 * 3_600_000);
      if (ranked(many, "stadt", clock).join() !== first) {
        changedAt = clock;
        break;
      }
    }
    expect(changedAt).not.toBeNull();
    if (changedAt !== null) {
      expect(slugsOf(entities, "stadt", config7, null, changedAt)).toEqual(
        ranked(many, "stadt", changedAt),
      );
    }
  });

  it("ignores tip runtime and the minimum interval while there is no waiting list", () => {
    const entities = many.map((slug) => place(slug));
    expect(
      slugsOf(entities, "stadt", {
        ...config7,
        intervallMinMinuten: 15,
        tippLaufzeitTage: 3,
      }),
    ).toEqual(
      slugsOf(entities, "stadt", {
        ...config7,
        intervallMinMinuten: 90,
        tippLaufzeitTage: 9,
      }),
    );
  });

  it("drops an inactive source and anything not in the published list", () => {
    const snapshot: QuellenAktivSnapshot = {
      instance: "test",
      quellen: { ruhend: false },
    };
    const picked = slugsOf(
      [place("sichtbar"), place("ruhend", "Hard", "ruhend")],
      "stadt",
      config7,
      snapshot,
    );
    expect(picked).toEqual(["sichtbar"]);
    expect(picked).not.toContain("nie-publiziert");
  });

  it("drops past activities and one-off dates outside the lead", () => {
    const entities = [
      activity("vergangen", "2026-09-20T10:00:00+02:00", {
        ende: "2026-09-20T12:00:00+02:00",
      }),
      withImage(activity("im-vorlauf", "2026-09-25T10:00:00+02:00")),
      activity("zu-spaet", "2026-10-20T10:00:00+02:00"),
    ];
    expect(slugsOf(entities, "stadt").sort()).toEqual(["im-vorlauf"]);
  });

  it("keeps a running recurrence whose next date is outside the lead", () => {
    const entities = [
      withImage(
        activity("reihe", "2026-10-20T10:00:00+02:00", {
          wiederholung: "FREQ=WEEKLY",
        }),
      ),
      activity("aus", "2026-08-01T10:00:00+02:00", {
        wiederholung: "FREQ=DAILY;UNTIL=20260815T000000Z",
      }),
    ];
    expect(slugsOf(entities, "stadt")).toEqual(["reihe"]);
  });

  it("shows an entry without a quartier only on the city page", () => {
    const entities = [place("ohne", null), place("hard")];
    expect(slugsOf(entities, "stadt").sort()).toEqual(["hard", "ohne"]);
    expect(slugsOf(entities, 4)).toEqual(["hard"]);
  });

  it("keeps a Kreis banner inside that Kreis", () => {
    const outsider = place("other", "Escher Wyss");
    outsider.kreis = 4;
    expect(slugsOf([outsider, place("hard")], 4)).toEqual(["hard"]);
  });

  it("skips organisations", () => {
    const org = place("org");
    org.entitaet = "organisation";
    org.id = "og_org";
    expect(slugsOf([org, place("hard")], "stadt")).toEqual(["hard"]);
  });
});

const kategorien: KategorieDef[] = [
  { key: "food", labelDe: "Essen", satzDe: "zum Essen" },
  { key: "meet", labelDe: "Treffen", satzDe: "zum Treffen" },
];

describe("highlightCards", () => {
  it("links the detail page and keeps the draw label as text", () => {
    const entity = place("park");
    entity.kategorien = ["meet", "food"];
    entity.beschreibung = { de: "Kurz" };
    delete entity.bilder;
    const [card] = highlightCards(
      [{ entity, label: ZUFALLSTREFFER }],
      kategorien,
      "/",
    );
    expect(ZUFALLSTREFFER).toBe("Zufallstreffer");
    expect(card).toMatchObject({
      id: "tp_park",
      href: "/de/treffpunkt/park/",
      title: "park",
      category: "Treffen",
      description: "Kurz",
      imageSrc: null,
      typeKey: "treffpunkt",
    });
  });

  it("shows a local photo, including a ressource photo, and skips a third-party URL", () => {
    const own = place("own");
    own.bilder = [{ bild_url: "/bilder/own.jpg", bild_herkunft: "eigen" }];
    const foreign = place("foreign");
    foreign.bilder = [
      { bild_url: "https://cdn.example/a.jpg", bild_herkunft: "quelle" },
    ];
    const script = place("script");
    script.bilder = [
      { bild_url: "javascript:alert(1)", bild_herkunft: "quelle" },
    ];
    const embedded = place("embedded");
    embedded.bilder = [
      { bild_url: "data:image/png;base64,xx", bild_herkunft: "quelle" },
    ];
    const protocolRelative = place("protocol");
    protocolRelative.bilder = [
      { bild_url: "//cdn.example/a.jpg", bild_herkunft: "quelle" },
    ];
    const withPassword = place("password");
    withPassword.bilder = [
      {
        bild_url: "https://user:pass@cdn.example/a.jpg",
        bild_herkunft: "quelle",
      },
    ];
    const host = place("ort");
    host.bilder = [{ bild_url: "/bilder/ort.jpg", bild_herkunft: "eigen" }];
    const hosted = activity("kurs", "2026-09-25T10:00:00+02:00", {
      treffpunkt_id: "tp_ort",
    });
    const room = place("kueche");
    room.entitaet = "ressource";
    room.id = "rs_kueche";
    room.bilder = [{ bild_url: "/bilder/kueche.jpg", bild_herkunft: "eigen" }];
    const cards = highlightCards(
      [
        own,
        foreign,
        hosted,
        host,
        room,
        script,
        embedded,
        protocolRelative,
        withPassword,
      ].map((entity) => ({
        entity,
        label: ZUFALLSTREFFER,
      })),
      kategorien,
      "/",
    );
    expect(cards.map((card) => card.imageSrc)).toEqual([
      "/bilder/own.jpg",
      null,
      null,
      "/bilder/ort.jpg",
      "/bilder/kueche.jpg",
      null,
      null,
      null,
      null,
    ]);
    const rebased = highlightCards(
      [own, foreign].map((entity) => ({ entity, label: ZUFALLSTREFFER })),
      kategorien,
      "/app/",
    );
    expect(rebased.map((card) => card.imageSrc)).toEqual([
      "/app/bilder/own.jpg",
      null,
    ]);
    expect(cards[4]?.href).toBe("/de/ressource/kueche/");
    expect(cards.map((card) => card.typeKey)).toEqual([
      "treffpunkt",
      "treffpunkt",
      "aktivitaet",
      "treffpunkt",
      "ressource",
      "treffpunkt",
      "treffpunkt",
      "treffpunkt",
      "treffpunkt",
    ]);
    expect(cards[2]?.href).toBe("/de/aktivitaet/kurs/");
  });

  it("caps the short description and omits an unknown category", () => {
    const entity = place("lang");
    entity.kategorien = ["unbekannt"];
    entity.beschreibung = { de: "a".repeat(200) };
    const [card] = highlightCards(
      [{ entity, label: ZUFALLSTREFFER }],
      kategorien,
      "/",
    );
    expect(card?.category).toBeNull();
    expect(card?.description?.endsWith("…")).toBe(true);
    expect([...(card?.description ?? "")].length).toBeLessThanOrEqual(160);
  });
});

describe("highlight scroller", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("steps one slide and stops at both ends", () => {
    expect(stepIndex(0, 1, 7)).toBe(1);
    expect(stepIndex(0, -1, 7)).toBe(0);
    expect(stepIndex(6, 1, 7)).toBe(6);
    expect(stepIndex(3, -1, 7)).toBe(2);
    expect(stepIndex(0, 1, 1)).toBe(0);
  });

  it("finds the slide nearest to the scroll position", () => {
    expect(nearestIndex([0, 100, 200], 0)).toBe(0);
    expect(nearestIndex([0, 100, 200], 140)).toBe(1);
    expect(nearestIndex([0, 100, 200], 260)).toBe(2);
  });

  it("scrolls instantly when motion is reduced", () => {
    expect(highlightScrollBehavior(true)).toBe("instant");
    expect(highlightScrollBehavior(false)).toBe("smooth");
  });

  it("shows the controls and names the first state", () => {
    const c = fakeCarousel(3);
    expect(c.controls.hidden).toBe(false);
    expect(c.counter.textContent).toBe("1");
    expect(c.prev.getAttribute("aria-disabled")).toBe("true");
    expect(c.prev.getAttribute("aria-label")).toBe("Vorherige Hervorhebung");
    expect(c.next.getAttribute("aria-disabled")).toBe("false");
    expect(c.next.getAttribute("aria-label")).toBe(
      "Nächste Hervorhebung: Slide 2",
    );
    expect(c.tabbable()).toEqual([true, false, false]);
  });

  it("steps forward on the next button and keeps a quick second press", () => {
    const c = fakeCarousel(3);
    c.next.click();
    expect(c.scrolls).toEqual([{ left: 400, behavior: "smooth" }]);
    expect(c.counter.textContent).toBe("2");
    expect(c.tabbable()).toEqual([false, true, false]);
    c.next.click();
    expect(c.scrolls.at(-1)).toEqual({ left: 800, behavior: "smooth" });
    expect(c.counter.textContent).toBe("3");
    expect(c.next.getAttribute("aria-disabled")).toBe("true");
    expect(c.next.getAttribute("aria-label")).toBe("Nächste Hervorhebung");
    expect(c.prev.getAttribute("aria-label")).toBe(
      "Vorherige Hervorhebung: Slide 2",
    );
  });

  it("does nothing on a disabled end", () => {
    const c = fakeCarousel(3);
    c.prev.click();
    expect(c.scrolls).toEqual([]);
    expect(c.counter.textContent).toBe("1");
  });

  it("follows a swipe", () => {
    const c = fakeCarousel(4);
    c.swipeTo(1180);
    expect(c.counter.textContent).toBe("4");
    expect(c.tabbable()).toEqual([false, false, false, true]);
    expect(c.next.getAttribute("aria-disabled")).toBe("true");
  });

  it("steps on the arrow keys and leaves modified keys alone", () => {
    const c = fakeCarousel(3, true);
    expect(c.key("ArrowRight").prevented).toBe(true);
    expect(c.scrolls).toEqual([{ left: 400, behavior: "instant" }]);
    expect(c.key("ArrowLeft", { altKey: true }).prevented).toBe(false);
    expect(c.key("Tab").prevented).toBe(false);
    expect(c.scrolls).toHaveLength(1);
  });

  it("moves focus to the incoming slide when a key is pressed on a link", () => {
    const c = fakeCarousel(3);
    c.focusLink(0);
    c.key("ArrowRight");
    expect(c.focused()).toBe(1);
    expect(c.focusCalls).toEqual([{ preventScroll: true }]);
    c.key("ArrowLeft");
    expect(c.focused()).toBe(0);
  });

  it("moves focus off a slide that a swipe takes out of view", () => {
    const c = fakeCarousel(3);
    c.focusLink(0);
    c.swipeTo(800);
    expect(c.focused()).toBe(2);
    expect(c.focusCalls).toEqual([{ preventScroll: true }]);
  });

  it("leaves focus on a step button", () => {
    const c = fakeCarousel(3);
    c.focusOn(c.next);
    c.next.click();
    expect(c.focusCalls).toEqual([]);
  });

  it("never moves by itself", () => {
    vi.useFakeTimers();
    const c = fakeCarousel(5);
    vi.advanceTimersByTime(60_000);
    expect(c.scrolls).toEqual([]);
    expect(c.counter.textContent).toBe("1");
  });

  it("leaves a single slide alone", () => {
    const c = fakeCarousel(1);
    expect(c.controls.hidden).toBe(true);
    expect(c.tabbable()).toEqual([true]);
  });
});

type Listener = (event: FakeEvent) => void;
type FakeEvent = {
  key?: string;
  altKey?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  preventDefault: () => void;
};

class FakeNode {
  attrs = new Map<string, string>();
  listeners = new Map<string, Listener[]>();
  textContent = "";
  hidden = false;
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value);
  }
  getAttribute(name: string) {
    return this.attrs.get(name) ?? null;
  }
  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  fire(type: string, init: Partial<FakeEvent> = {}) {
    let prevented = false;
    const event: FakeEvent = {
      ...init,
      preventDefault() {
        prevented = true;
      },
    };
    for (const listener of this.listeners.get(type) ?? []) {
      listener(event);
    }
    return { prevented };
  }
  click() {
    this.fire("click");
  }
}

function fakeCarousel(count: number, reducedMotion = false) {
  const width = 400;
  const scrolls: ScrollToOptions[] = [];
  const track = Object.assign(new FakeNode(), {
    scrollLeft: 0,
    clientWidth: width,
    getBoundingClientRect: () => ({ left: 0 }),
    scrollTo(options: ScrollToOptions) {
      scrolls.push(options);
    },
  });
  const doc: { activeElement: unknown; defaultView: unknown } = {
    activeElement: null,
    defaultView: {
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: number) => clearTimeout(id),
    },
  };
  const focusCalls: (FocusOptions | undefined)[] = [];
  const links = Array.from({ length: count }, () =>
    Object.assign(new FakeNode(), {
      removeAttribute(this: FakeNode, name: string) {
        this.attrs.delete(name);
      },
      focus(this: FakeNode, options?: FocusOptions) {
        focusCalls.push(options);
        doc.activeElement = this;
      },
    }),
  );
  const items = Array.from({ length: count }, (_, i) =>
    Object.assign(new FakeNode(), {
      getBoundingClientRect: () => ({ left: i * width - track.scrollLeft }),
      contains: (node: unknown) => node === links[i],
      querySelector: (selector: string) => {
        if (selector === ".highlight-title") {
          return { textContent: ` Slide ${i + 1} ` };
        }
        return selector === "a" ? links[i] : null;
      },
    }),
  );
  const controls = new FakeNode();
  controls.hidden = true;
  const prev = new FakeNode();
  const next = new FakeNode();
  const counter = new FakeNode();
  counter.textContent = "1";
  const single: Record<string, FakeNode> = {
    ".highlight-track": track,
    "[data-highlight-controls]": controls,
    "[data-highlight-prev]": prev,
    "[data-highlight-next]": next,
    "[data-highlight-current]": counter,
  };
  const root = Object.assign(new FakeNode(), {
    ownerDocument: doc,
    querySelector: (selector: string) => single[selector] ?? null,
    querySelectorAll: (selector: string) =>
      selector === "[data-highlight-item]" ? items : [],
  });
  mountHighlightScroller(root as unknown as Element, reducedMotion);
  return {
    controls,
    prev,
    next,
    counter,
    scrolls,
    focusCalls,
    tabbable: () => links.map((link) => link.getAttribute("tabindex") !== "-1"),
    focusLink(index: number) {
      doc.activeElement = links[index];
    },
    focusOn(node: FakeNode) {
      doc.activeElement = node;
    },
    focused: () => links.indexOf(doc.activeElement as (typeof links)[number]),
    swipeTo(left: number) {
      track.scrollLeft = left;
      track.fire("scroll");
    },
    key: (key: string, init: Partial<FakeEvent> = {}) =>
      root.fire("keydown", { key, ...init }),
  };
}

const bannerCards: HighlightCard[] = [
  {
    id: "tp_a",
    href: "/de/treffpunkt/a/",
    title: "Alpha",
    category: "Treffen",
    description: "Kurz",
    imageSrc: "/bilder/a.jpg",
    typeKey: "treffpunkt",
    label: ZUFALLSTREFFER,
  },
  {
    id: "ak_b",
    href: "/de/aktivitaet/b/",
    title: "Beta",
    category: null,
    description: null,
    imageSrc: null,
    typeKey: "aktivitaet",
    label: ZUFALLSTREFFER,
  },
];

describe("HighlightBanner", () => {
  let renderBanner: (cards: HighlightCard[]) => Promise<string>;
  let closeServer: (() => Promise<void>) | null = null;

  beforeAll(async () => {
    const { getViteConfig } = await import("astro/config");
    const { experimental_AstroContainer: AstroContainer } = await import(
      "astro/container"
    );
    const { createServer } = await import("vite");
    const viteConfig = await getViteConfig(
      {},
      { configFile: false, root: webRoot, srcDir: "./src" },
    )({ mode: "test", command: "serve" });
    const server = await createServer(viteConfig);
    await server.pluginContainer.buildStart({});
    const component = (
      await server.ssrLoadModule("/src/components/HighlightBanner.astro")
    ).default;
    const container = await AstroContainer.create();
    renderBanner = (cards) =>
      container.renderToString(component, { props: { cards } });
    closeServer = () => server.close();
  });

  afterAll(async () => {
    await closeServer?.();
  });

  it("lists every entry as a detail link with a text label", async () => {
    const html = await renderBanner(bannerCards);
    expect(html).toContain('href="/de/treffpunkt/a/"');
    expect(html).toContain('href="/de/aktivitaet/b/"');
    expect(html).toContain("Zufallstreffer");
    expect(html).toContain("Treffen");
    expect(html).toContain("Alpha");
    expect(html).toContain("Kurz");
    expect(html).toContain("Mehr anzeigen");
    expect(html).toContain('aria-label="Mehr zu Alpha"');
    expect(html).toContain('aria-label="Mehr zu Beta"');
    expect(html).toContain('src="/bilder/a.jpg"');
    expect(html).toContain('width="300"');
    expect(html).toContain('height="200"');
    expect(html).toContain('loading="eager"');
    expect(html).not.toContain('loading="lazy"');
    expect(html).not.toContain("Zurück");
    expect(html).not.toContain("Weiter");
    expect(html).not.toContain("highlight-tint");
    expect(html).not.toContain("data-highlight-clone");
    expect(html).not.toMatch(/<li\b[^>]*\baria-hidden=/);
    expect(html).toContain('aria-label="Vorherige Hervorhebung"');
    expect(html).toContain('aria-label="Nächste Hervorhebung"');
    expect(html).toMatch(/<div class="highlight-controls"[^>]*\bhidden\b/);
    expect(html).toMatch(/<b data-highlight-current[^>]*>1<\/b> \/ 2/);
    expect(html).toContain('aria-roledescription="Karussell"');
    expect(html).not.toContain("Pause");
    expect(html).not.toContain("highlight-dot");
    expect(html).not.toContain("highlight-play");
    expect(html).not.toContain("1 von");
    expect(html).toContain('data-type="treffpunkt"');
    expect(html).toContain('data-type="aktivitaet"');
    expect(html).toContain('class="highlight-chip"');
    expect(html).toContain("highlight-content");
    expect(html.match(/<img\b/g)).toHaveLength(1);
    expect(html).not.toMatch(/<h2\b/);
    expect(html).toContain('aria-label="Hervorhebungen"');
    expect(html).toMatch(
      /<script\b[^>]*\btype="module"[^>]*\bsrc="[^"]*HighlightBanner\.astro[^"]*"/,
    );
    expect(html.match(/data-highlight-item/g)).toHaveLength(2);
  });

  it("lazy-loads images after the first slide", async () => {
    const html = await renderBanner([
      bannerCards[0],
      {
        ...bannerCards[0],
        id: "tp_c",
        href: "/de/treffpunkt/c/",
        title: "Gamma",
        imageSrc: "/bilder/c.jpg",
      },
    ]);
    expect(html).toMatch(/src="\/bilder\/a\.jpg"[^>]*loading="eager"/);
    expect(html).toMatch(/src="\/bilder\/c\.jpg"[^>]*loading="lazy"/);
  });

  it("leaves a single slide without controls or script", async () => {
    const html = await renderBanner([bannerCards[0]]);
    expect(html).not.toContain("highlight-controls");
    expect(html).not.toContain("aria-roledescription");
    expect(html).not.toMatch(/<script\b/);
  });

  it("prints Tipp on a tipped card and not the draw label", async () => {
    const html = await renderBanner([{ ...bannerCards[0], label: "Tipp" }]);
    expect(html).toContain("Tipp");
    expect(html).not.toContain("Zufallstreffer");
  });

  it("renders no section when there is nothing to show", async () => {
    const html = await renderBanner([]);
    expect(html).not.toContain("data-highlight");
    expect(html).not.toContain("<section");
  });
});

describe("highlight carousel css", () => {
  const sheet = () =>
    readFileSync(join(webRoot, "src/styles/highlight.css"), "utf8");

  it("keeps the focus indicator at 3:1 on paper", () => {
    const focus = sheet().match(
      /\.highlight-track:focus-visible,\s*\.highlight-more:focus-visible,\s*\.highlight-step:focus-visible\s*\{[^}]*\}/,
    )?.[0];
    expect(focus).toBeDefined();
    expect(focus).toContain("box-shadow: 0 0 0 3px var(--color-ink");
    expect(focus).toContain("outline: 3px solid var(--color-paper");

    expect(contrastRatio("#000000", "#FFFFFF")).toBeGreaterThanOrEqual(
      FOCUS_MIN_RATIO,
    );
  });

  it("frames the step pair as ink squares that hover to primary", () => {
    const css = sheet();
    expect(css).toMatch(
      /\.highlight-steps\s*\{[^}]*border:\s*2px solid var\(--color-ink/,
    );
    expect(css).toMatch(
      /\.highlight-step\s*\{[^}]*color:\s*var\(--color-ink[^}]*height:\s*2\.75rem[^}]*width:\s*2\.75rem/,
    );
    expect(css).toMatch(
      /\.highlight-step:not\(\[aria-disabled="true"\]\):hover\s*\{[^}]*background:\s*var\(--color-primary/,
    );
    expect(css).toMatch(
      /\.highlight-step\[aria-disabled="true"\]\s*\{[^}]*color:\s*var\(--color-muted/,
    );
    expect(css).toMatch(
      /\.highlight-controls\[hidden\]\s*\{[^}]*display:\s*none/,
    );
    expect(css).not.toContain("border-radius");
    expect(css).not.toContain("highlight-play");
    expect(css).not.toContain("highlight-dot");
    expect(css).not.toContain("highlight-nav");
  });

  it("gives the current slide the full width at half of 16:9", () => {
    const css = sheet();
    const item = css.match(/\.highlight-item\s*\{[^}]*\}/)?.[0];
    expect(item).toBeDefined();
    expect(item).toContain("flex: 0 0 100%");
    expect(item).toContain("aspect-ratio: 32 / 9");
    expect(item).toContain("min-height: 11rem");
    expect(css.match(/^\.highlight\s*\{[^}]*\}/)?.[0]).not.toContain("border");
    expect(css).toContain("grid-template-columns: 1fr 1fr");
    expect(css).toContain("padding-inline: 2.5rem");
    expect(css).not.toContain("100vw");
    expect(css).toMatch(/min-width:\s*40rem[\s\S]*font-size:\s*2rem/);
  });

  it("keeps the centre copy in a text column", () => {
    const css = sheet();
    expect(css).toMatch(
      /\.highlight-content\s*\{[^}]*align-items:\s*flex-start;/,
    );
    expect(css).toMatch(/\.highlight-content\s*\{[^}]*text-align:\s*start;/);
  });
});

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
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
import { FOCUS_MIN_RATIO, uiOnFill } from "../src/lib/theme/hex";
import type { JoinedEntity } from "../src/lib/types";
import {
  domIndexForReal,
  HIGHLIGHT_ADVANCE_MS,
  highlightScrollBehavior,
  highlightSide,
  mountHighlightScroller,
  realIndexFromDom,
  stepIndex,
  timerRuns,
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
  { key: "food", labelDe: "Essen" },
  { key: "meet", labelDe: "Treffen" },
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
  it("wraps one step and stays put for a single slide", () => {
    expect(stepIndex(0, -1, 7)).toBe(6);
    expect(stepIndex(6, 1, 7)).toBe(0);
    expect(stepIndex(0, 1, 7)).toBe(1);
    expect(stepIndex(0, 1, 1)).toBe(0);
    expect(stepIndex(0, -1, 1)).toBe(0);
    expect(stepIndex(3, 1, 0)).toBe(0);
  });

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
    expect(timerRuns({ ...running, paused: true })).toBe(false);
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

  it("scrolls instantly when motion is reduced", () => {
    expect(highlightScrollBehavior(true)).toBe("instant");
    expect(highlightScrollBehavior(false)).toBe("smooth");
  });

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
    let pageScroll = 0;
    let scrollLeft = 0;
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
          pageScroll += 1;
          scrolled.push(this.real);
        },
        cloneNode() {
          const copy = makeItem(this.real, this.link.href);
          copy.setAttribute("data-highlight-clone", "");
          return copy;
        },
        getBoundingClientRect() {
          const index = kids.indexOf(this);
          return { left: index * 200 - scrollLeft, width: 200 };
        },
      };
      return item;
    }
    const items = [0, 1, 2].map((real) => makeItem(real, `/de/x/${real}/`));
    const kids = [...items];
    const track = {
      clientWidth: 300,
      scrollWidth: 1000,
      get scrollLeft() {
        return scrollLeft;
      },
      set scrollLeft(value: number) {
        scrollLeft = value;
      },
      scrollTo(options: { left?: number }) {
        scrollLeft = options.left ?? 0;
      },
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
    const listeners = new Map<
      string,
      Array<
        (event: {
          key?: string;
          target?: unknown;
          preventDefault: () => void;
        }) => void
      >
    >();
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
      addEventListener(
        type: string,
        listener: (event: {
          key?: string;
          target?: unknown;
          preventDefault: () => void;
        }) => void,
      ) {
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
    expect(pageScroll).toBe(0);
    expect(scrolled).toEqual([]);
    expect(scrollLeft).toBe(350);
    const centred = kids.find((item) =>
      item.hasAttribute("data-highlight-centered"),
    );
    expect(centred).toBe(kids[2]);

    prevented = false;
    const centerClick = {
      target: centred,
      preventDefault() {
        prevented = true;
      },
    };
    for (const listener of listeners.get("click") ?? []) {
      listener(centerClick);
    }
    expect(prevented).toBe(false);
  });

  it("scrolls a wrap onto the adjacent clone and ignores early scroll events", () => {
    const timeouts: Array<{ ms: number; fn: () => void }> = [];
    const view = {
      onscrollend: null,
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
    let visible = 1;
    let pageScroll = 0;
    const scrolled: Array<{ real: number; clone: boolean }> = [];
    function makeItem(real: number, href: string) {
      const item = {
        real,
        attrs: new Map<string, string>(),
        link: {
          href,
          setAttribute() {},
          removeAttribute(name: string) {
            if (name === "href") {
              this.href = "";
            }
          },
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
        querySelector(selector: string) {
          return selector === "a" ? this.link : null;
        },
        scrollIntoView() {
          pageScroll += 1;
        },
        cloneNode() {
          const copy = makeItem(this.real, this.link.href);
          copy.setAttribute("data-highlight-clone", "");
          return copy;
        },
        getBoundingClientRect() {
          const index = kids.indexOf(this);
          return { left: (index - visible) * 100, width: 100 };
        },
      };
      return item;
    }
    const items = [0, 1, 2].map((real) => makeItem(real, `/de/x/${real}/`));
    const kids = [...items];
    const scrollListeners: Array<() => void> = [];
    const record = (left: number) => {
      const index = Math.round(left / 100);
      const item = kids[index];
      if (item === undefined) {
        return;
      }
      scrolled.push({
        real: item.real,
        clone: item.hasAttribute("data-highlight-clone"),
      });
    };
    const track = {
      clientWidth: 100,
      scrollWidth: 1000,
      get scrollLeft() {
        return visible * 100;
      },
      set scrollLeft(value: number) {
        record(value);
      },
      scrollTo(options: { left?: number }) {
        record(options.left ?? 0);
      },
      ownerDocument: { defaultView: view },
      insertBefore(node: (typeof items)[0], before: (typeof items)[0]) {
        kids.splice(kids.indexOf(before), 0, node);
      },
      append(node: (typeof items)[0]) {
        kids.push(node);
      },
      getBoundingClientRect() {
        return { left: 0, width: 100 };
      },
      addEventListener(type: string, listener: () => void) {
        if (type === "scroll") {
          scrollListeners.push(listener);
        }
      },
    };
    const listeners = new Map<
      string,
      Array<(event: { key?: string; preventDefault: () => void }) => void>
    >();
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
      addEventListener(
        type: string,
        listener: (event: { key?: string; preventDefault: () => void }) => void,
      ) {
        const list = listeners.get(type) ?? [];
        list.push(listener);
        listeners.set(type, list);
      },
      contains() {
        return true;
      },
    };
    const centred = () =>
      kids.findIndex((item) => item.hasAttribute("data-highlight-centered"));
    const fireScroll = () => {
      for (const listener of scrollListeners) {
        listener();
      }
    };
    const press = (key: "ArrowLeft" | "ArrowRight") => {
      for (const listener of listeners.get("keydown") ?? []) {
        listener({
          key,
          preventDefault() {},
        });
      }
    };

    mountHighlightScroller(root as unknown as ParentNode, false);

    expect(centred()).toBe(1);
    expect(timeouts.map((entry) => entry.ms)).toEqual([4000]);

    press("ArrowLeft");
    expect(scrolled.at(-1)).toEqual({ real: 2, clone: true });
    expect(centred()).toBe(3);
    expect(timeouts).toEqual([]);

    fireScroll();
    expect(centred()).toBe(3);
    expect(timeouts).toEqual([]);

    visible = 0;
    fireScroll();
    expect(scrolled.at(-1)).toEqual({ real: 2, clone: false });
    expect(centred()).toBe(3);
    expect(timeouts).toEqual([]);

    visible = 3;
    fireScroll();
    expect(centred()).toBe(3);
    expect(timeouts.map((entry) => entry.ms)).toEqual([4000]);

    press("ArrowRight");
    expect(scrolled.at(-1)).toEqual({ real: 0, clone: true });
    expect(centred()).toBe(1);
    expect(timeouts).toEqual([]);

    fireScroll();
    expect(centred()).toBe(1);
    expect(timeouts).toEqual([]);

    visible = 4;
    fireScroll();
    expect(scrolled.at(-1)).toEqual({ real: 0, clone: false });
    expect(centred()).toBe(1);
    expect(timeouts).toEqual([]);

    visible = 1;
    fireScroll();
    expect(centred()).toBe(1);
    expect(timeouts.map((entry) => entry.ms)).toEqual([4000]);
    expect(pageScroll).toBe(0);
  });

  it("ignores a layout settle while the track has no width", () => {
    let onLayout: (() => void) | undefined;
    const view = {
      setTimeout() {
        return 1;
      },
      clearTimeout() {},
      addEventListener(type: string, listener: () => void) {
        if (type === "resize") {
          onLayout = listener;
        }
      },
      ResizeObserver: class {
        constructor(callback: () => void) {
          onLayout = callback;
        }
        observe() {}
      },
    };
    const scrolled: Array<{ real: number; clone: boolean }> = [];
    function makeItem(real: number) {
      const item = {
        real,
        attrs: new Map<string, string>(),
        link: {
          href: `/de/x/${real}/`,
          setAttribute() {},
          removeAttribute(name: string) {
            if (name === "href") {
              this.href = "";
            }
          },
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
        querySelector(selector: string) {
          return selector === "a" ? this.link : null;
        },
        scrollIntoView() {
          scrolled.push({
            real: this.real,
            clone: this.hasAttribute("data-highlight-clone"),
          });
        },
        cloneNode() {
          const copy = makeItem(this.real);
          copy.setAttribute("data-highlight-clone", "");
          return copy;
        },
        getBoundingClientRect() {
          return { left: 0, width: 0 };
        },
      };
      return item;
    }
    const items = [0, 1].map((real) => makeItem(real));
    const kids = [...items];
    const track = {
      clientWidth: 0,
      scrollWidth: 0,
      scrollLeft: 0,
      ownerDocument: { defaultView: view },
      insertBefore(node: (typeof items)[0], before: (typeof items)[0]) {
        kids.splice(kids.indexOf(before), 0, node);
      },
      append(node: (typeof items)[0]) {
        kids.push(node);
      },
      getBoundingClientRect() {
        return { left: 0, width: 0 };
      },
      addEventListener() {},
    };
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
      addEventListener() {},
      contains() {
        return false;
      },
    };

    mountHighlightScroller(root as unknown as ParentNode, false);
    expect(onLayout).toEqual(expect.any(Function));
    onLayout?.();

    expect(
      scrolled.some((entry) => entry.real === 1 && entry.clone === false),
    ).toBe(false);
    expect(kids[1]?.hasAttribute("data-highlight-centered")).toBe(true);
    expect(kids[1]?.hasAttribute("data-highlight-clone")).toBe(false);
  });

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

  it("adopts the visible slide when a programmatic scroll ends elsewhere", () => {
    const carousel = mountCarousel({ scrollEnd: true });
    carousel.press("ArrowRight");
    expect(carousel.centred()).toBe(2);
    carousel.fireScroll();
    carousel.visible = 3;
    carousel.fireScroll();
    expect(carousel.centred()).toBe(2);
    expect(carousel.timeouts.some((entry) => entry.ms === 4000)).toBe(false);

    carousel.fireScrollEnd();

    expect(carousel.centred()).toBe(3);
    const advance = carousel.timeouts.find((entry) => entry.ms === 4000);
    expect(advance).toBeDefined();
    advance?.fn();
    expect(carousel.scrolled.at(-1)).toEqual({ real: 0, clone: true });
    expect(carousel.centred()).toBe(1);
  });

  it("jumps to the real slide when an abandoned scroll ends on a clone", () => {
    const carousel = mountCarousel({ scrollEnd: true });
    carousel.press("ArrowRight");
    carousel.fireScroll();
    carousel.visible = 0;
    carousel.fireScroll();
    expect(carousel.centred()).toBe(2);
    expect(carousel.timeouts.some((entry) => entry.ms === 4000)).toBe(false);

    carousel.fireScrollEnd();

    expect(carousel.scrolled.at(-1)).toEqual({ real: 2, clone: false });
    expect(carousel.centred()).toBe(2);
    expect(carousel.timeouts.some((entry) => entry.ms === 4000)).toBe(false);

    carousel.visible = 3;
    carousel.fireScroll();
    expect(carousel.centred()).toBe(3);
    expect(carousel.timeouts.some((entry) => entry.ms === 4000)).toBe(true);
  });

  it("jumps off the leading clone when an arrow already requested that real slide", () => {
    const carousel = mountCarousel({ scrollEnd: true });
    carousel.fireScroll();
    carousel.press("ArrowRight");
    carousel.visible = 2;
    carousel.fireScroll();
    expect(carousel.centred()).toBe(2);

    carousel.press("ArrowRight");
    expect(carousel.centred()).toBe(3);
    const before = carousel.scrolled.length;
    carousel.visible = 0;
    carousel.fireScroll();
    carousel.fireScrollEnd();

    expect(carousel.scrolled.slice(before)).toEqual([
      { real: 2, clone: false },
    ]);
    expect(carousel.centred()).toBe(3);
    expect(carousel.timeouts.some((entry) => entry.ms === 4000)).toBe(false);

    carousel.visible = 3;
    carousel.fireScroll();
    expect(carousel.centred()).toBe(3);
    expect(carousel.timeouts.some((entry) => entry.ms === 4000)).toBe(true);
  });

  it("jumps off the trailing clone when an arrow already requested that real slide", () => {
    const carousel = mountCarousel({ scrollEnd: true });
    carousel.fireScroll();
    carousel.press("ArrowRight");
    carousel.visible = 2;
    carousel.fireScroll();
    carousel.press("ArrowLeft");
    expect(carousel.centred()).toBe(1);
    const before = carousel.scrolled.length;
    carousel.visible = 4;
    carousel.fireScroll();
    carousel.fireScrollEnd();

    expect(carousel.scrolled.slice(before)).toEqual([
      { real: 0, clone: false },
    ]);
    expect(carousel.centred()).toBe(1);
    expect(carousel.timeouts.some((entry) => entry.ms === 4000)).toBe(false);
  });

  it("does not arm when scrollend still shows the wrap clone", () => {
    const carousel = mountCarousel({ scrollEnd: true });
    carousel.press("ArrowLeft");
    expect(carousel.centred()).toBe(3);
    carousel.fireScroll();
    carousel.visible = 0;
    carousel.fireScroll();
    expect(carousel.scrolled.at(-1)).toEqual({ real: 2, clone: false });
    expect(carousel.timeouts.some((entry) => entry.ms === 4000)).toBe(false);

    carousel.fireScrollEnd();

    expect(carousel.centred()).toBe(3);
    expect(carousel.timeouts.some((entry) => entry.ms === 4000)).toBe(false);
  });

  it("adopts the visible slide after a short pause when scrollend is missing", () => {
    const carousel = mountCarousel({ scrollEnd: false });
    carousel.press("ArrowRight");
    carousel.fireScroll();
    carousel.visible = 3;
    carousel.fireScroll();
    expect(carousel.centred()).toBe(2);

    const fallback = carousel.timeouts.find((entry) => entry.ms < 4000);
    expect(fallback).toBeDefined();
    fallback?.fn();

    expect(carousel.centred()).toBe(3);
    expect(carousel.timeouts.some((entry) => entry.ms === 4000)).toBe(true);
  });

  it("scrolls to the first real slide when width arrives at the leading clone", () => {
    const carousel = mountCarousel({ scrollEnd: true, width: 0, visible: 0 });
    carousel.settleLayout();
    const before = carousel.scrolled.length;

    carousel.width = 100;
    carousel.settleLayout();

    expect(carousel.scrolled.slice(before)).toEqual([
      { real: 0, clone: false },
    ]);
    expect(carousel.centred()).toBe(1);
  });

  it("keeps the first placement when that scroll lands in the same turn", () => {
    const carousel = mountCarousel({
      scrollEnd: true,
      width: 0,
      visible: 0,
      reenter: true,
    });
    carousel.width = 100;
    carousel.settleLayout();
    carousel.visible = 2;
    carousel.fireScroll();

    expect(carousel.centred()).toBe(2);
  });

  it("follows a later snap after the first real slide has been placed", () => {
    const carousel = mountCarousel({ scrollEnd: true, width: 0, visible: 0 });
    carousel.width = 100;
    carousel.settleLayout();
    carousel.visible = 1;
    carousel.fireScroll();

    carousel.visible = 2;
    carousel.fireScroll();

    expect(carousel.centred()).toBe(2);
  });

  it("moves focus from a clone to the centred link", () => {
    const carousel = mountCarousel({ scrollEnd: true });
    const clone = carousel.kids[0];
    expect(clone).toBeDefined();
    carousel.focused = clone?.link ?? null;
    let prevented = false;
    carousel.click(clone?.link, () => {
      prevented = true;
    });

    expect(prevented).toBe(true);
    expect(clone?.hasAttribute("aria-hidden")).toBe(true);
    expect(carousel.focused).toBe(carousel.kids[3]?.link);
    expect(carousel.focused).not.toBe(clone?.link);
  });

  it("moves focus to the track when the centred link cannot take focus", () => {
    const carousel = mountCarousel({ scrollEnd: true, linkFocus: false });
    const clone = carousel.kids[0];
    carousel.focused = clone?.link ?? null;
    carousel.click(clone?.link, () => {});

    expect(carousel.focused).toBe(carousel.track);
  });

  it("snaps a reduced-motion scroll onto the nearest slide", () => {
    const carousel = mountReducedCarousel();
    carousel.scrollLeft = 140;
    carousel.fire("scroll");

    expect(carousel.scrollLeft).toBe(100);
    expect(carousel.centred()).toBe(1);

    carousel.fire("wheel");
    carousel.scrollLeft = 240;
    carousel.fire("scroll");
    expect(carousel.scrollLeft).toBe(200);
  });

  it("leaves a reduced-motion drag on the finger until the pointer is up", () => {
    const carousel = mountReducedCarousel();
    carousel.fire("pointerdown");
    carousel.scrollLeft = 140;
    carousel.fire("scroll");
    expect(carousel.scrollLeft).toBe(140);

    carousel.fire("pointerup");
    expect(carousel.scrollLeft).toBe(100);
  });

  it("keeps a reduced-motion arrow on the requested slide after the snap lock", () => {
    const carousel = mountReducedCarousel();
    carousel.scrollLeft = 140;
    carousel.fire("scroll");
    expect(carousel.scrollLeft).toBe(100);

    carousel.press("ArrowRight");

    expect(carousel.scrollLeft).toBe(200);
    expect(carousel.centred()).toBe(2);
  });

  it("keeps a reduced-motion click on the requested slide after the snap lock", () => {
    const carousel = mountReducedCarousel();
    carousel.fire("pointerdown");
    carousel.scrollLeft = 140;
    carousel.fire("scroll");
    carousel.fire("pointerup");
    expect(carousel.scrollLeft).toBe(100);

    carousel.click(carousel.kids[2]);

    expect(carousel.scrollLeft).toBe(200);
    expect(carousel.centred()).toBe(2);
  });

  it("keeps a reduced-motion wrap on the real slide after the snap lock", () => {
    const carousel = mountReducedCarousel();
    carousel.fire("wheel");
    carousel.scrollLeft = 300;
    carousel.fire("scroll");
    expect(carousel.scrollLeft).toBe(300);

    carousel.press("ArrowRight");

    expect(carousel.scrollLeft).toBe(100);
    expect(carousel.centred()).toBe(1);
  });

  it("stays on the first real slide when reduced-motion placement follows a zero-width track", () => {
    const carousel = mountReducedCarousel({ width: 0 });
    expect(carousel.scrollLeft).toBe(0);

    carousel.width = 100;
    carousel.settleLayout();

    expect(carousel.scrollLeft).toBe(100);
    expect(carousel.centred()).toBe(1);
  });

  it("snaps a reduced-motion drag when the pointer is cancelled", () => {
    const carousel = mountReducedCarousel();
    carousel.fire("pointerdown", { pointerId: 3 });
    carousel.scrollLeft = 140;
    carousel.fire("scroll");
    expect(carousel.scrollLeft).toBe(140);

    carousel.fireView("pointercancel");

    expect(carousel.scrollLeft).toBe(100);
    expect(carousel.captured).toEqual([]);
    expect(carousel.viewListenerCount("pointerup")).toBe(0);
    expect(carousel.viewListenerCount("pointercancel")).toBe(0);
  });

  it("advances the track without scrolling the document", () => {
    const carousel = mountCarousel({ scrollEnd: true });
    expect(carousel.intoView).toBe(0);
    expect(carousel.pageScroll).toBe(0);
    const advance = carousel.timeouts.find((entry) => entry.ms === 4000);
    expect(advance).toBeDefined();
    advance?.fn();
    expect(carousel.intoView).toBe(0);
    expect(carousel.pageScroll).toBe(0);
    expect(carousel.scrolled.at(-1)).toEqual({ real: 1, clone: false });
  });

  it("keeps a card press from retargeting the click to the track", () => {
    const carousel = mountReducedCarousel();
    const centredLink = carousel.kids[1]?.link;
    const neighbour = carousel.kids[2];
    carousel.fire("pointerdown", { pointerId: 3 });
    expect(carousel.captured).toEqual([]);

    carousel.scrollLeft = 140;
    carousel.fire("scroll");
    carousel.fireView("pointerup");
    expect(carousel.scrollLeft).toBe(100);

    const centred = carousel.click(centredLink);
    expect(centred.target).toBe(centredLink);
    expect(centred.prevented).toBe(false);

    const moved = carousel.click(neighbour);
    expect(moved.target).toBe(neighbour);
    expect(moved.prevented).toBe(true);
    expect(carousel.scrollLeft).toBe(200);
  });
});

type CarouselLink = {
  href: string;
  closest: (selector: string) => unknown;
  focus?: () => void;
  setAttribute: (name: string, value: string) => void;
  removeAttribute: (name: string) => void;
};

type CarouselItem = {
  real: number;
  link: CarouselLink;
  setAttribute: (name: string, value: string) => void;
  getAttribute: (name: string) => string | null;
  removeAttribute: (name: string) => void;
  hasAttribute: (name: string) => boolean;
  querySelector: (selector: string) => CarouselLink | null;
  scrollIntoView: () => void;
  cloneNode: () => CarouselItem;
  getBoundingClientRect: () => { left: number; width: number };
};

function mountCarousel(options: {
  scrollEnd: boolean;
  width?: number;
  visible?: number;
  linkFocus?: boolean;
  reenter?: boolean;
}) {
  const timeouts: Array<{ id: number; ms: number; fn: () => void }> = [];
  let nextTimeout = 1;
  const view: {
    onscrollend?: null;
    setTimeout: (fn: () => void, ms: number) => number;
    clearTimeout: (id?: number) => void;
    addEventListener: () => void;
    ResizeObserver: new (callback: () => void) => { observe: () => void };
  } = {
    setTimeout(fn, ms) {
      const id = nextTimeout++;
      timeouts.push({ id, ms, fn });
      return id;
    },
    clearTimeout(id) {
      const index = timeouts.findIndex((entry) => entry.id === id);
      if (index >= 0) {
        timeouts.splice(index, 1);
      }
    },
    addEventListener() {},
    ResizeObserver: class {
      constructor(callback: () => void) {
        onLayout = callback;
      }
      observe() {}
    },
  };
  if (options.scrollEnd) {
    view.onscrollend = null;
  }
  let onLayout: (() => void) | undefined;
  let visible = options.visible ?? 1;
  let width = options.width ?? 100;
  let intoView = 0;
  let pageScroll = 0;
  const scrolled: Array<{ real: number; clone: boolean }> = [];
  const scrollListeners: Array<() => void> = [];
  const scrollEndListeners: Array<() => void> = [];
  let focused: unknown = null;
  const kids: CarouselItem[] = [];

  function makeItem(real: number, href: string): CarouselItem {
    const item: CarouselItem = {
      real,
      link: {
        href,
        closest(selector: string) {
          return selector === "[data-highlight-item]" ? item : null;
        },
        setAttribute() {},
        removeAttribute(name: string) {
          if (name === "href") {
            this.href = "";
          }
        },
      },
      setAttribute(name: string, value: string) {
        attrs.set(name, value);
      },
      getAttribute(name: string) {
        return attrs.get(name) ?? null;
      },
      removeAttribute(name: string) {
        attrs.delete(name);
      },
      hasAttribute(name: string) {
        return attrs.has(name);
      },
      querySelector(selector: string) {
        return selector === "a" ? item.link : null;
      },
      scrollIntoView() {
        intoView += 1;
        pageScroll += 1;
      },
      cloneNode() {
        const copy = makeItem(item.real, item.link.href);
        copy.setAttribute("data-highlight-clone", "");
        return copy;
      },
      getBoundingClientRect() {
        const index = kids.indexOf(item);
        return { left: (index - visible) * 100, width: width > 0 ? 100 : 0 };
      },
    };
    const attrs = new Map<string, string>();
    if (options.linkFocus !== false) {
      item.link.focus = () => {
        focused = item.link;
      };
    }
    return item;
  }

  for (const real of [0, 1, 2]) {
    kids.push(makeItem(real, `/de/x/${real}/`));
  }
  const listeners = new Map<
    string,
    Array<
      (event: {
        key?: string;
        target?: unknown;
        preventDefault: () => void;
      }) => void
    >
  >();
  let recording = 0;
  const recordSlide = (left: number) => {
    if (width <= 0) {
      return;
    }
    const index = Math.round(left / 100);
    const item = kids[index];
    if (item === undefined) {
      return;
    }
    scrolled.push({
      real: item.real,
      clone: item.hasAttribute("data-highlight-clone"),
    });
    if (options.reenter !== true || recording >= 4) {
      return;
    }
    visible = index;
    recording += 1;
    try {
      for (const listener of scrollListeners) {
        listener();
      }
    } finally {
      recording -= 1;
    }
  };
  const track = {
    get clientWidth() {
      return width;
    },
    get scrollWidth() {
      return width <= 0 ? 0 : kids.length * 100;
    },
    get scrollLeft() {
      return width <= 0 ? 0 : visible * 100;
    },
    set scrollLeft(value: number) {
      recordSlide(value);
    },
    scrollTo(options: { left?: number }) {
      recordSlide(options.left ?? 0);
    },
    ownerDocument: { defaultView: view },
    insertBefore(node: CarouselItem, before: CarouselItem) {
      kids.splice(kids.indexOf(before), 0, node);
    },
    append(node: CarouselItem) {
      kids.push(node);
    },
    getBoundingClientRect() {
      return { left: 0, width };
    },
    addEventListener(type: string, listener: () => void) {
      if (type === "scroll") {
        scrollListeners.push(listener);
      }
      if (type === "scrollend") {
        scrollEndListeners.push(listener);
      }
    },
    focus() {
      focused = track;
    },
  };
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
    addEventListener(
      type: string,
      listener: (event: {
        key?: string;
        target?: unknown;
        preventDefault: () => void;
      }) => void,
    ) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    contains() {
      return true;
    },
  };

  mountHighlightScroller(root as unknown as ParentNode, false);

  return {
    kids,
    track,
    scrolled,
    timeouts,
    get intoView() {
      return intoView;
    },
    get pageScroll() {
      return pageScroll;
    },
    get visible() {
      return visible;
    },
    set visible(next: number) {
      visible = next;
    },
    get width() {
      return width;
    },
    set width(next: number) {
      width = next;
    },
    get focused() {
      return focused;
    },
    set focused(next: unknown) {
      focused = next;
    },
    centred() {
      return kids.findIndex((item) =>
        item.hasAttribute("data-highlight-centered"),
      );
    },
    fireScroll() {
      for (const listener of scrollListeners) {
        listener();
      }
    },
    fireScrollEnd() {
      for (const listener of scrollEndListeners) {
        listener();
      }
    },
    settleLayout() {
      onLayout?.();
    },
    press(key: "ArrowLeft" | "ArrowRight") {
      for (const listener of listeners.get("keydown") ?? []) {
        listener({
          key,
          preventDefault() {},
        });
      }
    },
    click(target: unknown, preventDefault: () => void) {
      for (const listener of listeners.get("click") ?? []) {
        listener({ target, preventDefault });
      }
    },
  };
}

function mountReducedCarousel(options?: { width?: number }) {
  let width = options?.width ?? 100;
  let scrollLeft = width <= 0 ? 0 : 100;
  let scrollDepth = 0;
  let onLayout: (() => void) | undefined;
  const captured: number[] = [];
  const viewListeners = new Map<string, Set<() => void>>();
  const listeners = new Map<
    string,
    Array<(event?: { pointerId?: number }) => void>
  >();
  const rootListeners = new Map<
    string,
    Array<
      (event: {
        key?: string;
        target?: unknown;
        preventDefault: () => void;
      }) => void
    >
  >();
  const kids: CarouselItem[] = [];
  const track = {
    style: {} as { scrollSnapType?: string },
    get clientWidth() {
      return width;
    },
    get scrollWidth() {
      return width <= 0 ? 0 : kids.length * 100;
    },
    get scrollLeft() {
      return scrollLeft;
    },
    set scrollLeft(value: number) {
      if (value === scrollLeft) {
        return;
      }
      scrollLeft = value;
      if (width <= 0 || scrollDepth > 4) {
        return;
      }
      scrollDepth += 1;
      try {
        for (const listener of listeners.get("scroll") ?? []) {
          listener();
        }
      } finally {
        scrollDepth -= 1;
      }
    },
    ownerDocument: {
      defaultView: {
        onscrollend: null,
        setTimeout() {
          return 1;
        },
        clearTimeout() {},
        addEventListener(type: string, listener: () => void) {
          if (type === "resize") {
            onLayout = listener;
          }
          const set = viewListeners.get(type) ?? new Set();
          set.add(listener);
          viewListeners.set(type, set);
        },
        removeEventListener(type: string, listener: () => void) {
          viewListeners.get(type)?.delete(listener);
        },
        ResizeObserver: class {
          constructor(callback: () => void) {
            onLayout = callback;
          }
          observe() {}
        },
      },
    },
    insertBefore(node: CarouselItem, before: CarouselItem) {
      kids.splice(kids.indexOf(before), 0, node);
    },
    append(node: CarouselItem) {
      kids.push(node);
    },
    getBoundingClientRect() {
      return { left: 0, width };
    },
    addEventListener(
      type: string,
      listener: (event?: { pointerId?: number }) => void,
    ) {
      const list = listeners.get(type) ?? [];
      list.push(listener);
      listeners.set(type, list);
    },
    setPointerCapture(pointerId: number) {
      captured.push(pointerId);
    },
    focus() {},
  };
  function makeItem(real: number): CarouselItem {
    const item: CarouselItem = {
      real,
      link: {
        href: `/de/x/${real}/`,
        closest() {
          return item;
        },
        setAttribute() {},
        removeAttribute(name: string) {
          if (name === "href") {
            this.href = "";
          }
        },
      },
      setAttribute(name: string, value: string) {
        attrs.set(name, value);
      },
      getAttribute(name: string) {
        return attrs.get(name) ?? null;
      },
      removeAttribute(name: string) {
        attrs.delete(name);
      },
      hasAttribute(name: string) {
        return attrs.has(name);
      },
      querySelector(selector: string) {
        return selector === "a" ? item.link : null;
      },
      scrollIntoView() {},
      cloneNode() {
        const copy = makeItem(item.real);
        copy.setAttribute("data-highlight-clone", "");
        return copy;
      },
      getBoundingClientRect() {
        const index = kids.indexOf(item);
        return { left: index * 100 - scrollLeft, width: 100 };
      },
    };
    const attrs = new Map<string, string>();
    return item;
  }
  for (const real of [0, 1, 2]) {
    kids.push(makeItem(real));
  }
  const root = {
    setAttribute() {},
    querySelector() {
      return track;
    },
    querySelectorAll(selector: string) {
      return selector === "[data-highlight-item]" ? kids : [];
    },
    addEventListener(
      type: string,
      listener: (event: {
        key?: string;
        target?: unknown;
        preventDefault: () => void;
      }) => void,
    ) {
      const list = rootListeners.get(type) ?? [];
      list.push(listener);
      rootListeners.set(type, list);
    },
    contains() {
      return false;
    },
  };
  mountHighlightScroller(root as unknown as ParentNode, true);
  return {
    kids,
    captured,
    get scrollLeft() {
      return scrollLeft;
    },
    set scrollLeft(value: number) {
      scrollLeft = value;
    },
    get width() {
      return width;
    },
    set width(next: number) {
      width = next;
    },
    centred() {
      return kids.findIndex((item) =>
        item.hasAttribute("data-highlight-centered"),
      );
    },
    fire(type: string, event?: { pointerId?: number }) {
      for (const listener of listeners.get(type) ?? []) {
        listener(event);
      }
    },
    settleLayout() {
      onLayout?.();
    },
    press(key: "ArrowLeft" | "ArrowRight") {
      for (const listener of rootListeners.get("keydown") ?? []) {
        listener({
          key,
          preventDefault() {},
        });
      }
    },
    click(target: unknown) {
      const delivered = captured.length > 0 ? track : target;
      let prevented = false;
      for (const listener of rootListeners.get("click") ?? []) {
        listener({
          target: delivered,
          preventDefault() {
            prevented = true;
          },
        });
      }
      return { target: delivered, prevented };
    },
    fireView(type: string) {
      for (const listener of viewListeners.get(type) ?? []) {
        listener();
      }
    },
    viewListenerCount(type: string) {
      return viewListeners.get(type)?.size ?? 0;
    },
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
    expect(html).toContain('aria-label="Pause"');
    expect(html).toContain("highlight-dot");
    expect(html).toContain('data-highlight-index="0"');
    expect(html).toContain('aria-current="true"');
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

const SEASON_FILLS = {
  fruehling: {
    aktivitaet: "#FBC707",
    ressource: "#33BBB4",
    treffpunkt: "#F89A83",
  },
  sommer: {
    aktivitaet: "#F799D1",
    ressource: "#6A7D98",
    treffpunkt: "#A884C1",
  },
  herbst: {
    aktivitaet: "#F1471D",
    ressource: "#305C13",
    treffpunkt: "#F9A70D",
  },
  winter: {
    aktivitaet: "#EC008C",
    ressource: "#2E3192",
    treffpunkt: "#771014",
  },
} as const;

describe("highlight carousel css", () => {
  const sheet = () =>
    readFileSync(join(webRoot, "src/styles/highlight.css"), "utf8");

  it("keeps the focus indicator at 3:1 on every seasonal type fill", () => {
    const focus = sheet().match(
      /\.highlight-track:focus-visible,\s*\.highlight-more:focus-visible\s*\{[^}]*\}/,
    )?.[0];
    expect(focus).toBeDefined();
    expect(focus).toContain("var(--color-ink");
    expect(focus).toContain("var(--color-paper");

    const ink = "#231F20";
    const paper = "#FFFFFF";
    expect(contrastRatio(ink, paper)).toBeGreaterThanOrEqual(FOCUS_MIN_RATIO);
    for (const [season, types] of Object.entries(SEASON_FILLS)) {
      for (const [typeKey, fill] of Object.entries(types)) {
        const best = Math.max(
          contrastRatio(ink, fill),
          contrastRatio(paper, fill),
        );
        expect(best, `${season}/${typeKey}`).toBeGreaterThanOrEqual(
          FOCUS_MIN_RATIO,
        );
      }
    }
  });

  it("keeps overlay controls readable on paper and type text readable on every seasonal fill", () => {
    const css = sheet();
    expect(css).toMatch(
      /\.highlight-step,\s*\.highlight-play\s*\{[^}]*color:\s*var\(--color-ink/,
    );
    expect(css).toMatch(
      /\.highlight-step:hover,\s*\.highlight-play:hover\s*\{[^}]*background:\s*var\(--color-ink[^}]*color:\s*var\(--color-paper/,
    );
    expect(css).not.toContain("--highlight-prev-on");
    expect(css).not.toContain("--highlight-next-on");
    const focus = css.match(
      /\.highlight-step:focus-visible,\s*\.highlight-play:focus-visible\s*\{[^}]*\}/,
    )?.[0];
    expect(focus).toBeDefined();
    expect(focus).toContain("box-shadow: 0 0 0 3px var(--color-ink");
    expect(focus).toContain("outline: 3px solid var(--color-paper");

    const ink = "#231F20";
    const paper = "#FFFFFF";
    expect(contrastRatio(ink, paper)).toBeGreaterThanOrEqual(FOCUS_MIN_RATIO);
    for (const [season, types] of Object.entries(SEASON_FILLS)) {
      for (const [typeKey, fill] of Object.entries(types)) {
        const chosen = uiOnFill(fill, ink, paper);
        expect(
          contrastRatio(chosen, fill),
          `${season}/${typeKey}`,
        ).toBeGreaterThanOrEqual(FOCUS_MIN_RATIO);
        if (contrastRatio(ink, fill) >= FOCUS_MIN_RATIO) {
          expect(chosen, `${season}/${typeKey}`).toBe(ink);
        } else {
          expect(chosen, `${season}/${typeKey}`).toBe(paper);
        }
      }
    }
  });

  it("gives the current slide the full width at half of 16:9", () => {
    const css = sheet();
    const item = css.match(/\.highlight-item\s*\{[^}]*\}/)?.[0];
    expect(item).toBeDefined();
    expect(item).toContain("flex: 0 0 100%");
    expect(item).toContain("aspect-ratio: 32 / 9");
    expect(item).toContain("min-height: 11rem");
    expect(css).not.toContain("data-highlight-side");
    expect(css.match(/^\.highlight\s*\{[^}]*\}/)?.[0]).not.toContain("border");
    expect(css).toContain("grid-template-columns: 1fr 1fr");
    expect(css).toContain("padding-inline-start: 2.5rem");
    expect(css).toMatch(/max-width:\s*39\.999rem[\s\S]*width:\s*100vw/);
    expect(css).not.toContain("25cqi");
    expect(css).toMatch(/max-width:\s*39\.999rem[\s\S]*position:\s*absolute/);
    expect(css).toMatch(
      /max-width:\s*39\.999rem[\s\S]*\.highlight-frame:has\(\.highlight-nav\)\s+\.highlight-card:has\(\.highlight-image\)\s+\.highlight-chips\s*\{[^}]*inset-inline-start:\s*4rem;/,
    );
    expect(css).toMatch(
      /max-width:\s*39\.999rem[\s\S]*\.highlight:has\(\.highlight-nav\) \.highlight-pager\s*\{[^}]*padding-inline-start:\s*4rem;/,
    );
    expect(css).toMatch(
      /max-width:\s*39\.999rem[\s\S]*\.highlight:has\(\.highlight-nav\) \.highlight-pager\s*\{[^}]*justify-content:\s*flex-start;/,
    );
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

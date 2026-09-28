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
      activity("im-vorlauf", "2026-09-25T10:00:00+02:00"),
      activity("zu-spaet", "2026-10-20T10:00:00+02:00"),
    ];
    expect(slugsOf(entities, "stadt").sort()).toEqual(["im-vorlauf"]);
  });

  it("keeps a running recurrence whose next date is outside the lead", () => {
    const entities = [
      activity("reihe", "2026-10-20T10:00:00+02:00", {
        wiederholung: "FREQ=WEEKLY",
      }),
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

  it("uses only the entry's own local image", () => {
    const own = place("own");
    own.bilder = [{ bild_url: "/bilder/own.jpg", bild_herkunft: "eigen" }];
    const foreign = place("foreign");
    foreign.bilder = [
      { bild_url: "https://cdn.example/a.jpg", bild_herkunft: "quelle" },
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
      [own, foreign, hosted, host, room].map((entity) => ({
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
      null,
    ]);
    expect(cards[4]?.href).toBe("/de/ressource/kueche/");
    expect(cards.map((card) => card.typeKey)).toEqual([
      "treffpunkt",
      "treffpunkt",
      "aktivitaet",
      "treffpunkt",
      "ressource",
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

  it("does not start a carousel timer", () => {
    const src = readFileSync(
      join(webRoot, "src/scripts/highlight-scroller.ts"),
      "utf8",
    );
    const client = readFileSync(
      join(webRoot, "src/scripts/highlight-scroller-client.ts"),
      "utf8",
    );
    expect(`${src}\n${client}`).not.toMatch(/setInterval|setTimeout/);
    expect(client).toContain("[data-highlight]");
  });

  it("follows a native swipe so Weiter does not jump backward", () => {
    const itemWidth = 280;
    const gap = 12;
    const viewportWidth = 320;
    const scrolled: number[] = [];
    const scrollListeners: Array<() => void> = [];
    const track = {
      scrollLeft: 0,
      clientWidth: viewportWidth,
      scrollWidth: 3 * itemWidth + 2 * gap,
      getBoundingClientRect() {
        return { left: 0, width: viewportWidth };
      },
      addEventListener(type: string, listener: () => void) {
        if (type === "scroll") {
          scrollListeners.push(listener);
        }
      },
    };
    const items = [0, 1, 2].map((i) => ({
      parentElement: track,
      getBoundingClientRect() {
        const left = i * (itemWidth + gap) - track.scrollLeft;
        return { left, width: itemWidth };
      },
      scrollIntoView() {
        scrolled.push(i);
      },
    }));
    const buttons = [-1, 1].map((dir) => {
      const clicks: Array<() => void> = [];
      return {
        hidden: true,
        disabled: false,
        getAttribute(name: string) {
          return name === "data-highlight-dir" ? String(dir) : null;
        },
        addEventListener(type: string, listener: () => void) {
          if (type === "click") {
            clicks.push(listener);
          }
        },
        click() {
          for (const listener of clicks) {
            listener();
          }
        },
      };
    });
    const root = {
      querySelectorAll(selector: string) {
        if (selector === "[data-highlight-item]") {
          return items;
        }
        if (selector === "[data-highlight-dir]") {
          return buttons;
        }
        return [];
      },
    };

    mountHighlightScroller(root as unknown as ParentNode, false);

    const back = buttons[0];
    const forward = buttons[1];
    expect(back?.disabled).toBe(true);
    expect(forward?.disabled).toBe(false);

    const card2Center = 2 * (itemWidth + gap) + itemWidth / 2;
    track.scrollLeft = card2Center - viewportWidth / 2;
    for (const listener of scrollListeners) {
      listener();
    }

    expect(forward?.disabled).toBe(true);
    forward?.click();
    expect(scrolled).toEqual([]);
    back?.click();
    expect(scrolled).toEqual([1]);
  });

  it("disables the end buttons when wide cards cannot reach the track center", () => {
    const itemWidth = 448;
    const gap = 12;
    const viewportWidth = 1200;
    const count = 3;
    const scrolled: number[] = [];
    const scrollListeners: Array<() => void> = [];
    const track = {
      scrollLeft: 0,
      clientWidth: viewportWidth,
      scrollWidth: count * itemWidth + (count - 1) * gap,
      getBoundingClientRect() {
        return { left: 0, width: viewportWidth };
      },
      addEventListener(type: string, listener: () => void) {
        if (type === "scroll") {
          scrollListeners.push(listener);
        }
      },
    };
    const items = [0, 1, 2].map((i) => ({
      parentElement: track,
      getBoundingClientRect() {
        const left = i * (itemWidth + gap) - track.scrollLeft;
        return { left, width: itemWidth };
      },
      scrollIntoView() {
        scrolled.push(i);
      },
    }));
    const buttons = [-1, 1].map((dir) => {
      const clicks: Array<() => void> = [];
      return {
        hidden: true,
        disabled: false,
        getAttribute(name: string) {
          return name === "data-highlight-dir" ? String(dir) : null;
        },
        addEventListener(type: string, listener: () => void) {
          if (type === "click") {
            clicks.push(listener);
          }
        },
        click() {
          for (const listener of clicks) {
            listener();
          }
        },
      };
    });
    const root = {
      querySelectorAll(selector: string) {
        if (selector === "[data-highlight-item]") {
          return items;
        }
        if (selector === "[data-highlight-dir]") {
          return buttons;
        }
        return [];
      },
    };

    mountHighlightScroller(root as unknown as ParentNode, false);

    const back = buttons[0];
    const forward = buttons[1];
    expect(back?.disabled).toBe(true);
    expect(forward?.disabled).toBe(false);
    forward?.click();
    expect(scrolled).toEqual([1]);

    track.scrollLeft = track.scrollWidth - track.clientWidth;
    for (const listener of scrollListeners) {
      listener();
    }
    expect(forward?.disabled).toBe(true);
    expect(back?.disabled).toBe(false);
    forward?.click();
    expect(scrolled).toEqual([1]);

    const middleCenter = itemWidth + gap + itemWidth / 2;
    track.scrollLeft = middleCenter - viewportWidth / 2;
    for (const listener of scrollListeners) {
      listener();
    }
    forward?.click();
    expect(scrolled).toEqual([1, 2]);
  });

  it("steps seven desktop cards to the next snap that actually moves", () => {
    const itemWidth = 448;
    const gap = 12;
    const viewportWidth = 1440;
    const count = 7;
    const scrolled: number[] = [];
    const scrollListeners: Array<() => void> = [];
    const track = {
      scrollLeft: 0,
      clientWidth: viewportWidth,
      scrollWidth: count * itemWidth + (count - 1) * gap,
      getBoundingClientRect() {
        return { left: 0, width: viewportWidth };
      },
      addEventListener(type: string, listener: () => void) {
        if (type === "scroll") {
          scrollListeners.push(listener);
        }
      },
    };
    const items = Array.from({ length: count }, (_, i) => ({
      parentElement: track,
      getBoundingClientRect() {
        const left = i * (itemWidth + gap) - track.scrollLeft;
        return { left, width: itemWidth };
      },
      scrollIntoView() {
        scrolled.push(i);
      },
    }));
    const buttons = [-1, 1].map((dir) => {
      const clicks: Array<() => void> = [];
      return {
        hidden: true,
        disabled: false,
        getAttribute(name: string) {
          return name === "data-highlight-dir" ? String(dir) : null;
        },
        addEventListener(type: string, listener: () => void) {
          if (type === "click") {
            clicks.push(listener);
          }
        },
        click() {
          for (const listener of clicks) {
            listener();
          }
        },
      };
    });
    const root = {
      querySelectorAll(selector: string) {
        if (selector === "[data-highlight-item]") {
          return items;
        }
        if (selector === "[data-highlight-dir]") {
          return buttons;
        }
        return [];
      },
    };

    mountHighlightScroller(root as unknown as ParentNode, false);
    const back = buttons[0];
    const forward = buttons[1];
    expect(back?.disabled).toBe(true);
    expect(forward?.disabled).toBe(false);
    forward?.click();
    expect(scrolled).toEqual([2]);

    track.scrollLeft = track.scrollWidth - track.clientWidth;
    for (const listener of scrollListeners) {
      listener();
    }
    expect(forward?.disabled).toBe(true);
    expect(back?.disabled).toBe(false);
    back?.click();
    expect(scrolled).toEqual([2, 4]);

    const card3Center = 3 * (itemWidth + gap) + itemWidth / 2;
    track.scrollLeft = card3Center - viewportWidth / 2;
    for (const listener of scrollListeners) {
      listener();
    }
    forward?.click();
    expect(scrolled).toEqual([2, 4, 4]);
    back?.click();
    expect(scrolled).toEqual([2, 4, 4, 2]);
  });

  it("reads snaps again on resize and on the first layout", () => {
    const itemWidth = 448;
    const gap = 12;
    const count = 7;
    const scrollWidth = count * itemWidth + (count - 1) * gap;
    const scrolled: number[] = [];
    const scrollListeners: Array<() => void> = [];
    const resizeListeners: Array<() => void> = [];
    const layoutListeners: Array<() => void> = [];
    const view = {
      addEventListener(type: string, listener: () => void) {
        if (type === "resize") {
          resizeListeners.push(listener);
        }
      },
      ResizeObserver: class {
        #onLayout: () => void;
        constructor(onLayout: () => void) {
          this.#onLayout = onLayout;
        }
        observe() {
          layoutListeners.push(this.#onLayout);
        }
      },
    };
    const track = {
      scrollLeft: 0,
      clientWidth: 0,
      scrollWidth,
      ownerDocument: { defaultView: view },
      getBoundingClientRect() {
        return { left: 0, width: track.clientWidth };
      },
      addEventListener(type: string, listener: () => void) {
        if (type === "scroll") {
          scrollListeners.push(listener);
        }
      },
    };
    const items = Array.from({ length: count }, (_, i) => ({
      parentElement: track,
      getBoundingClientRect() {
        const left = i * (itemWidth + gap) - track.scrollLeft;
        return { left, width: itemWidth };
      },
      scrollIntoView() {
        scrolled.push(i);
      },
    }));
    const buttons = [-1, 1].map((dir) => {
      const clicks: Array<() => void> = [];
      return {
        hidden: true,
        disabled: false,
        getAttribute(name: string) {
          return name === "data-highlight-dir" ? String(dir) : null;
        },
        addEventListener(type: string, listener: () => void) {
          if (type === "click") {
            clicks.push(listener);
          }
        },
        click() {
          for (const listener of clicks) {
            listener();
          }
        },
      };
    });
    const root = {
      querySelectorAll(selector: string) {
        if (selector === "[data-highlight-item]") {
          return items;
        }
        if (selector === "[data-highlight-dir]") {
          return buttons;
        }
        return [];
      },
    };

    mountHighlightScroller(root as unknown as ParentNode, false);
    const back = buttons[0];
    const forward = buttons[1];
    expect(back?.disabled).toBe(true);
    expect(forward?.disabled).toBe(true);

    track.clientWidth = 1440;
    for (const listener of layoutListeners) {
      listener();
    }
    expect(back?.disabled).toBe(true);
    expect(forward?.disabled).toBe(false);

    track.clientWidth = scrollWidth;
    for (const listener of resizeListeners) {
      listener();
    }
    expect(back?.disabled).toBe(true);
    expect(forward?.disabled).toBe(true);

    track.clientWidth = 1440;
    for (const listener of resizeListeners) {
      listener();
    }
    expect(scrollListeners).toHaveLength(1);
    expect(back?.disabled).toBe(true);
    expect(forward?.disabled).toBe(false);
    forward?.click();
    expect(scrolled).toEqual([2]);

    const card3Center = 3 * (itemWidth + gap) + itemWidth / 2;
    track.scrollLeft = card3Center - track.clientWidth / 2;
    for (const listener of scrollListeners) {
      listener();
    }
    forward?.click();
    expect(scrolled).toEqual([2, 4]);
  });
});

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
    expect(html).toContain('src="/bilder/a.jpg"');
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
    expect(html).not.toMatch(/<h2\b/);
    expect(html).toContain('aria-label="Hervorhebungen"');
    expect(html).toMatch(
      /<script\b[^>]*\btype="module"[^>]*\bsrc="[^"]*HighlightBanner\.astro[^"]*"/,
    );
    expect(html.match(/data-highlight-item/g)).toHaveLength(2);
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

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { cardSmileyLayout, smileySvg } from "../src/lib/liste/card-smiley";
import {
  armFollow,
  auswahlTopInset,
  decoratePinCard,
  ensureActivityTime,
  fallbackCard,
  fillOrtKarteKopf,
  filterBarInset,
  followDelta,
  isSinglePin,
  ortAnsage,
  panOffset,
  pickSourceCard,
  pinAnsage,
  ressourcePinCard,
  shiftCamera,
  shiftPlaced,
  stemStyle,
  TITLE_ID,
} from "../src/scripts/karte-auswahl";
import { webRoot } from "./helpers/build-harness";

/** Just enough of an element for the pin card code. Vitest runs in node. */
class FakeEl {
  className = "";
  textContent = "";
  innerHTML = "";
  hidden = false;
  id = "";
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  attrs = new Map<string, string>();
  constructor(
    public tag: string,
    classes = "",
    attrs: Record<string, string> = {},
  ) {
    this.className = classes;
    for (const [k, v] of Object.entries(attrs)) this.attrs.set(k, v);
  }
  get classList() {
    return {
      contains: (name: string) => this.className.split(/\s+/).includes(name),
    };
  }
  setAttribute(name: string, value: string) {
    this.attrs.set(name, value);
  }
  getAttribute(name: string) {
    return this.attrs.get(name) ?? null;
  }
  append(...nodes: FakeEl[]) {
    for (const node of nodes) node.parent = this;
    this.children.push(...nodes);
  }
  prepend(...nodes: FakeEl[]) {
    for (const node of nodes) node.parent = this;
    this.children.unshift(...nodes);
  }
  remove() {
    this.parent?.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  closest(selector: string): FakeEl | null {
    let node: FakeEl | null = this;
    while (node) {
      if (node.matches(selector)) return node;
      node = node.parent;
    }
    return null;
  }
  cloneNode(): FakeEl {
    const copy = new FakeEl(
      this.tag,
      this.className,
      Object.fromEntries(this.attrs),
    );
    copy.textContent = this.textContent;
    copy.hidden = this.hidden;
    copy.children = this.children.map((child) => {
      const cloned = child.cloneNode();
      cloned.parent = copy;
      return cloned;
    });
    return copy;
  }
  private matches(selector: string): boolean {
    if (selector.startsWith("."))
      return this.classList.contains(selector.slice(1));
    if (selector.startsWith("[")) {
      return this.attrs.has(selector.slice(1, -1));
    }
    return this.tag === selector;
  }
  querySelector(selectors: string): FakeEl | null {
    const list = selectors.split(",").map((part) => part.trim());
    const walk = (node: FakeEl): FakeEl | null => {
      for (const child of node.children) {
        if (list.some((selector) => child.matches(selector))) return child;
        const deeper = walk(child);
        if (deeper) return deeper;
      }
      return null;
    };
    return walk(this);
  }
  allClasses(): string[] {
    const own = this.className.split(/\s+/).filter(Boolean);
    return [...own, ...this.children.flatMap((child) => child.allClasses())];
  }
}

const doc = {
  createElement: (tag: string) => new FakeEl(tag) as unknown as Element,
};

Object.defineProperty(FakeEl.prototype, "ownerDocument", { get: () => doc });

/** The markup of one Eintrags-Karte, as EntryCard.astro renders it. */
function rasterCard(): FakeEl {
  const card = new FakeEl("article", "entry-card", { "data-layout": "a" });
  const media = new FakeEl("div", "entry-card__media");
  media.append(new FakeEl("img"), new FakeEl("p", "entry-card__time"));
  const body = new FakeEl("div", "entry-card__body");
  const heading = new FakeEl("h2");
  heading.append(new FakeEl("a"));
  const foot = new FakeEl("div", "entry-card__foot");
  const quartier = new FakeEl("p");
  quartier.append(new FakeEl("span", "marker-link"));
  foot.append(quartier, new FakeEl("span", "entry-card__arrow"));
  body.append(heading, foot);
  card.append(media, body);
  return card;
}

describe("decoratePinCard", () => {
  it("adds exactly the chip and the close button to the cloned card", () => {
    const source = rasterCard();
    const clone = source.cloneNode();
    decoratePinCard(clone as unknown as Element, "Aktivität", doc);
    const added = clone
      .allClasses()
      .filter((name) => !source.allClasses().includes(name));
    expect(added.sort()).toEqual(["karte-auswahl__typ", "karte-auswahl__zu"]);
    const kept = source.allClasses().filter((name) => name !== "marker-link");
    expect(clone.allClasses().filter((name) => kept.includes(name))).toEqual(
      kept,
    );
  });

  it("puts the type name in the chip and names the close button", () => {
    const clone = rasterCard();
    decoratePinCard(clone as unknown as Element, "Treffpunkt", doc);
    const chip = clone.querySelector(".karte-auswahl__typ");
    const close = clone.querySelector(".karte-auswahl__zu");
    expect(chip?.textContent).toBe("Treffpunkt");
    expect(close?.tag).toBe("button");
    expect(close?.getAttribute("type")).toBe("button");
    expect(close?.getAttribute("aria-label")).toBe("Karte schliessen");
  });

  it("drops the neighbourhood marker from a cloned grid card", () => {
    const clone = rasterCard();
    decoratePinCard(clone as unknown as Element, "Treffpunkt", doc);
    expect(clone.querySelector(".marker-link")).toBeNull();
    expect(clone.querySelector(".entry-card__arrow")).not.toBeNull();
  });

  it("keeps the time box and gives the title the id the dialog points at", () => {
    const clone = rasterCard();
    const result = decoratePinCard(
      clone as unknown as Element,
      "Aktivität",
      doc,
    );
    expect(clone.querySelector(".entry-card__time")).not.toBeNull();
    expect((result.title as unknown as FakeEl).id).toBe(TITLE_ID);
  });

  it("leaves a card without media alone", () => {
    const bare = new FakeEl("article", "entry-card");
    const result = decoratePinCard(
      bare as unknown as Element,
      "Ressource",
      doc,
    );
    expect(result.title).toBeNull();
    expect(bare.children).toHaveLength(0);
  });
});

describe("pickSourceCard", () => {
  function fakeList(entries: { id: string; hidden: boolean }[]) {
    const items = entries.map((entry) => {
      const article = rasterCard();
      return {
        hidden: entry.hidden,
        article,
        getAttribute: (name: string) =>
          name === "data-entity-id" ? entry.id : null,
        querySelector: (selector: string) =>
          selector === "article" ? article : null,
      };
    });
    const list = {
      querySelectorAll: (selector: string) =>
        selector === "li[data-entity-id]" ? items : [],
    };
    return { list: list as unknown as HTMLElement, items };
  }

  it("finds the article of the entity", () => {
    const { list, items } = fakeList([
      { id: "tp_a", hidden: false },
      { id: "ak_b", hidden: false },
    ]);
    expect(pickSourceCard(list, "ak_b")).toBe(items[1]?.article);
  });

  it("still finds a card the viewport filter hid", () => {
    const { list, items } = fakeList([{ id: "tp_a", hidden: true }]);
    expect(pickSourceCard(list, "tp_a")).toBe(items[0]?.article);
  });

  it("returns null when the list has no such entity", () => {
    const { list } = fakeList([{ id: "tp_a", hidden: false }]);
    expect(pickSourceCard(list, "missing")).toBeNull();
  });
});

describe("isSinglePin", () => {
  it("is a single pin when anzahl is missing or 1", () => {
    expect(isSinglePin({ id: "tp_a" })).toBe(true);
    expect(isSinglePin({ id: "tp_a", anzahl: 1 })).toBe(true);
    expect(isSinglePin(null)).toBe(true);
  });

  it("is a stack when anzahl is above 1", () => {
    expect(isSinglePin({ id: "tp_a", anzahl: 2 })).toBe(false);
  });
});

describe("ensureActivityTime", () => {
  it("adds the next date when the map card has no time box", () => {
    const card = new FakeEl("article", "entry-card");
    card.append(new FakeEl("div", "entry-card__media"));
    ensureActivityTime(
      card as unknown as Element,
      {
        entitaet: "aktivitaet",
        wann: {
          tag: "Di 1.12.",
          zeit: "14:00–16:00",
          start: "2026-12-01T13:00",
        },
      },
      doc,
    );
    const time = card.querySelector("[data-auswahl-wann]");
    expect(time?.textContent).toBe("Di 1.12. 14:00–16:00");
    expect(time?.getAttribute("datetime")).toBe("2026-12-01T13:00");
    expect(card.querySelector(".entry-card__time")?.hidden).toBe(false);
  });

  it("keeps a Treffpunkt clone without a time chip", () => {
    const card = new FakeEl("article", "entry-card");
    const media = new FakeEl("div", "entry-card__media");
    const box = new FakeEl("p", "entry-card__time");
    box.hidden = false;
    media.append(box);
    card.append(media);
    ensureActivityTime(
      card as unknown as Element,
      { entitaet: "treffpunkt" },
      doc,
    );
    expect(card.querySelector(".entry-card__time")?.hidden).toBe(true);
  });
});

describe("fallbackCard", () => {
  function template() {
    const card = new FakeEl("article", "entry-card");
    const media = new FakeEl("div", "entry-card__media");
    const time = new FakeEl("p", "entry-card__time", {});
    time.hidden = true;
    time.append(new FakeEl("time", "", { "data-auswahl-wann": "" }));
    media.append(new FakeEl("div", "entry-card__tint"), time);
    const link = new FakeEl("a", "", { "data-auswahl-titel": "" });
    const heading = new FakeEl("h2");
    heading.append(link);
    const quartierWrap = new FakeEl("p", "", { "data-auswahl-quartier": "" });
    card.append(media, heading, quartierWrap);
    return {
      content: { firstElementChild: card },
    } as unknown as HTMLTemplateElement;
  }

  it("fills title, href and type from the feature properties", () => {
    const card = fallbackCard(template(), {
      id: "tp_a",
      titel: "Muraltengut",
      href: "/de/treffpunkt/muraltengut/",
      entitaet: "treffpunkt",
    }) as unknown as FakeEl;
    const link = card.querySelector("[data-auswahl-titel]");
    expect(link?.textContent).toBe("Muraltengut");
    expect(link?.getAttribute("href")).toBe("/de/treffpunkt/muraltengut/");
    expect(card.getAttribute("style")).toContain(
      "--card-type: var(--color-type-treffpunkt)",
    );
    expect(card.querySelector(".entry-card__time")?.hidden).toBe(true);
  });

  it("draws the smiley arrangement of the entity and its colours", () => {
    const card = fallbackCard(template(), {
      id: "tp_a",
      titel: "Muraltengut",
      href: "/de/treffpunkt/muraltengut/",
      entitaet: "treffpunkt",
    }) as unknown as FakeEl;
    const tint = card.querySelector(".entry-card__tint");
    const layout = cardSmileyLayout("tp_a");
    expect(tint?.getAttribute("data-smiley")).toBe(String(layout));
    expect(tint?.innerHTML).toBe(smileySvg(layout));
    expect(card.getAttribute("style")).toContain(
      "--card-smile: var(--color-type-treffpunkt-smile)",
    );
    expect(card.getAttribute("style")).toContain(
      "--card-plus: var(--color-type-treffpunkt-plus)",
    );
    expect(card.getAttribute("style")).not.toContain("--card-circle-");
  });

  it("shows tag and zeit of an Aktivität in the time box", () => {
    const card = fallbackCard(template(), {
      id: "ak_b",
      titel: "Singen",
      href: "/de/aktivitaet/singen/",
      entitaet: "aktivitaet",
      wann: { tag: "Do 5.11.", zeit: "14:00–16:00", start: "2026-11-05T14:00" },
    }) as unknown as FakeEl;
    const time = card.querySelector("[data-auswahl-wann]");
    expect(time?.textContent).toBe("Do 5.11. 14:00–16:00");
    expect(time?.getAttribute("datetime")).toBe("2026-11-05T14:00");
    expect(card.querySelector(".entry-card__time")?.hidden).toBe(false);
  });

  it("shows the photo and drops the smiley when the feature has a local image", () => {
    const card = fallbackCard(template(), {
      id: "tp_a",
      titel: "Muraltengut",
      href: "/de/treffpunkt/muraltengut/",
      entitaet: "treffpunkt",
      bild: "/bilder/muraltengut.jpg",
    }) as unknown as FakeEl;
    const img = card.querySelector("img");
    expect(img?.getAttribute("src")).toBe("/bilder/muraltengut.jpg");
    expect(img?.getAttribute("alt")).toBe("Muraltengut");
    expect(card.querySelector(".entry-card__tint")).toBeNull();
  });

  it("keeps the smiley when the image is not a local path", () => {
    const card = fallbackCard(template(), {
      id: "tp_a",
      titel: "Muraltengut",
      href: "/de/treffpunkt/muraltengut/",
      entitaet: "treffpunkt",
      bild: "https://cdn.example/a.jpg",
    }) as unknown as FakeEl;
    expect(card.querySelector("img")).toBeNull();
    expect(card.querySelector(".entry-card__tint")).not.toBeNull();
  });

  it("returns null without a template or without a title", () => {
    expect(fallbackCard(null, { titel: "x" })).toBeNull();
    expect(fallbackCard(template(), { href: "/x/" })).toBeNull();
  });
});

describe("armFollow", () => {
  const start = { x: 0, y: 0 };
  const parked = { x: 0, y: 40 };

  it("waits while the marker has not left its start", () => {
    expect(armFollow(start, parked, { x: 0, y: 0 })).toBe("wait");
  });

  it("follows once the marker is on the stem", () => {
    expect(armFollow(start, parked, { x: 0, y: 40 })).toBe("live");
  });

  it("reattaches when the pan stops partway or leaves the stem", () => {
    expect(armFollow(start, parked, { x: 0, y: 12 })).toBe("reattach");
    expect(armFollow(start, parked, { x: 30, y: -10 })).toBe("reattach");
  });
});

describe("followDelta and shiftPlaced", () => {
  it("moves the card and the stem by the same marker shift", () => {
    const card = { hidden: false, style: { left: "100px", top: "80px" } };
    const stem = { hidden: false, style: { left: "40px", top: "120px" } };
    const shift = followDelta({ x: 10, y: 20 }, { x: 25, y: 14 });
    shiftPlaced(card, shift.dx, shift.dy);
    shiftPlaced(stem, shift.dx, shift.dy);
    expect(shift).toEqual({ dx: 15, dy: -6 });
    expect(card.style).toEqual({ left: "115px", top: "74px" });
    expect(stem.style).toEqual({ left: "55px", top: "114px" });
    expect(
      Number.parseFloat(card.style.left) - Number.parseFloat(stem.style.left),
    ).toBe(60);
  });

  it("leaves a hidden stem where it is", () => {
    const stem = { hidden: true, style: { left: "1px", top: "2px" } };
    shiftPlaced(stem, 5, 5);
    expect(stem.style).toEqual({ left: "1px", top: "2px" });
  });
});

describe("panOffset and stemStyle", () => {
  it("moves the camera against the marker shift", () => {
    expect(panOffset({ dx: 0, dy: 40 })).toEqual([0, -40]);
    expect(panOffset({ dx: 12, dy: -30 })).toEqual([-12, 30]);
  });

  it("does not move the camera without a pan", () => {
    expect(panOffset(undefined)).toBeNull();
  });

  it("draws the stem at the marker's height after the pan", () => {
    expect(
      stemStyle(
        {
          mode: "anchored",
          side: "right",
          left: 0,
          top: 0,
          stem: { x: 100, w: 48 },
        },
        200,
        20,
      ),
    ).toEqual({ left: 100, top: 219, width: 48 });
    expect(
      stemStyle(
        {
          mode: "anchored",
          side: "left",
          left: 0,
          top: 0,
          stem: { x: 10, w: 48 },
        },
        200,
        undefined,
      ),
    ).toEqual({ left: 10, top: 199, width: 48 });
  });

  it("draws no stem when docked", () => {
    expect(
      stemStyle({ mode: "docked", left: 16, top: 300 }, 200, 0),
    ).toBeNull();
  });
});

describe("shiftCamera", () => {
  /** Flat map: 1px is 0.001 degrees, the center sits at 500/400. */
  function fakeMap() {
    const calls: Array<{ type: string; center: unknown; duration?: number }> =
      [];
    return {
      calls,
      project: ([lng, lat]: [number, number]) => ({
        x: 500 + (lng - 8) * 1000,
        y: 400 - (lat - 47) * 1000,
      }),
      getCenter: () => ({ lng: 8, lat: 47 }),
      unproject: ([x, y]: [number, number]) => ({
        lng: 8 + (x - 500) / 1000,
        lat: 47 - (y - 400) / 1000,
      }),
      easeTo(camera: { center: unknown; duration: number }) {
        calls.push({ type: "easeTo", ...camera });
      },
      jumpTo(camera: { center: unknown }) {
        calls.push({ type: "jumpTo", ...camera });
      },
    };
  }

  it("eases once by the pan, against the marker shift", () => {
    const map = fakeMap();
    shiftCamera(map, { dx: 0, dy: 40 }, false);
    expect(map.calls).toEqual([
      { type: "easeTo", center: { lng: 8, lat: 47.04 }, duration: 300 },
    ]);
  });

  it("jumps instead when the user wants less motion", () => {
    const map = fakeMap();
    shiftCamera(map, { dx: 12, dy: -30 }, true);
    expect(map.calls).toEqual([
      { type: "jumpTo", center: { lng: 7.988, lat: 46.97 } },
    ]);
  });

  it("stays put without a pan", () => {
    const map = fakeMap();
    shiftCamera(map, undefined, false);
    expect(map.calls).toEqual([]);
  });
});

describe("auswahlTopInset", () => {
  it("keeps clear of the paper fade over the fullscreen map", () => {
    // why: fullscreen fade ends at transparent 246px (wide) / 262px (narrow), not solid paper at 200/222.
    expect(auswahlTopInset(1440, true)).toBe(246);
    expect(auswahlTopInset(1024, true)).toBe(246);
    expect(auswahlTopInset(1023, true)).toBe(262);
    expect(auswahlTopInset(390, true)).toBe(262);
  });

  it("keeps the strip's fade when the map is not fullscreen", () => {
    expect(auswahlTopInset(1440, false)).toBe(246);
    expect(auswahlTopInset(390, false)).toBe(262);
  });
});

describe("filterBarInset", () => {
  it("ignores a hidden filter bar and keeps a bar that covers the map", () => {
    // why: a zero-height bar made the pin card inset the whole canvas, so the card docked off-screen.
    expect(filterBarInset(null, 800)).toBe(0);
    expect(filterBarInset({ top: 0, height: 0 }, 800)).toBe(0);
    expect(filterBarInset({ top: 740, height: 60 }, 800)).toBe(60);
    expect(filterBarInset({ top: 900, height: 60 }, 800)).toBe(0);
  });
});

function ortKarteHeadCard(): FakeEl {
  const card = new FakeEl("section", "ort-karte", { "data-ort-karte": "" });
  const kopf = new FakeEl("header", "ort-karte__kopf");
  kopf.append(
    new FakeEl("p", "ort-karte__titel", { "data-ort-titel": "" }),
    new FakeEl("p", "ort-karte__adresse", { "data-ort-adresse": "" }),
    new FakeEl("p", "ort-karte__zaehlzeile", { "data-ort-zaehlzeile": "" }),
  );
  card.append(kopf);
  const adresse = card.querySelector("[data-ort-adresse]") as FakeEl;
  adresse.hidden = true;
  return card;
}

describe("Ort-Karte head", () => {
  const read = (path: string) => readFileSync(join(webRoot, path), "utf8");

  it("ships the head without a neighbourhood marker in the template", () => {
    // why: the visible head is place name, one address line, then the count — no quartier link.
    const auswahl = read("src/components/KartenAuswahl.astro");
    const ortTemplate =
      /<template data-ort-karte-template>[\s\S]*?<\/template>/.exec(
        auswahl,
      )?.[0] ?? "";
    expect(ortTemplate).toContain("data-ort-adresse");
    expect(ortTemplate).not.toContain("data-ort-quartier");
    expect(ortTemplate).not.toContain("marker-link");
  });

  it("fills the stored address on one line and leaves quartier out of the head", () => {
    // why: adresse already includes the comma; the head must not add a second quartier row.
    const card = ortKarteHeadCard();
    fillOrtKarteKopf(card as unknown as Element, {
      titel: "GZ Wollishofen",
      adresse: "Bachstrasse 7, 8038 Zürich",
      zaehlzeile: "66 Aktivitäten an diesem Ort",
    });
    expect(card.querySelector("[data-ort-titel]")?.textContent).toBe(
      "GZ Wollishofen",
    );
    const adresse = card.querySelector("[data-ort-adresse]") as FakeEl;
    expect(adresse.textContent).toBe("Bachstrasse 7, 8038 Zürich");
    expect(adresse.hidden).toBe(false);
    expect(card.querySelector("[data-ort-zaehlzeile]")?.textContent).toBe(
      "66 Aktivitäten an diesem Ort",
    );
    expect(card.querySelector(".marker-link")).toBeNull();
    expect(card.querySelector("[data-ort-quartier]")).toBeNull();
  });
});

describe("live announcement", () => {
  it("names the pin and its type", () => {
    expect(pinAnsage("Muraltengut", "Treffpunkt")).toBe(
      "Muraltengut, Treffpunkt",
    );
    expect(pinAnsage("Muraltengut", "")).toBe("Muraltengut");
  });

  it("names the place and the count of its Aktivitäten", () => {
    expect(ortAnsage("GZ Wollishofen", 66)).toBe(
      "GZ Wollishofen, 66 Aktivitäten",
    );
  });

  it("ships a polite live line next to the pin dialog", () => {
    const markup = readFileSync(
      join(webRoot, "src/components/KartenAuswahl.astro"),
      "utf8",
    );
    expect(markup).toMatch(/aria-live="polite"[^>]*data-karte-auswahl-ansage/);
  });
});

describe("pin card markup and wiring", () => {
  const read = (path: string) => readFileSync(join(webRoot, path), "utf8");

  it("ships the fallback template with the classes of EntryCard.astro", () => {
    const card = read("src/components/EntryCard.astro");
    const auswahl = read("src/components/KartenAuswahl.astro");
    const pinVorlage =
      /<template data-karte-auswahl-vorlage>[\s\S]*?<\/template>/.exec(
        auswahl,
      )?.[0] ?? "";
    const shared = [
      "entry-card",
      "entry-card__media",
      "entry-card__body",
      "entry-card__foot",
      "entry-card__arrow",
      "entry-card__time",
    ];
    for (const name of shared) {
      expect(card).toContain(name);
      expect(pinVorlage).toContain(name);
    }
    expect(card).toContain("marker-link");
    expect(pinVorlage).not.toContain("marker-link");
    expect(auswahl).toContain("<template");
    expect(auswahl).toContain('role="dialog"');
    expect(auswahl).not.toContain("aria-modal");
  });

  it("offers the dialog as a slot on the map, never on the locator", () => {
    const karte = read("src/components/Karte.astro");
    expect(karte).toMatch(/mode !== "locator" && <slot name="auswahl"/);
  });

  it("keeps KartenAuswahl and its stylesheet out of Karte.astro", () => {
    const karte = read("src/components/Karte.astro");
    expect(karte).not.toMatch(/import\s+KartenAuswahl/);
    expect(karte).not.toContain("KartenAuswahl.astro");
    expect(karte).not.toContain("karte-auswahl.css");
  });

  it("does not pull liste.css in through KartenAuswahl", () => {
    const auswahl = read("src/components/KartenAuswahl.astro");
    expect(auswahl).toContain("karte-auswahl.css");
    expect(auswahl).not.toContain("liste.css");
  });

  it("fills the slot on the browse and hero maps only", () => {
    const withSlot = [
      ["src/components/KarteSeite.astro", 2],
      ["src/components/StartSeite.astro", 1],
      ["src/pages/de/kreis/[knr].astro", 1],
    ] as const;
    for (const [path, count] of withSlot) {
      const source = read(path);
      expect(source).toMatch(/import KartenAuswahl from/);
      expect(source.split('<KartenAuswahl slot="auswahl" />')).toHaveLength(
        count + 1,
      );
    }
    for (const path of [
      "src/pages/de/treffpunkt/[slug].astro",
      "src/pages/de/aktivitaet/[slug].astro",
    ]) {
      expect(read(path)).not.toContain("KartenAuswahl");
    }
  });

  it("lets the hidden attribute win over the dialog and stem display", () => {
    const css = read("src/styles/karte-auswahl.css");
    expect(css).toMatch(
      /\.karte-auswahl\[hidden\],\s*\.karte-auswahl__steg\[hidden\]\s*\{\s*display:\s*none;/,
    );
  });

  it("raises the media above the card's stretched link", () => {
    const css = read("src/styles/karte-auswahl.css");
    expect(css).toMatch(
      /\.karte-auswahl \.entry-card__media\s*\{[^}]*z-index:\s*([2-9]|\d{2,})/,
    );
  });

  it("lets clicks on the media fall through to the link, except on the close button", () => {
    const css = read("src/styles/karte-auswahl.css");
    expect(css).toMatch(
      /\.karte-auswahl \.entry-card__media\s*\{[^}]*pointer-events:\s*none/,
    );
    expect(css).toMatch(/\.karte-auswahl__zu\s*\{[^}]*pointer-events:\s*auto/);
  });

  it("keeps the dialog hidden when it closes", () => {
    const script = read("src/scripts/karte-auswahl.ts");
    expect(script).toMatch(
      /const close = \(\) => \{\s*stopFollow\(\);\s*stopFollow = \(\) => \{\};\s*dialog\.hidden = true;/,
    );
  });

  it("styles the close button 2.75rem, paper, 2px ink", () => {
    const css = read("src/styles/karte-auswahl.css");
    expect(css).toMatch(/\.karte-auswahl__zu\s*\{[^}]*2\.75rem/);
    expect(css).toMatch(/\.karte-auswahl__zu\s*\{[^}]*border:\s*2px solid/);
  });

  it("places time and type chips on the photo with the chip face", () => {
    const css = read("src/styles/karte-auswahl.css");
    const listeCss = read("src/styles/liste.css");
    const gridTime =
      /\.entry-card__time\s*\{([^}]*)\}/.exec(listeCss)?.[1] ?? "";
    expect(gridTime).toContain("top: 0.75rem;");
    expect(gridTime).toContain("right: 0.75rem;");

    const typ = /\.karte-auswahl__typ\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    const time =
      /\.karte-auswahl \.entry-card__time\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";

    expect(typ).toContain("background: var(--color-paper");
    expect(typ).toContain("color: var(--color-ink");
    expect(typ).toContain("font-size: 0.875rem");
    expect(typ).toContain("font-weight: 900");
    expect(typ).toContain("line-height: 1.2");
    expect(typ).toContain("padding: 0.15rem 0.4rem");
    expect(typ).toContain("border-radius: 0");
    expect(typ).toContain("border: 0");
    expect(typ).toContain("outline: none");
    expect(typ).not.toMatch(/border:\s*1px/);
    expect(typ).toContain("inset-block-end: 0.75rem");
    expect(typ).toContain("inset-inline-start: 0.75rem");
    expect(typ).not.toContain("inset-block-start:");

    expect(time).toContain("inset-block-start: 0.75rem");
    expect(time).toContain("inset-inline-start: 0.75rem");
    expect(time).toContain("padding: 0.15rem 0.4rem");
    expect(time).not.toContain("calc(0.75rem + 2.75rem");
    expect(gridTime).toContain("font-variant-numeric: tabular-nums");
  });

  it("opens the pin card from the client for single pins only", () => {
    const client = read("src/scripts/karte-client.ts");
    expect(client).toContain("bindAuswahl");
    expect(client).toContain("isSinglePin");
  });

  it("routes every pin tap through the fullscreen selection and closes on bare map", () => {
    const client = read("src/scripts/karte-client.ts");
    expect(client).toContain("vollbild.selectAuswahl");
    expect(client).toContain("bindLeereKarteSchliesst");
    // why: the card moves the camera once, with easeTo or jumpTo, never panBy.
    expect(client).not.toContain("panBy");
    expect(read("src/scripts/karte-auswahl.ts")).not.toContain("panBy");
  });

  it("clamps the pin-card description to two lines below 64rem", () => {
    const css = read("src/styles/karte-auswahl.css");
    const listeCss = read("src/styles/liste.css");
    const desc =
      /@media\s*\(\s*max-width:\s*63\.999rem\s*\)[\s\S]*\.karte-auswahl\s+\.entry-card__body\s*>\s*p\s*\{([^}]*)\}/.exec(
        css,
      )?.[1] ?? "";
    expect(desc).toContain("display: -webkit-box");
    expect(desc).toContain("-webkit-box-orient: vertical");
    expect(desc).toContain("-webkit-line-clamp: 2");
    expect(desc).toContain("line-clamp: 2");
    expect(desc).toContain("overflow: hidden");

    const gridDesc =
      /\.entry-card__body\s*>\s*p\s*\{([^}]*)\}/.exec(listeCss)?.[1] ?? "";
    expect(gridDesc).not.toContain("line-clamp");
    expect(gridDesc).not.toContain("-webkit-line-clamp");
  });
});

describe("ressourcePinCard", () => {
  const props = {
    id: "rs_nbh",
    entitaet: "ressource",
    titel: "Nachbarschaftshilfe Enge",
    href: "https://www.nachbarschaftshilfe.ch/enge",
    kurztext: "Begleitung und Einkäufe im Quartier.",
    ziel: "nachbarschaftshilfe.ch",
  };

  it("builds the compact card: chip, close, title, text and website button", () => {
    const built = ressourcePinCard(props, doc);
    expect(built).not.toBeNull();
    const card = built?.card as unknown as FakeEl;
    expect(card.className).toBe("ressource-pin");
    expect(card.querySelector(".ressource-pin__chip")?.textContent).toBe(
      "Ressource",
    );
    expect(card.querySelector(".karte-auswahl__zu")?.tag).toBe("button");
    const title = built?.title as unknown as FakeEl;
    expect(title.tag).toBe("h2");
    expect(title.id).toBe(TITLE_ID);
    expect(title.textContent).toBe("Nachbarschaftshilfe Enge");
    expect(card.querySelector(".ressource-pin__text")?.textContent).toBe(
      "Begleitung und Einkäufe im Quartier.",
    );
    const link = card.querySelector(".ressource-pin__ziel");
    expect(link?.tag).toBe("a");
    expect(link?.getAttribute("href")).toBe(
      "https://www.nachbarschaftshilfe.ch/enge",
    );
    expect(link?.querySelector("span")?.textContent).toBe(
      "nachbarschaftshilfe.ch",
    );
    expect(link?.querySelector(".visually-hidden")?.textContent).toBe(
      ", Website von Nachbarschaftshilfe Enge",
    );
  });

  it("leaves out the text without one and names a page link plainly", () => {
    const card = ressourcePinCard(
      {
        ...props,
        kurztext: undefined,
        ziel: undefined,
        href: "/de/ressource/nbh/",
      },
      doc,
    )?.card as unknown as FakeEl;
    expect(card.querySelector(".ressource-pin__text")).toBeNull();
    expect(
      card.querySelector(".ressource-pin__ziel")?.querySelector("span")
        ?.textContent,
    ).toBe("Mehr erfahren");
    expect(
      card
        .querySelector(".ressource-pin__ziel")
        ?.querySelector(".visually-hidden")?.textContent,
    ).toBe(" über Nachbarschaftshilfe Enge");
  });

  it("needs a title and a link", () => {
    expect(ressourcePinCard({ ...props, href: undefined }, doc)).toBeNull();
    expect(ressourcePinCard({ ...props, titel: undefined }, doc)).toBeNull();
  });
});

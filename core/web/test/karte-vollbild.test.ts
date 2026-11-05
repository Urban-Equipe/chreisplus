import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CameraConfig } from "../src/lib/karte/camera";
import { vollbildCameraFor } from "../src/lib/karte/layout";
import {
  auswahlValue,
  bindKarteVollbild,
  clusterHoverPointer,
  featureCollectionBounds,
  fullscreenFrameBounds,
  fullscreenFrameShouldWait,
  hrefOpensKarteVoll,
  needsFullscreenRefit,
  neigungToggleName,
  parseAuswahl,
  pinClickAction,
  readAuswahl,
  sameAuswahl,
  setCoveredInert,
  setMapGestures,
  swipeClosesAuswahl,
  VOLLBILD_GESTURES,
  type VollbildMap,
  vollbildFitMaxZoom,
  withAuswahlParam,
  withKarteVollParam,
} from "../src/scripts/karte-vollbild";
import { webRoot } from "./helpers/build-harness";

const zurichCamera: CameraConfig = {
  stadt: { breit: -10, schmal: -10 },
  kreis: new Map([[2, { breit: 78, schmal: -12 }]]),
};

describe("fullscreen camera", () => {
  it("names the 2D control with its visible label and the next action", () => {
    // why: the accessible name was only “Neigung ausschalten”, so it dropped the visible “2D”.
    expect(neigungToggleName(false)).toBe("2D, Neigung ausschalten");
    expect(neigungToggleName(true)).toBe("2D, Neigung einschalten");
  });

  it("takes covered results out of the tab order while the map is fullscreen", () => {
    // why: Tab reached result links painted under the fullscreen canvas.
    const attrs: string[] = [];
    const removed: string[] = [];
    const host = {
      setAttribute(name: string, value: string) {
        attrs.push(`${name}=${value}`);
      },
      removeAttribute(name: string) {
        removed.push(name);
      },
    };
    setCoveredInert([host], true);
    setCoveredInert([host], false);
    expect(attrs).toEqual(["inert="]);
    expect(removed).toEqual(["inert"]);
  });

  it("keeps zoom 16 when the strip closes and 15 while it is open", () => {
    // why: closing always fitted at 15, so a Quartier that opened at 16 jumped back out.
    expect(vollbildFitMaxZoom(true)).toBe(15);
    expect(vollbildFitMaxZoom(false)).toBe(16);
  });

  it("waits until idle when sources are still settling", () => {
    expect(fullscreenFrameShouldWait({ loaded: () => false })).toBe(true);
    expect(fullscreenFrameShouldWait({ loaded: () => true })).toBe(false);
    expect(fullscreenFrameShouldWait({})).toBe(false);
  });

  it("retries a null fit after the wrap is already viewport tall", () => {
    // why: the wrap is 100dvh before the canvas is, so a tall wrap must still retry.
    expect(needsFullscreenRefit(null)).toBe(true);
    expect(needsFullscreenRefit({ zoom: 12 })).toBe(false);
    expect(needsFullscreenRefit(undefined)).toBe(true);
  });

  it("uses vollbild pitch and padding, and pitch 0 when reduced motion is on", () => {
    expect(
      vollbildCameraFor({
        kreis: 2,
        canvasPx: 1440,
        config: zurichCamera,
        reducedMotion: false,
      }),
    ).toEqual({
      bearing: 78,
      pitch: 45,
      padding: { top: 290, right: 160, bottom: 230, left: 160 },
    });
    expect(
      vollbildCameraFor({
        kreis: 2,
        canvasPx: 390,
        config: zurichCamera,
        reducedMotion: false,
      }),
    ).toEqual({
      bearing: -12,
      pitch: 38,
      padding: { top: 230, right: 50, bottom: 190, left: 50 },
    });
    expect(
      vollbildCameraFor({
        kreis: null,
        canvasPx: 1440,
        config: zurichCamera,
        reducedMotion: false,
      }).bearing,
    ).toBe(-10);
    expect(
      vollbildCameraFor({
        kreis: 2,
        canvasPx: 1440,
        config: zurichCamera,
        reducedMotion: true,
      }).pitch,
    ).toBe(0);
    expect(
      vollbildCameraFor({
        kreis: 2,
        canvasPx: 1440,
        config: zurichCamera,
        reducedMotion: false,
        flat: true,
      }).pitch,
    ).toBe(0);
  });
});

describe("fullscreen frame bounds", () => {
  const kreis2: [[number, number], [number, number]] = [
    [8.5006, 47.3202],
    [8.5539, 47.3695],
  ];
  const city: [[number, number], [number, number]] = [
    [8.45, 47.32],
    [8.58, 47.43],
  ];
  const outlier: [number, number] = [8.52, 47.948];

  it("frames the filtered Kreis, and otherwise only pins inside the city", () => {
    // why: pin bounds pulled the opening camera out to a mislocated point, and the city box is wider than the Kreis.
    expect(
      fullscreenFrameBounds({
        kreisBounds: kreis2,
        outlineBounds: [
          [8.51, 47.33],
          [8.54, 47.36],
        ],
        pins: [[8.51, 47.34], outlier],
        city,
      }),
    ).toEqual(kreis2);
    expect(
      fullscreenFrameBounds({
        kreisBounds: null,
        outlineBounds: [
          [8.51, 47.33],
          [8.54, 47.36],
        ],
        pins: [outlier],
        city,
      }),
    ).toEqual([
      [8.51, 47.33],
      [8.54, 47.36],
    ]);
    expect(
      fullscreenFrameBounds({
        kreisBounds: null,
        outlineBounds: null,
        pins: [[8.51, 47.34], [8.56, 47.4], outlier],
        city,
      }),
    ).toEqual([
      [8.51, 47.34],
      [8.56, 47.4],
    ]);
    expect(
      fullscreenFrameBounds({
        kreisBounds: null,
        outlineBounds: null,
        pins: [outlier],
        city,
      }),
    ).toBeNull();
    expect(
      featureCollectionBounds({
        features: [
          {
            geometry: {
              coordinates: [
                [
                  [8.5006, 47.3202],
                  [8.5539, 47.3202],
                  [8.5539, 47.3695],
                  [8.5006, 47.3695],
                  [8.5006, 47.3202],
                ],
              ],
            },
          },
        ],
      }),
    ).toEqual(kreis2);
  });
});

describe("fullscreen url", () => {
  it("adds and removes only karte=voll", () => {
    expect(withKarteVollParam("/de/karte/treffpunkt/?foo=1#satz", true)).toBe(
      "/de/karte/treffpunkt/?foo=1&karte=voll#satz",
    );
    expect(
      withKarteVollParam("/de/karte/treffpunkt/?foo=1&karte=voll#satz", false),
    ).toBe("/de/karte/treffpunkt/?foo=1#satz");
    expect(hrefOpensKarteVoll("/de/karte/treffpunkt/?karte=voll")).toBe(true);
    expect(hrefOpensKarteVoll("/de/karte/treffpunkt/?karte=halb")).toBe(false);
    expect(hrefOpensKarteVoll("/de/karte/treffpunkt/")).toBe(false);
  });
});

describe("auswahl url", () => {
  it("writes a pin id and an ort key, encoded", () => {
    expect(
      withAuswahlParam("/de/karte/?karte=voll", { kind: "pin", id: "ab12" }),
    ).toBe("/de/karte/?karte=voll&auswahl=ab12");
    expect(
      withAuswahlParam("/de/karte/?karte=voll", { kind: "ort", ort: "tp1" }),
    ).toBe("/de/karte/?karte=voll&auswahl=ort-tp1");
    expect(
      withAuswahlParam("/k/?karte=voll#satz", {
        kind: "ort",
        ort: "geo:47.31,8.52",
      }),
    ).toBe("/k/?karte=voll&auswahl=ort-geo%3A47.31%2C8.52#satz");
  });

  it("replaces and drops only auswahl", () => {
    const url = "/k/?foo=1&karte=voll&auswahl=a#satz";
    expect(withAuswahlParam(url, { kind: "pin", id: "b" })).toBe(
      "/k/?foo=1&karte=voll&auswahl=b#satz",
    );
    expect(withAuswahlParam(url, null)).toBe("/k/?foo=1&karte=voll#satz");
  });

  it("reads the same refs back, geo: keys included", () => {
    for (const ref of [
      { kind: "pin", id: "ab12" },
      { kind: "ort", ort: "tp1" },
      { kind: "ort", ort: "geo:47.31,8.52" },
    ] as const) {
      const href = withAuswahlParam("/k/?karte=voll", ref);
      expect(readAuswahl(href)).toEqual(ref);
      expect(parseAuswahl(auswahlValue(ref))).toEqual(ref);
    }
  });

  it("reads nothing from an empty or bare value", () => {
    expect(readAuswahl("/k/?karte=voll")).toBeNull();
    expect(readAuswahl("/k/?karte=voll&auswahl=")).toBeNull();
    expect(parseAuswahl("ort-")).toBeNull();
    expect(parseAuswahl(null)).toBeNull();
  });

  it("compares refs by their value", () => {
    expect(sameAuswahl(null, null)).toBe(true);
    expect(sameAuswahl({ kind: "pin", id: "a" }, null)).toBe(false);
    expect(
      sameAuswahl({ kind: "ort", ort: "a" }, { kind: "ort", ort: "a" }),
    ).toBe(true);
    expect(
      sameAuswahl({ kind: "ort", ort: "a" }, { kind: "pin", id: "a" }),
    ).toBe(false);
  });

  it("drops auswahl with karte when the map closes", () => {
    // why: a card only exists on the fullscreen map.
    expect(withKarteVollParam("/k/?karte=voll&auswahl=a#satz", false)).toBe(
      "/k/#satz",
    );
  });
});

describe("swipe to close", () => {
  it("closes from 60px down on a narrow screen only", () => {
    expect(swipeClosesAuswahl({ dy: 60, narrow: true })).toBe(true);
    expect(swipeClosesAuswahl({ dy: 59, narrow: true })).toBe(false);
    expect(swipeClosesAuswahl({ dy: -80, narrow: true })).toBe(false);
    expect(swipeClosesAuswahl({ dy: 200, narrow: false })).toBe(false);
  });
});

describe("fullscreen gestures and pins", () => {
  it("turns the strip gestures back on, and off again when closed", () => {
    expect([...VOLLBILD_GESTURES]).toEqual([
      "dragPan",
      "scrollZoom",
      "touchZoomRotate",
      "keyboard",
      "doubleClickZoom",
      "boxZoom",
      "dragRotate",
      "touchPitch",
    ]);
    const state = Object.fromEntries(
      VOLLBILD_GESTURES.map((name) => [name, false]),
    );
    const map = Object.fromEntries(
      VOLLBILD_GESTURES.map((name) => [
        name,
        {
          enable() {
            state[name] = true;
          },
          disable() {
            state[name] = false;
          },
        },
      ]),
    ) as Parameters<typeof setMapGestures>[0];
    setMapGestures(map, true);
    expect(Object.values(state).every(Boolean)).toBe(true);
    setMapGestures(map, false);
    expect(Object.values(state).some(Boolean)).toBe(false);
  });

  it("opens fullscreen from a strip pin click, then the typed popup", () => {
    // why: a tap on the closed strip used to be ignored. It now opens the
    // fullscreen map with the selection, so the action is no longer "ignore".
    expect(
      pinClickAction({ strip: true, fullscreen: false, hasCardTarget: true }),
    ).toBe("vollbild");
    expect(
      pinClickAction({ strip: true, fullscreen: false, hasCardTarget: false }),
    ).toBe("vollbild");
    expect(
      pinClickAction({ strip: true, fullscreen: true, hasCardTarget: true }),
    ).toBe("popup");
    expect(
      pinClickAction({ strip: false, fullscreen: false, hasCardTarget: true }),
    ).toBe("card");
    expect(
      pinClickAction({ strip: false, fullscreen: true, hasCardTarget: true }),
    ).toBe("popup");
    expect(
      pinClickAction({ strip: false, fullscreen: false, hasCardTarget: false }),
    ).toBe("popup");
  });

  it("shows a pointer on a closed-strip stack and not on a mixed cluster", () => {
    // why: mouseenter skipped every cluster, so a stack that opens the Ort-Karte kept the default cursor.
    expect(clusterHoverPointer({ action: "vollbild", stack: true })).toBe(true);
    expect(clusterHoverPointer({ action: "vollbild", stack: false })).toBe(
      false,
    );
    expect(clusterHoverPointer({ action: "popup", stack: false })).toBe(true);
  });
});

describe("fullscreen css", () => {
  const css = readFileSync(join(webRoot, "src/styles/karte.css"), "utf8");
  const client = readFileSync(
    join(webRoot, "src/scripts/karte-vollbild.ts"),
    "utf8",
  );

  it("fixes the strip to the viewport and locks scroll on html", () => {
    expect(css).toMatch(
      /\.karte-wrap--streifen\.karte-wrap--vollbild\s*\{[^}]*position:\s*fixed/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--streifen\.karte-wrap--vollbild\s*\{[^}]*inset:\s*0/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--streifen\.karte-wrap--vollbild\s*\{[^}]*height:\s*100dvh/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--streifen\.karte-wrap--vollbild\s*\{[^}]*transform:\s*none/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--streifen\.karte-wrap--vollbild\s*\{[^}]*z-index:\s*[0-3]\b/s,
    );
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s*\{[^}]*overflow:\s*hidden/s,
    );
  });

  it("lets the fullscreen map take the gestures the strip handed to the page", () => {
    expect(css).toMatch(
      /\.karte-wrap--streifen\.karte-wrap--vollbild\s*\{[^}]*touch-action:\s*none/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--streifen\.karte-wrap--vollbild \.karte-canvas\s*\{[^}]*touch-action:\s*none/s,
    );
    // why: the strip's paper fade also covers the fullscreen header, measured from the viewport top.
    expect(css).toMatch(
      /\.karte-wrap--streifen\.karte-wrap--vollbild::before[\s\S]*?\{[^}]*222px/,
    );
    expect(css).toMatch(
      /@media \(min-width:\s*64rem\)[\s\S]*\.karte-wrap--streifen\.karte-wrap--vollbild::before[\s\S]*?\{[^}]*200px/,
    );
    expect(css).not.toMatch(
      /\.karte-wrap--streifen\.karte-wrap--vollbild::before\s*\{[^}]*content:\s*none/s,
    );
  });

  it("keeps the sentence and the filter bar above the map", () => {
    // why: fullscreen used to switch the sentence to position relative, so it jumped onto the pins.
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.satz-titel\s*\{[^}]*position:\s*absolute/s,
    );
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.satz-titel\s*\{[^}]*z-index:\s*[5-9]/s,
    );
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.filter-leiste\s*\{[^}]*position:\s*fixed/s,
    );
    expect(css).toMatch(
      /html:has\(\.karte-wrap--vollbild\)\s+\.filter-leiste\s*\{[^}]*bottom:\s*0/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--streifen\.karte-wrap--vollbild \.karte-streifen__weit\s*\{[^}]*--filter-leiste/s,
    );
  });

  it("fits the fullscreen camera to the pin bounds after the canvas is the viewport", () => {
    // why: cameraForBounds on the closed strip framed the wider region, and heroes replaced pin bounds with initialBounds.
    expect(client).toContain("fitBounds");
    expect(client).toContain("getBoundingClientRect().height");
    const mount = readFileSync(
      join(webRoot, "src/scripts/karte-client.ts"),
      "utf8",
    );
    expect(mount).not.toContain(
      "areaBounds = new maplibregl.LngLatBounds(opts.initialBounds)",
    );
  });

  it("sets the fullscreen flag and the karte=voll query in the controller", () => {
    expect(client).toContain('setAttribute("data-karte-vollbild", "true")');
    expect(client).toContain('searchParams.set("karte", "voll")');
    expect(client).toContain("Karte verkleinern");
    expect(client).toContain("scrollTo");
  });
});

describe("closed strip zoom", () => {
  function closedHandle(args: {
    map: Omit<VollbildMap, (typeof VOLLBILD_GESTURES)[number]>;
    closedZoom?: (fittedZoom: number) => number;
  }) {
    const rect = () => ({
      height: 800,
      width: 390,
      top: 0,
      left: 0,
      right: 390,
      bottom: 800,
    });
    const gestures = Object.fromEntries(
      VOLLBILD_GESTURES.map((name) => [name, { enable() {}, disable() {} }]),
    );
    return bindKarteVollbild({
      win: {
        innerHeight: 844,
        innerWidth: 390,
        scrollY: 0,
        scrollTo() {},
        location: { href: "https://example.test/de/karte/treffpunkt/" },
        history: {
          state: null,
          pushState() {},
          replaceState() {},
          go() {},
          back() {},
        },
        document: { querySelectorAll: () => [], querySelector: () => null },
        addEventListener() {},
      } as unknown as Window,
      wrap: { getBoundingClientRect: rect } as unknown as HTMLElement,
      container: { getBoundingClientRect: rect } as unknown as HTMLElement,
      button: { addEventListener() {} } as unknown as HTMLButtonElement,
      map: { ...gestures, ...args.map } as VollbildMap,
      cameraFor: () => ({
        bearing: -10,
        pitch: 55,
        padding: { top: 271, right: 24, bottom: 24, left: 24 },
      }),
      bounds: () => [
        [8.45, 47.32],
        [8.58, 47.43],
      ],
      toggleGestures: false,
      reducedMotion: () => false,
      closedZoom: args.closedZoom,
    });
  }

  it("ends the close on the city zoom floor instead of easing past it", () => {
    // why: frame() fitted the strip and skipped the floor, so Back zoomed out past the city.
    const moves: Array<{ zoom?: number; duration?: number }> = [];
    let fitted = false;
    const handle = closedHandle({
      map: {
        loaded: () => true,
        resize() {},
        cameraForBounds: () => ({ center: { lng: 8.54, lat: 47.37 }, zoom: 9 }),
        fitBounds() {
          fitted = true;
        },
        easeTo(camera: { zoom?: number; duration?: number }) {
          moves.push(camera);
        },
        jumpTo(camera: { zoom?: number }) {
          moves.push(camera);
        },
      },
      closedZoom: (zoom) => zoom + 1.5,
    });
    handle.frame(true);
    expect(fitted).toBe(false);
    expect(moves).toEqual([
      expect.objectContaining({
        zoom: 10.5,
        duration: 300,
        bearing: -10,
        pitch: 55,
      }),
    ]);
    expect(moves[0]).toMatchObject({
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    const mount = readFileSync(
      join(webRoot, "src/scripts/karte-client.ts"),
      "utf8",
    );
    expect(mount).toContain("closedZoom: closedStripZoom");
  });

  it("clears fullscreen padding before the closed fit", () => {
    // why: omitting padding left the fullscreen insets on the strip, and the fit counted them too.
    const order: string[] = [];
    let easedPadding: unknown;
    const handle = closedHandle({
      map: {
        loaded: () => true,
        resize() {},
        getPadding: () => ({ top: 230, right: 50, bottom: 190, left: 50 }),
        cameraForBounds() {
          order.push("fit");
          return { center: { lng: 8.54, lat: 47.37 }, zoom: 9 };
        },
        fitBounds() {},
        easeTo(camera: { padding?: unknown }) {
          order.push("ease");
          easedPadding = camera.padding;
        },
        jumpTo() {
          order.push("clear");
        },
      },
      closedZoom: (zoom) => zoom + 1,
    });
    handle.frame(true);
    expect(order).toEqual(["clear", "fit", "ease"]);
    expect(easedPadding).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
  });

  it("keeps the plain strip fit when the floor is not higher", () => {
    let fitted = false;
    const jumps: number[] = [];
    const handle = closedHandle({
      map: {
        loaded: () => true,
        resize() {},
        getZoom: () => 12,
        cameraForBounds: () => ({ zoom: 12 }),
        fitBounds() {
          fitted = true;
        },
        easeTo() {},
        jumpTo(camera: { zoom?: number }) {
          if (typeof camera.zoom === "number") jumps.push(camera.zoom);
        },
      },
      closedZoom: (zoom) => zoom,
    });
    handle.frame(false);
    expect(fitted).toBe(true);
    expect(jumps).toEqual([]);
  });
});

describe("map history", () => {
  it("does not count a pending Back again when Escape closes the map", () => {
    // why: the second Escape still saw the card entry and history.go walked off the page.
    const deltas: number[] = [];
    const popstates: Array<() => void> = [];
    const keys: Array<
      (event: { key: string; preventDefault(): void }) => void
    > = [];
    let onClick = () => {};
    const start = "https://example.test/de/karte/treffpunkt/";
    const stack: Array<{ state: object | null; url: string }> = [
      { state: null, url: start },
    ];
    let index = 0;
    const loc = { href: start };
    const rect = () => ({
      height: 900,
      width: 390,
      top: 0,
      left: 0,
      right: 390,
      bottom: 900,
    });
    const gestures = Object.fromEntries(
      VOLLBILD_GESTURES.map((name) => [name, { enable() {}, disable() {} }]),
    );
    const handle = bindKarteVollbild({
      win: {
        innerHeight: 900,
        innerWidth: 390,
        scrollY: 0,
        scrollTo() {},
        queueMicrotask,
        location: loc,
        history: {
          get state() {
            return stack[index]?.state ?? null;
          },
          pushState(state: object, _title: string, url: string) {
            stack.splice(index + 1);
            stack.push({ state, url });
            index += 1;
            loc.href = url;
          },
          replaceState(state: object, _title: string, url: string) {
            const current = stack[index];
            if (!current) return;
            current.state = state ?? current.state;
            current.url = url;
            loc.href = url;
          },
          back() {
            deltas.push(-1);
          },
          go(delta: number) {
            deltas.push(delta);
          },
        },
        document: {
          querySelectorAll: () => [],
          querySelector: () => null,
        },
        addEventListener(type: string, fn: () => void) {
          if (type === "popstate") popstates.push(fn);
          if (type === "keydown") keys.push(fn);
        },
      } as unknown as Window,
      wrap: {
        classList: { add() {}, remove() {} },
        getBoundingClientRect: rect,
      } as unknown as HTMLElement,
      container: {
        classList: { add() {}, remove() {} },
        getBoundingClientRect: rect,
        setAttribute() {},
        removeAttribute() {},
        getAttribute: () => "0",
        focus() {},
      } as unknown as HTMLElement,
      button: {
        childNodes: [],
        append() {},
        focus() {},
        addEventListener(type: string, fn: () => void) {
          if (type === "click") onClick = fn;
        },
      } as unknown as HTMLButtonElement,
      map: {
        ...gestures,
        loaded: () => true,
        resize() {},
        fitBounds() {},
        easeTo() {},
        jumpTo() {},
      } as unknown as VollbildMap,
      cameraFor: () => ({
        bearing: -10,
        pitch: 55,
        padding: { top: 271, right: 24, bottom: 24, left: 24 },
      }),
      bounds: () => [
        [8.45, 47.32],
        [8.58, 47.43],
      ],
      toggleGestures: false,
      reducedMotion: () => false,
    });
    onClick();
    handle.selectAuswahl({ kind: "pin", id: "tp-1" });
    const keydown = { key: "Escape", preventDefault() {} };
    for (const press of keys) press(keydown);
    for (const press of keys) press(keydown);
    expect(deltas).toEqual([-1, -1]);
  });
});

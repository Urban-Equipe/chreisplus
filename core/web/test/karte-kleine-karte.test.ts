import { describe, expect, it } from "vitest";
import { freeAreaPadding, PIN_MARGIN } from "../src/lib/karte/camera";
import {
  CLUSTER_RADIUS_STOPS,
  clusterRadiusStops,
  fadeBelowText,
  NARROW_CLUSTER_MAX_RADIUS,
  setSmallMapHidden,
} from "../src/scripts/karte-client";
import {
  bindKarteVollbild,
  VOLLBILD_GESTURES,
  type VollbildMap,
} from "../src/scripts/karte-vollbild";

const base = { top: 16, right: 16, bottom: 72, left: 16 };

describe("freeAreaPadding", () => {
  it("keeps the base padding without a fade or a cover", () => {
    expect(freeAreaPadding(base)).toEqual(base);
    expect(freeAreaPadding(base, { fadePx: 0 })).toEqual(base);
  });

  it("pushes the top below the measured fade plus the pin margin", () => {
    // why: the pins have to fill the free area under the sentence, not hide in its fade.
    expect(freeAreaPadding(base, { fadePx: 200.4 }).top).toBe(200 + PIN_MARGIN);
    expect(freeAreaPadding({ ...base, top: 300 }, { fadePx: 100 }).top).toBe(
      300,
    );
  });

  it("adds the filter bar that covers the bottom of a fullscreen map", () => {
    expect(freeAreaPadding(base, { coverBottomPx: 60 }).bottom).toBe(132);
    expect(freeAreaPadding(base, { coverBottomPx: -5 }).bottom).toBe(72);
  });
});

describe("fadeBelowText", () => {
  it("ends the fade 16px under the sentence, measured from the map top", () => {
    expect(fadeBelowText(100, 300)).toBe(216);
    expect(fadeBelowText(0, 120.6)).toBe(137);
  });

  it("is 0 when the sentence ends above the map", () => {
    expect(fadeBelowText(400, 100)).toBe(0);
  });
});

describe("clusterRadiusStops", () => {
  it("keeps the wide stops and caps the narrow discs", () => {
    // why: four-digit clusters of 60px covered half a phone strip.
    expect(clusterRadiusStops(false)).toBe(CLUSTER_RADIUS_STOPS);
    const narrow = clusterRadiusStops(true);
    expect(narrow.length).toBeGreaterThan(0);
    for (const stop of narrow) {
      expect(stop.radius).toBeLessThanOrEqual(NARROW_CLUSTER_MAX_RADIUS);
    }
    const radii = narrow.map((stop) => stop.radius);
    expect(new Set(radii).size).toBe(radii.length);
  });
});

describe("setSmallMapHidden", () => {
  function fakeWrap() {
    const attrs = new Map<string, string>();
    const infoAttrs = new Map<string, string>();
    const info = {
      tabIndex: 0,
      removeAttribute(name: string) {
        infoAttrs.delete(name);
        if (name === "tabindex") info.tabIndex = 0;
      },
    };
    const wrap = {
      setAttribute: (name: string, value: string) => attrs.set(name, value),
      removeAttribute: (name: string) => attrs.delete(name),
      querySelector: () => info,
    };
    return { wrap: wrap as unknown as HTMLElement, attrs, info };
  }

  it("hides the small map from screen readers and the tab order, and shows it in fullscreen", () => {
    // why: the map gives screen reader users nothing the list does not; they skip it.
    const { wrap, attrs, info } = fakeWrap();
    setSmallMapHidden(wrap, true);
    expect(attrs.get("aria-hidden")).toBe("true");
    expect(info.tabIndex).toBe(-1);
    setSmallMapHidden(wrap, false);
    expect(attrs.has("aria-hidden")).toBe(false);
    expect(info.tabIndex).toBe(0);
    expect(() => setSmallMapHidden(null, true)).not.toThrow();
  });
});

describe("openCentredOn", () => {
  it("opens fullscreen and centres the usual fit on the clicked spot", () => {
    const calls: Array<{ type: string; arg: unknown }> = [];
    let onClick: () => void = () => {};
    const rect = () => ({
      height: 844,
      width: 390,
      top: 0,
      left: 0,
      right: 390,
      bottom: 844,
    });
    const gestures = Object.fromEntries(
      VOLLBILD_GESTURES.map((name) => [name, { enable() {}, disable() {} }]),
    );
    const handle = bindKarteVollbild({
      win: {
        innerHeight: 844,
        innerWidth: 390,
        scrollY: 0,
        scrollTo() {},
        queueMicrotask() {},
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
      wrap: {
        getBoundingClientRect: rect,
        classList: { add() {}, remove() {} },
      } as unknown as HTMLElement,
      container: {
        getBoundingClientRect: rect,
        setAttribute() {},
        getAttribute: () => null,
        removeAttribute() {},
        focus() {},
      } as unknown as HTMLElement,
      button: {
        addEventListener(_type: string, listener: () => void) {
          onClick = listener;
        },
        click: () => onClick(),
        childNodes: [],
        append() {},
        setAttribute() {},
        querySelector: () => null,
      } as unknown as HTMLButtonElement,
      map: {
        ...gestures,
        loaded: () => true,
        resize() {},
        fitBounds(_bounds: unknown, options: unknown) {
          calls.push({ type: "fit", arg: options });
        },
        easeTo(camera: unknown) {
          calls.push({ type: "ease", arg: camera });
        },
        jumpTo() {},
      } as unknown as VollbildMap,
      cameraFor: () => ({
        bearing: -10,
        pitch: 30,
        padding: { top: 16, right: 72, bottom: 72, left: 16 },
      }),
      bounds: () => [
        [8.45, 47.32],
        [8.58, 47.43],
      ],
      toggleGestures: false,
      reducedMotion: () => false,
    });
    const spot = { lng: 8.53, lat: 47.38 };
    handle.openCentredOn(spot);
    expect(handle.isOpen()).toBe(true);
    expect(calls.map((call) => call.type)).toEqual(["fit", "ease"]);
    expect(calls[0]?.arg).toMatchObject({ duration: 0 });
    expect(calls[1]?.arg).toMatchObject({ center: spot });
  });
});

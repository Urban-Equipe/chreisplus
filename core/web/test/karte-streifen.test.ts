import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { CameraConfig } from "../src/lib/karte/camera";
import {
  cameraConfigFromJson,
  cameraWidthFor,
  kartePinsClickable,
  karteShowsNavigationControl,
  resolveKarteLayout,
  STRIP_MAP_GESTURES,
  stripCameraFor,
  stripFitBoundsOptions,
  stripForwardsTouchMove,
} from "../src/lib/karte/layout";
import { viewportFadePx } from "../src/lib/karte/viewport-cards";
import { webRoot } from "./helpers/build-harness";

const zurichCamera: CameraConfig = {
  stadt: { breit: -10, schmal: -10 },
  kreis: new Map([[2, { breit: 78, schmal: -12 }]]),
};

describe("resolveKarteLayout", () => {
  it("uses a strip only for browse when layout is omitted", () => {
    expect(resolveKarteLayout("browse", undefined)).toBe("streifen");
    expect(resolveKarteLayout("area", undefined)).toBeNull();
  });

  it("lets an explicit layout win, including a strip on an area map", () => {
    expect(resolveKarteLayout("area", "streifen")).toBe("streifen");
    expect(resolveKarteLayout("area", "locator")).toBe("locator");
  });

  it("keeps the locator when layout is omitted", () => {
    expect(resolveKarteLayout("locator", undefined)).toBe("locator");
  });

  it("does not apply the strip to hero, locator, or unknown layouts", () => {
    expect(resolveKarteLayout("browse", "hero-start")).toBe("hero-start");
    expect(resolveKarteLayout("browse", "hero-kreis")).toBe("hero-kreis");
    expect(resolveKarteLayout("browse", "locator")).toBe("locator");
    expect(resolveKarteLayout("area", "nope")).toBeNull();
    expect(kartePinsClickable("streifen")).toBe(false);
    expect(kartePinsClickable("locator")).toBe(true);
    // why: a hero is a still map like the strip, so its pins and zoom control stay off.
    expect(kartePinsClickable("hero-start")).toBe(false);
    expect(kartePinsClickable("hero-kreis")).toBe(false);
    expect(kartePinsClickable(null)).toBe(true);
    expect(karteShowsNavigationControl("streifen")).toBe(false);
    expect(karteShowsNavigationControl("hero-start")).toBe(false);
    expect(karteShowsNavigationControl("hero-kreis")).toBe(false);
    expect(karteShowsNavigationControl("locator")).toBe(true);
    expect(karteShowsNavigationControl(null)).toBe(true);
  });
});

describe("strip camera", () => {
  it("treats a canvas of 1024 as wide and anything narrower as narrow", () => {
    expect(cameraWidthFor(1024)).toBe("breit");
    expect(cameraWidthFor(1023)).toBe("schmal");
  });

  it("fits Kreis 2 with the strip pitch, bearing, and padding", () => {
    expect(
      stripCameraFor({
        kreis: 2,
        canvasPx: 1440,
        config: zurichCamera,
        reducedMotion: false,
      }),
    ).toEqual({
      bearing: 78,
      pitch: 62,
      padding: { top: 255, right: 24, bottom: 24, left: 24 },
    });
    expect(
      stripCameraFor({
        kreis: 2,
        canvasPx: 390,
        config: zurichCamera,
        reducedMotion: false,
      }),
    ).toEqual({
      bearing: -12,
      pitch: 55,
      padding: { top: 271, right: 24, bottom: 24, left: 24 },
    });
  });

  it("uses the city bearing when no Kreis is selected and 0 for an unknown Kreis", () => {
    expect(
      stripCameraFor({
        kreis: null,
        canvasPx: 1440,
        config: zurichCamera,
        reducedMotion: false,
      }).bearing,
    ).toBe(-10);
    expect(
      stripCameraFor({
        kreis: 9,
        canvasPx: 390,
        config: zurichCamera,
        reducedMotion: false,
      }).bearing,
    ).toBe(0);
  });

  it("forces pitch 0 when reduced motion is on and when the 2D switch is pressed", () => {
    const reduced = stripCameraFor({
      kreis: 2,
      canvasPx: 1440,
      config: zurichCamera,
      reducedMotion: true,
    });
    expect(reduced.pitch).toBe(0);
    expect(reduced.bearing).toBe(78);
    expect(
      stripCameraFor({
        kreis: 2,
        canvasPx: 1440,
        config: zurichCamera,
        reducedMotion: false,
        flat: true,
      }).pitch,
    ).toBe(0);
  });

  it("keeps a projected pin below the fade plus its radius", () => {
    // why: padding stopped inside the paper fade, so the top pin was half covered, and the body margin started the strip at 24px.
    const pinRadius = 9;
    for (const width of [1440, 390]) {
      const camera = stripCameraFor({
        kreis: 2,
        canvasPx: width,
        config: zurichCamera,
        reducedMotion: false,
      });
      expect(camera.padding.top).toBeGreaterThanOrEqual(
        viewportFadePx(width, false) + pinRadius,
      );
    }
    const css = readFileSync(join(webRoot, "src/styles/karte.css"), "utf8");
    expect(css).toMatch(
      /body:has\(\.karte-wrap--streifen\)\s*\{[^}]*margin-block-start:\s*0/s,
    );
  });

  it("passes that camera into fitBounds without animating the first frame", () => {
    const camera = stripCameraFor({
      kreis: 2,
      canvasPx: 1440,
      config: zurichCamera,
      reducedMotion: false,
    });
    expect(stripFitBoundsOptions(camera)).toEqual({
      bearing: 78,
      pitch: 62,
      padding: { top: 255, right: 24, bottom: 24, left: 24 },
      maxZoom: 16,
      duration: 0,
    });
  });

  it("round-trips the camera config through the dataset the page embeds", () => {
    const json = JSON.stringify({
      stadt: zurichCamera.stadt,
      kreis: { "2": { breit: 78, schmal: -12 } },
    });
    const parsed = cameraConfigFromJson(json);
    expect(parsed.stadt).toEqual({ breit: -10, schmal: -10 });
    expect(parsed.kreis.get(2)).toEqual({ breit: 78, schmal: -12 });
    expect(cameraConfigFromJson(undefined).kreis.size).toBe(0);
  });
});

describe("strip gestures", () => {
  it("turns drag, scroll, touch, keyboard, and double-click off without disabling the map", () => {
    expect(STRIP_MAP_GESTURES).toEqual({
      interactive: true,
      dragPan: false,
      scrollZoom: false,
      touchZoomRotate: false,
      keyboard: false,
      doubleClickZoom: false,
    });
  });

  it("does not cancel a touchmove, so the window can scroll", () => {
    let cancelled = false;
    const event = {
      preventDefault() {
        cancelled = true;
      },
    };
    stripForwardsTouchMove(event);
    expect(cancelled).toBe(false);
  });
});

describe("strip markup and CSS", () => {
  const css = readFileSync(join(webRoot, "src/styles/karte.css"), "utf8");
  const astro = readFileSync(
    join(webRoot, "src/components/Karte.astro"),
    "utf8",
  );
  const kopf = readFileSync(join(webRoot, "src/styles/kopf.css"), "utf8");
  const client = readFileSync(
    join(webRoot, "src/scripts/karte-client.ts"),
    "utf8",
  );
  const seite = readFileSync(
    join(webRoot, "src/components/KarteSeite.astro"),
    "utf8",
  );

  it("sizes the strip to 430px and 440px from 64rem, full bleed, out of flow", () => {
    expect(css).toMatch(
      /\.karte-wrap--streifen\s*\{[^}]*position:\s*absolute/s,
    );
    expect(css).toMatch(/\.karte-wrap--streifen\s*\{[^}]*top:\s*0/s);
    expect(css).toMatch(/\.karte-wrap--streifen\s*\{[^}]*width:\s*100vw/s);
    expect(css).toMatch(/\.karte-wrap--streifen\s*\{[^}]*height:\s*430px/s);
    expect(css).toMatch(
      /@media \(min-width:\s*64rem\)[\s\S]*\.karte-wrap--streifen\s*\{[^}]*height:\s*440px/s,
    );
    expect(css).toMatch(/\.karte-wrap--streifen\s*\{[^}]*z-index:\s*[0-5]/s);
  });

  it("fades paper over the top on an overlay, not a map layer", () => {
    expect(css).toMatch(
      /\.karte-wrap--streifen::before\s*\{[^}]*pointer-events:\s*none/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--streifen::before\s*\{[^}]*var\(--color-paper,\s*#fff\)\s*222px/s,
    );
    expect(css).toMatch(/222px[\s\S]*240px[\s\S]*262px/);
    expect(css).toMatch(
      /@media \(min-width:\s*64rem\)[\s\S]*var\(--color-paper,\s*#fff\)\s*200px[\s\S]*222px[\s\S]*246px/s,
    );
    expect(css).toMatch(/55%/);
    expect(css).not.toMatch(/karte-wrap--streifen::before[\s\S]*#ffffff/);
  });

  it("drops the old frame and 448px height from the shared canvas", () => {
    const shared = /\.karte-canvas\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(shared).not.toMatch(/min-height:\s*28rem/);
    expect(shared).not.toMatch(/border:\s*1px/);
    expect(css).toMatch(
      /\.karte-wrap--streifen \.karte-canvas\s*\{[^}]*border:\s*0/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--locator \.karte-canvas\s*\{[^}]*min-height:\s*28rem/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--locator \.karte-canvas\s*\{[^}]*border:\s*1px solid/s,
    );
    expect(css).toMatch(
      /\.karte-wrap:not\(\.karte-wrap--streifen\):not\(\.karte-wrap--locator\) \.karte-canvas\s*\{[^}]*min-height:\s*28rem/s,
    );
    expect(css).toMatch(
      /\.karte-wrap:not\(\.karte-wrap--streifen\):not\(\.karte-wrap--locator\) \.karte-canvas\s*\{[^}]*border:\s*1px solid/s,
    );
  });

  it("places attribution and the expand control 16px in, 12px below 64rem", () => {
    // why: the credit sits behind an i at the same height as “Karte vergrössern”.
    expect(astro).toContain('aria-label="Kartenquellen"');
    expect(css).toMatch(
      /\.karte-attribution__info\s*\{[^}]*width:\s*2\.75rem/s,
    );
    expect(css).toMatch(
      /\.karte-attribution__info\s*\{[^}]*height:\s*2\.75rem/s,
    );
    expect(css).toMatch(
      /\.karte-attribution__text\s*\{[^}]*font-size:\s*0\.75rem/s,
    );
    expect(css).toMatch(
      /\.karte-attribution__text\s*\{[^}]*font-weight:\s*400/s,
    );
    expect(css).toMatch(
      /\.karte-attribution:not\(\[open\]\) \.karte-attribution__text\s*\{[^}]*display:\s*none/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--streifen \.karte-attribution\[open\] \.karte-attribution__text,\s*\.karte-wrap--hero \.karte-attribution\[open\] \.karte-attribution__text\s*\{[^}]*85%/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--streifen \.karte-attribution\s*\{[^}]*left:\s*16px/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--streifen \.karte-attribution\s*\{[^}]*bottom:\s*16px/s,
    );
    expect(css).toMatch(/\.karte-streifen__weit\s*\{[^}]*right:\s*16px/s);
    expect(css).toMatch(/\.karte-streifen__weit\s*\{[^}]*bottom:\s*16px/s);
    expect(css).toMatch(
      /@media \(max-width:\s*63\.999rem\)[\s\S]*\.karte-wrap--streifen \.karte-attribution\s*\{[^}]*left:\s*12px/s,
    );
    expect(css).toMatch(
      /@media \(max-width:\s*63\.999rem\)[\s\S]*\.karte-streifen__weit\s*\{[^}]*right:\s*12px/s,
    );
  });

  it("shows the zoom column only in fullscreen", () => {
    // why: the closed strip takes no gestures, and the column covered the sentence.
    expect(css).toMatch(
      /\.karte-streifen__steuerung\s*\{[^}]*display:\s*none/s,
    );
    expect(css).toMatch(
      /\.karte-wrap--vollbild \.karte-streifen__steuerung\s*\{[^}]*display:\s*flex/s,
    );
    expect(css).toContain("--karte-steuerung-top");
    expect(css).toContain("safe-area-inset-top");
    expect(client).toContain("getBoundingClientRect().bottom");
    expect(client).toContain("new MutationObserver(place)");
    expect(client.match(/bindSteuerung\(wrap\)/g)).toHaveLength(2);
  });

  it("shortens the attribution to one line below 64rem", () => {
    expect(astro).toContain('href="https://www.openstreetmap.org/copyright"');
    expect(astro).toContain("OpenStreetMap-Mitwirkende</a");
    expect(astro).toContain("(ODbL) | Protomaps");
    expect(astro).not.toContain("©");
    expect(css).toMatch(/\.karte-attribution__kurz\s*\{[^}]*display:\s*none/s);
    expect(css).toMatch(
      /@media \(max-width:\s*63\.999rem\)\s*\{[\s\S]*?\.karte-attribution__lang\s*\{[^}]*display:\s*none/,
    );
    expect(css).toMatch(
      /@media \(max-width:\s*63\.999rem\)\s*\{[\s\S]*?\.karte-attribution__kurz\s*\{[^}]*white-space:\s*nowrap/,
    );
  });

  it("frames the zoom column in ink on paper with square corners", () => {
    expect(css).toMatch(
      /\.karte-streifen__steuerung\s*\{[^}]*border:\s*2px solid var\(--color-ink/s,
    );
    expect(css).toMatch(
      /\.karte-streifen__steuerung\s*\{[^}]*background:\s*var\(--color-paper,\s*#fff\)/s,
    );
    expect(css).toMatch(
      /\.karte-streifen__steuerung\s*\{[^}]*border-radius:\s*0/s,
    );
    expect(css).toMatch(
      /\[aria-pressed="true"\]\s*\{[^}]*var\(--color-primary/s,
    );
  });

  it("lets a vertical touch scroll the page", () => {
    expect(css).toMatch(
      /\.karte-wrap--streifen\s*\{[^}]*touch-action:\s*pan-y/s,
    );
    expect(client).not.toMatch(/touchmove[\s\S]{0,180}preventDefault/);
  });

  it("renders strip chrome and leaves locator without it", () => {
    expect(astro).toContain(
      'layout?: "streifen" | "hero-start" | "hero-kreis" | "locator"',
    );
    expect(astro).toContain("loadKamera");
    expect(astro).toContain("karte-wrap--streifen");
    // why: the accessible name has to contain the visible “2D”.
    expect(astro).toContain('aria-label="2D, Neigung ausschalten"');
    expect(astro).toContain("Karte vergrössern");
    expect(astro).toContain("data-karte-vergroessern");
    expect(astro).toContain(">2D<");
    // why: the map is not operable without sight, so its controls are hidden
    // from screen readers and left out of the tab order.
    expect(astro).toMatch(/data-karte-steuerung\s+aria-hidden="true"/);
    expect(astro).toMatch(
      /data-karte-vergroessern\s+aria-hidden="true"\s+tabindex="-1"/,
    );
    expect(astro.match(/tabindex="-1"/g)).toHaveLength(4);
    expect(astro).not.toContain("kamera.yml");
    expect(client).toContain("stripCameraFor");
    expect(client).toContain("stripFitBoundsOptions");
    expect(client).toContain("STRIP_MAP_GESTURES");
    expect(client).not.toContain("requestFullscreen");
    expect(client).not.toContain("karte=voll");
    expect(client).toContain("bindKarteVollbild");
    expect(client).toContain("vollbildCameraFor");
    expect(client).toContain("pinClickAction");
    const nav = client.indexOf("NavigationControl");
    const guard = client.lastIndexOf("karteShowsNavigationControl", nav);
    expect(guard).toBeGreaterThan(-1);
  });

  it("makes the header transparent only when a strip is on the page", () => {
    expect(kopf).toMatch(
      /\.page-shell:has\(\.karte-wrap--streifen\)\s*>\s*\.site-header:not\(\.site-header--overlay\)\s*\{[^}]*background:\s*transparent/s,
    );
    expect(kopf).not.toMatch(
      /^\.site-header\s*\{[^}]*background:\s*transparent/m,
    );
  });

  it("passes the Kreis into the map and keeps the filter bar", () => {
    expect(seite).toContain("kreis={state.kreis}");
    expect(seite).toContain("<FilterBar");
  });

  it("draws the filtered Kreis or Quartier on the strip", () => {
    // why: the outline used to exist only on the Kreis hero.
    expect(seite).toContain("loadAreaOutline");
    expect(seite).toContain("quartierJson={outline");
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AGENDA_RAIL_DRAGGING_CLASS,
  anchorYFromDialT,
  dialTFromAnchor,
  dialTFromClientX,
  grabOffsetFromClientX,
  jumpScrollBehavior,
  markCurrentDay,
} from "../src/scripts/agenda-day-rail";
import { webRoot } from "./helpers/build-harness";

const tops = [100, 500, 900, 1300, 1700, 2100, 2500];

describe("dialTFromAnchor", () => {
  it("clamps above the first and past the last section", () => {
    expect(dialTFromAnchor(0, tops)).toBe(0);
    expect(dialTFromAnchor(100, tops)).toBe(0);
    expect(dialTFromAnchor(2500, tops)).toBe(6);
    expect(dialTFromAnchor(4000, tops)).toBe(6);
  });

  it("interpolates between adjacent days", () => {
    expect(dialTFromAnchor(700, tops)).toBe(1.5);
  });
});

describe("anchorYFromDialT", () => {
  it("inverts the midpoint mapping", () => {
    expect(anchorYFromDialT(1.5, tops)).toBe(700);
    expect(dialTFromAnchor(anchorYFromDialT(3.25, tops), tops)).toBeCloseTo(
      3.25,
    );
  });
});

describe("dialTFromClientX", () => {
  const slot = 100;
  const left = 40;

  it("maps the pointer through a captured grab offset so the thumb does not jump", () => {
    const currentDialT = 2;
    const grabLeftEdge = grabOffsetFromClientX(
      left + 2 * slot,
      left,
      slot,
      currentDialT,
    );
    expect(dialTFromClientX(left + 2 * slot, left, slot, grabLeftEdge, 6)).toBe(
      2,
    );
    expect(dialTFromClientX(left + 3 * slot, left, slot, grabLeftEdge, 6)).toBe(
      3,
    );
  });

  it("clamps to the first and last slots", () => {
    expect(dialTFromClientX(left - 50, left, slot, 0.5, 6)).toBe(0);
    expect(dialTFromClientX(left + 20 * slot, left, slot, 0.5, 6)).toBe(6);
  });
});

describe("mountAgendaDayRail layout cache", () => {
  const src = readFileSync(
    join(webRoot, "src/scripts/agenda-day-rail.ts"),
    "utf8",
  );

  it("measures the day track, not the prev/next chrome", () => {
    expect(src).toContain(".agenda-rail__days");
  });

  it("invalidates cached section tops when images shift layout", () => {
    expect(src).toContain("new ResizeObserver");
    expect(src).not.toContain('querySelector(".agenda-past")');
    expect(src).toContain('addEventListener("load"');
  });

  it("keeps drag after scroll by listening on window, not only the thumb", () => {
    expect(src).toContain('window.addEventListener("pointermove"');
    expect(src).toContain('window.addEventListener("mousemove"');
    expect(src).toContain('window.addEventListener("touchmove"');
    expect(src).not.toContain('dial?.addEventListener("pointermove"');
  });

  it("suppresses native text selection for the whole drag, including mouse", () => {
    expect(src).toContain('addEventListener("selectstart"');
    expect(src).toContain("event.preventDefault()");
    expect(src).not.toContain('event.pointerType !== "mouse"');
    expect(src).toContain(AGENDA_RAIL_DRAGGING_CLASS);
  });

  it("scrubs the page instantly while the dial is held", () => {
    expect(src).toContain('behavior: "instant"');
  });

  it("reveals the header before an upward jump and holds it while dragging", () => {
    const header = readFileSync(
      join(webRoot, "src/scripts/site-header-client.ts"),
      "utf8",
    );
    expect(src).toContain("SITE_HEADER_REVEAL");
    expect(src.indexOf("SITE_HEADER_REVEAL")).toBeLessThan(
      src.indexOf("scrollIntoView"),
    );
    expect(header).toContain(AGENDA_RAIL_DRAGGING_CLASS);
    expect(header).toContain("SITE_HEADER_REVEAL");
  });
});

describe("markCurrentDay", () => {
  function link() {
    const attrs = new Map<string, string>();
    return {
      attrs,
      setAttribute(name: string, value: string) {
        attrs.set(name, value);
      },
      removeAttribute(name: string) {
        attrs.delete(name);
      },
    };
  }

  it("marks the nearest day and clears the others", () => {
    const links = [link(), link(), link()];
    links[0]?.setAttribute("aria-current", "date");
    markCurrentDay(links, 1.4);
    expect(links[0]?.attrs.has("aria-current")).toBe(false);
    expect(links[1]?.attrs.get("aria-current")).toBe("date");
    expect(links[2]?.attrs.has("aria-current")).toBe(false);
  });
});

describe("jumpScrollBehavior", () => {
  it("smooth-scrolls day jumps unless motion is reduced", () => {
    expect(jumpScrollBehavior(false)).toBe("smooth");
    expect(jumpScrollBehavior(true)).toBe("instant");
  });
});

describe("agenda day rail CSP loading", () => {
  it("loads the client as an external module, not an inline script", () => {
    const astro = readFileSync(
      join(webRoot, "src/components/AgendaDayRail.astro"),
      "utf8",
    );
    expect(astro).toContain('src="../scripts/agenda-day-rail-client.ts"');
    expect(astro).not.toMatch(/<script>\s*import \{ mountAgendaDayRail \}/);
  });
});

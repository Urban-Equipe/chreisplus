import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  dropWochePathHash,
  headerStartsConcealed,
  nextHeaderConcealed,
  revealHeaderBeforeJump,
} from "../src/scripts/site-header";
import { webRoot } from "./helpers/build-harness";

describe("nextHeaderConcealed", () => {
  it("stays visible until the bar has reached the top", () => {
    expect(nextHeaderConcealed(false, 4, 0, false, false)).toEqual({
      concealed: false,
      anchor: 4,
    });
  });

  it("hides after a downward move once stuck, and shows on the way back up", () => {
    const hidden = nextHeaderConcealed(false, 40, 0, true, false);
    expect(hidden).toEqual({ concealed: true, anchor: 40 });
    expect(nextHeaderConcealed(true, 20, 40, true, false)).toEqual({
      concealed: false,
      anchor: 20,
    });
  });

  it("ignores motion smaller than the threshold", () => {
    expect(nextHeaderConcealed(true, 44, 40, true, false)).toEqual({
      concealed: true,
      anchor: 40,
    });
  });

  it("keeps the bar open while focus is inside it", () => {
    expect(nextHeaderConcealed(true, 80, 40, true, true)).toEqual({
      concealed: false,
      anchor: 80,
    });
  });

  it("holds concealment while the day rail is dragging", () => {
    expect(nextHeaderConcealed(true, 10, 80, true, false, true)).toEqual({
      concealed: true,
      anchor: 10,
    });
  });
});

describe("headerStartsConcealed", () => {
  it("starts hidden on a week jump so the bar does not animate in", () => {
    expect(headerStartsConcealed(0, 0, "")).toBe(false);
    expect(headerStartsConcealed(80, 0, "")).toBe(true);
    expect(headerStartsConcealed(0, 0, "#woche")).toBe(true);
  });
});

describe("dropWochePathHash", () => {
  it("drops #woche but keeps a day hash after a week jump", () => {
    expect(dropWochePathHash("#woche")).toBe(true);
    expect(dropWochePathHash("#2026-10-14")).toBe(false);
  });

  it("clears the jump class before the hash guard", () => {
    const src = readFileSync(
      join(webRoot, "src/scripts/site-header-client.ts"),
      "utf8",
    );
    const drop = src.indexOf("const dropWocheHash");
    const clear = src.indexOf('classList.remove("agenda-woche-jump")', drop);
    const guard = src.indexOf("dropWochePathHash(", drop + 1);
    expect(clear).toBeGreaterThan(drop);
    expect(guard).toBeGreaterThan(clear);
  });
});

describe("revealHeaderBeforeJump", () => {
  it("reveals only when the target sits above the rail cover", () => {
    expect(revealHeaderBeforeJump(40, 120)).toBe(true);
    expect(revealHeaderBeforeJump(120, 120)).toBe(false);
    expect(revealHeaderBeforeJump(400, 120)).toBe(false);
  });
});

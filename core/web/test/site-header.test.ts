import { describe, expect, it } from "vitest";

import { nextHeaderConcealed } from "../src/scripts/site-header";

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
});

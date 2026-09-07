import { describe, expect, it } from "vitest";

import { shouldClearKontakt } from "../src/lib/meldung/kontakt";
import { shouldPrioritize } from "../src/lib/meldung/priority";

describe("shouldPrioritize", () => {
  it("is true at 3+", () => {
    expect(shouldPrioritize(2)).toBe(false);
    expect(shouldPrioritize(3)).toBe(true);
    expect(shouldPrioritize(5)).toBe(true);
  });
});

describe("shouldClearKontakt", () => {
  it("clears on terminal statuses only", () => {
    expect(shouldClearKontakt("eingereicht")).toBe(false);
    expect(shouldClearKontakt("bestaetigt")).toBe(false);
    expect(shouldClearKontakt("abgelehnt")).toBe(true);
    expect(shouldClearKontakt("erledigt")).toBe(true);
  });
});

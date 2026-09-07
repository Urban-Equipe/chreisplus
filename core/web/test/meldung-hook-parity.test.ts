import { describe, expect, it } from "vitest";

import { shouldClearKontakt } from "../src/lib/meldung/kontakt";
import { shouldPrioritize } from "../src/lib/meldung/priority";

/**
 * PocketBase hooks in core/pocketbase/pb_hooks/meldungen.pb.js must stay in
 * sync with these helpers. The plan requires literal JSVM duplication there;
 * this file is the drift guard for the documented constants.
 */
describe("meldung hook parity constants", () => {
  it("shouldPrioritize threshold is >= 3", () => {
    expect(shouldPrioritize(2)).toBe(false);
    expect(shouldPrioritize(3)).toBe(true);
  });

  it("shouldClearKontakt only on erledigt or abgelehnt", () => {
    expect(shouldClearKontakt("eingereicht")).toBe(false);
    expect(shouldClearKontakt("bestaetigt")).toBe(false);
    expect(shouldClearKontakt("erledigt")).toBe(true);
    expect(shouldClearKontakt("abgelehnt")).toBe(true);
  });
});

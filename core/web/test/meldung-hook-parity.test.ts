import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { shouldClearKontakt } from "../src/lib/meldung/kontakt";
import { shouldPrioritize } from "../src/lib/meldung/priority";

/**
 * PocketBase hooks in core/pocketbase/pb_hooks/meldungen.pb.js must stay in
 * sync with these helpers. The plan requires literal JSVM duplication there;
 * this file is the drift guard for the documented constants.
 */
const HOOK_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "pocketbase",
  "pb_hooks",
  "meldungen.pb.js",
);

const hookSource = readFileSync(HOOK_PATH, "utf8");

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

describe("meldungen.pb.js hook source", () => {
  it("duplicates the priorisiert threshold of 3", () => {
    expect(hookSource).toMatch(/\.length\s*>=\s*3/);
    expect(hookSource).toContain("nicht_mehr");
  });

  it("clears kontakt exactly on erledigt or abgelehnt", () => {
    expect(hookSource).toMatch(
      /status\s*===\s*"erledigt"\s*\|\|\s*\n?\s*status\s*===\s*"abgelehnt"/,
    );
  });

  it("keeps abgelehnt out of the active nicht_mehr set", () => {
    expect(hookSource).toMatch(/getString\("status"\)\s*!==\s*"abgelehnt"/);
  });
});

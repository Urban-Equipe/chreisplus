import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

const read = (path: string) => readFileSync(join(webRoot, path), "utf8");

// why: Safari before 15.4 has no <dialog>; a closed dialog there renders in the page.
describe("dialog fallback for browsers without <dialog>", () => {
  it("hides closed dialogs in our own CSS, not only the UA sheet", () => {
    expect(read("src/styles/theme.css")).toMatch(
      /dialog:not\(\[open\]\)\s*\{[^}]*display:\s*none/s,
    );
  });

  it("leaves the filter sheet and Abo panel inline when <dialog> is missing", () => {
    for (const path of [
      "src/scripts/filter-blatt-client.ts",
      "src/scripts/abo-blatt-client.ts",
    ]) {
      const src = read(path);
      const guard = src.indexOf('typeof HTMLDialogElement !== "function"');
      expect(guard).toBeGreaterThan(-1);
      expect(guard).toBeLessThan(src.indexOf('createElement("dialog")'));
    }
  });
});

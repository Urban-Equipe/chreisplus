import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

function localImports(module: string): string[] {
  const src = readFileSync(join(webRoot, "src/lib/theme", module), "utf8");
  return [...src.matchAll(/from\s+"\.\/([a-z-]+)"/g)].map(
    (match) => `${match[1]}.ts`,
  );
}

describe("theme module graph", () => {
  it("keeps contrast.ts a leaf so hex.ts and apca-pairs.ts do not cycle", () => {
    expect(localImports("contrast.ts")).toEqual([]);
    expect(localImports("hex.ts")).toEqual(["contrast.ts"]);
    expect(localImports("apca-pairs.ts").sort()).toEqual([
      "contrast.ts",
      "hex.ts",
      "types.ts",
    ]);
  });

  it("has no import cycle among the theme modules", () => {
    const modules = [
      "apca-pairs.ts",
      "asset-url.ts",
      "contrast.ts",
      "css-vars.ts",
      "hex.ts",
      "load-theme.ts",
      "resolve-image.ts",
      "types.ts",
    ];
    const graph = new Map(modules.map((m) => [m, localImports(m)]));
    const visiting = new Set<string>();
    const done = new Set<string>();

    function walk(module: string, trail: string[]): void {
      if (done.has(module)) {
        return;
      }
      expect(
        visiting.has(module),
        `cycle: ${[...trail, module].join(" -> ")}`,
      ).toBe(false);
      visiting.add(module);
      for (const next of graph.get(module) ?? []) {
        walk(next, [...trail, module]);
      }
      visiting.delete(module);
      done.add(module);
    }

    for (const module of modules) {
      walk(module, []);
    }
  });
});

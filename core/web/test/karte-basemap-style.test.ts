import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { webRoot } from "./helpers/build-harness";

const stylePath = join(webRoot, "public/karte/basemap-style.json");

function walkStrings(value: unknown, found: string[] = []): string[] {
  if (typeof value === "string") {
    found.push(value);
    return found;
  }
  if (Array.isArray(value)) {
    for (const item of value) walkStrings(item, found);
    return found;
  }
  if (value && typeof value === "object") {
    for (const item of Object.values(value)) walkStrings(item, found);
  }
  return found;
}

describe("basemap white style", () => {
  const style = JSON.parse(readFileSync(stylePath, "utf8")) as {
    glyphs?: string;
    sprite?: string;
    sources?: Record<
      string,
      { type?: string; url?: string; attribution?: string }
    >;
    layers?: Array<{
      id?: string;
      layout?: { "text-font"?: string[] };
      paint?: { "background-color"?: string; "fill-color"?: string };
      "source-layer"?: string;
    }>;
  };

  it("is a self-hosted Protomaps white style with Roboto glyphs", () => {
    expect(style.sources?.basemap?.type).toBe("vector");
    expect(style.sources?.basemap?.url).toBe(
      "pmtiles://__BASE__/karte/basemap.pmtiles",
    );
    expect(style.sources?.basemap?.attribution).toMatch(/OpenStreetMap/);
    expect(style.glyphs).toBe("fonts/{fontstack}/{range}.pbf");
    expect(
      style.layers?.find((layer) => layer.id === "background")?.paint?.[
        "background-color"
      ],
    ).toBe("#ffffff");
    expect(
      style.layers?.find((layer) => layer.id === "earth")?.paint?.[
        "fill-color"
      ],
    ).toBe("#ffffff");

    const sourceLayers = new Set(
      (style.layers ?? [])
        .map((layer) => layer["source-layer"])
        .filter((name): name is string => typeof name === "string"),
    );
    expect(sourceLayers.has("earth")).toBe(true);
    expect(sourceLayers.has("water")).toBe(true);
    expect(sourceLayers.has("roads")).toBe(true);
    expect(sourceLayers.has("test_fixture_1pmtiles")).toBe(false);

    const fonts = walkStrings(style.layers).filter(
      (value) => value.startsWith("Roboto ") || value.startsWith("Noto Sans "),
    );
    expect(fonts.some((name) => name === "Roboto Regular")).toBe(true);
    expect(fonts.some((name) => name === "Roboto Black")).toBe(true);
    expect(
      fonts.every(
        (name) => name.startsWith("Roboto ") || name.includes("Devanagari"),
      ),
    ).toBe(true);

    const urls = walkStrings(style).filter((value) =>
      /^https?:\/\//.test(value),
    );
    expect(urls).toEqual([]);
  });

  it("ships Roboto glyph ranges next to the style", () => {
    for (const stack of ["Roboto Regular", "Roboto Black"]) {
      const range = join(webRoot, "public/karte/fonts", stack, "0-255.pbf");
      expect(existsSync(range), range).toBe(true);
    }
  });

  it("ships local sprites when the style names a sprite sheet", () => {
    if (!style.sprite) return;
    expect(style.sprite.startsWith("http")).toBe(false);
    const sheet = join(webRoot, "public/karte", `${style.sprite}.json`);
    const image = join(webRoot, "public/karte", `${style.sprite}.png`);
    expect(existsSync(sheet), sheet).toBe(true);
    expect(existsSync(image), image).toBe(true);
  });
});

describe("karte font stacks", () => {
  it("does not leave empty Roboto glyph directories", () => {
    const fontsRoot = join(webRoot, "public/karte/fonts");
    expect(existsSync(fontsRoot)).toBe(true);
    for (const stack of readdirSync(fontsRoot)) {
      const files = readdirSync(join(fontsRoot, stack)).filter((name) =>
        name.endsWith(".pbf"),
      );
      expect(files.length).toBeGreaterThan(0);
    }
  });
});

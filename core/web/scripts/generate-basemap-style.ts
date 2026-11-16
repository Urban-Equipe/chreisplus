import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { layers, namedFlavor } from "@protomaps/basemaps";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const flavor = {
  ...namedFlavor("white"),
  regular: "Roboto Regular",
  bold: "Roboto Black",
  italic: "Roboto Regular",
};

const style = {
  version: 8 as const,
  name: "Chreisplus Basiskarte",
  glyphs: "fonts/{fontstack}/{range}.pbf",
  sources: {
    basemap: {
      type: "vector" as const,
      url: "pmtiles://__BASE__/karte/basemap.pmtiles",
      attribution: "OpenStreetMap-Mitwirkende (ODbL) · Protomaps",
    },
  },
  layers: dropSpriteLayers(
    rewriteFonts(layers("basemap", flavor, { lang: "de" })),
  ),
};

function dropSpriteLayers(value: unknown): unknown {
  if (!Array.isArray(value)) return value;
  return value.flatMap((layer) => {
    if (!layer || typeof layer !== "object") return [layer];
    const record = layer as { id?: string; layout?: Record<string, unknown> };
    if (record.id === "roads_oneway" || record.id === "roads_shields") {
      return [];
    }
    if (record.layout && "icon-image" in record.layout) {
      const { "icon-image": _icon, ...layout } = record.layout;
      return [{ ...record, layout }];
    }
    return [layer];
  });
}

function rewriteFonts(value: unknown): unknown {
  if (typeof value === "string") {
    if (value === "Noto Sans Regular" || value === "Noto Sans Italic") {
      return "Roboto Regular";
    }
    if (value === "Noto Sans Medium") return "Roboto Black";
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => rewriteFonts(item));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, rewriteFonts(item)]),
    );
  }
  return value;
}

const out = join(webRoot, "public/karte/basemap-style.json");
writeFileSync(out, `${JSON.stringify(style, null, 2)}\n`);
console.log(`wrote ${out}`);

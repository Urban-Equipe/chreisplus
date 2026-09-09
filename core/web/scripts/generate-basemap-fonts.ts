import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { generateRange, loadFont } from "@kartore/glyphore/node";
import { decompress } from "wawoff2";

const webRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const fontsDir = join(webRoot, "../beispiel-stadt/theme/assets/fonts");

const stacks = [
  { file: "roboto-regular.woff2", stack: "Roboto Regular" },
  { file: "roboto-black.woff2", stack: "Roboto Black" },
] as const;

for (const { file, stack } of stacks) {
  const woff2 = readFileSync(join(fontsDir, file));
  const ttf = new Uint8Array(await decompress(woff2));
  await using font = await loadFont(ttf);
  const outDir = join(webRoot, "public/karte/fonts", stack);
  mkdirSync(outDir, { recursive: true });
  for (const start of font.info.coveredRanges) {
    const pbf = generateRange(font, start);
    writeFileSync(join(outDir, `${start}-${start + 255}.pbf`), pbf);
  }
  console.log(
    `${stack}: ${font.info.coveredRanges.length} ranges from ${font.info.fontstackName}`,
  );
}

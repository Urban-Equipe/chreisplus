// Renders the site icons from public/favicon.svg and the instance share image
// from its logo. Run after changing either source:
//   node scripts/generate-icons.mjs [instance-dir]
// Search engines and DuckDuckGo look for /favicon.ico and a PNG whose size is
// a multiple of 48 px; iOS wants an opaque 180 px apple-touch-icon.
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const webRoot = fileURLToPath(new URL("..", import.meta.url));
const publicDir = join(webRoot, "public");
const instanceDir = resolve(
  process.argv[2] ?? join(webRoot, "..", "..", "instance-zuerich"),
);
const mark = readFileSync(join(publicDir, "favicon.svg"));
const PAPER = "#FFFFFF";

function icon(size, { padding = 0, background = null } = {}) {
  const inner = size - 2 * padding;
  const image = sharp(mark, { density: 600 })
    .resize(inner, inner)
    .extend({
      top: padding,
      bottom: padding,
      left: padding,
      right: padding,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    });
  return (background ? image.flatten({ background }) : image)
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** ICO with embedded PNG images (supported by every current browser). */
function ico(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  const entries = [];
  let offset = 6 + 16 * pngs.length;
  for (const { size, data } of pngs) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += data.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...pngs.map(({ data }) => data)]);
}

const icoSizes = [16, 32, 48];
writeFileSync(
  join(publicDir, "favicon.ico"),
  ico(
    await Promise.all(
      icoSizes.map(async (size) => ({ size, data: await icon(size) })),
    ),
  ),
);
writeFileSync(join(publicDir, "favicon-96.png"), await icon(96));
writeFileSync(join(publicDir, "favicon-192.png"), await icon(192));
writeFileSync(
  join(publicDir, "favicon-512.png"),
  await icon(512, { padding: 52, background: PAPER }),
);
writeFileSync(
  join(publicDir, "apple-touch-icon.png"),
  await icon(180, { padding: 18, background: PAPER }),
);
writeFileSync(
  join(publicDir, "site.webmanifest"),
  `${JSON.stringify(
    {
      name: "Chreis+",
      short_name: "Chreis+",
      icons: [
        { src: "favicon-192.png", sizes: "192x192", type: "image/png" },
        {
          src: "favicon-512.png",
          sizes: "512x512",
          type: "image/png",
          purpose: "any maskable",
        },
      ],
      theme_color: PAPER,
      background_color: PAPER,
      display: "browser",
    },
    null,
    2,
  )}\n`,
);

// 1200×630 share image: the full logo on paper.
const logo = await sharp(join(instanceDir, "theme/assets/logo.svg"), {
  density: 600,
})
  .resize({ height: 400 })
  .png()
  .toBuffer();
await sharp({
  create: { width: 1200, height: 630, channels: 3, background: PAPER },
})
  .composite([{ input: logo, gravity: "center" }])
  .png({ compressionLevel: 9 })
  .toFile(join(instanceDir, "theme/assets/share.png"));

console.log(`Icons in ${publicDir}, share image in ${instanceDir}`);

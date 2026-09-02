import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const miniRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "../fixtures/mini-instance",
);

/** Writes a temp instance with 21 Treffpunkte for list paging tests. */
export function writePagingFixture(destDir: string): void {
  cpSync(join(miniRoot, "kategorien.yml"), join(destDir, "kategorien.yml"));
  cpSync(join(miniRoot, "geo"), join(destDir, "geo"), { recursive: true });
  mkdirSync(join(destDir, "state"), { recursive: true });
  writeFileSync(join(destDir, "state", "last_seen.json"), "{}\n");

  const treffDir = join(destDir, "data", "treffpunkte", "src-a");
  mkdirSync(treffDir, { recursive: true });

  for (let n = 1; n <= 21; n++) {
    const pad = String(n).padStart(2, "0");
    const slug = `park-${pad}`;
    const doc = {
      adresse: "Teststrasse 1",
      ausserhalb_perimeter: false,
      external_id: `src-a:${slug}`,
      first_seen: "2026-08-28T12:00:00+02:00",
      id: `tp_park-${pad}`,
      kategorien: ["meet"],
      lat: 47.38,
      lizenz: "cc0",
      lon: 8.54,
      manuell_bearbeitet: false,
      slug,
      source: "src-a",
      source_url: `https://example.org/${slug}`,
      titel: { de: `Park ${pad}` },
    };
    writeFileSync(
      join(treffDir, `tp_park-${pad}.json`),
      `${JSON.stringify(doc, null, 2)}\n`,
    );
  }
}

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  BUILD_TEST_TIMEOUT,
  buildWithSanitizedEnv,
  clientDist,
  mini,
  webRoot,
} from "./helpers/build-harness";

function readSrc(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

describe("activity when rail source", () => {
  const page = readSrc("pages/de/aktivitaet/[slug].astro");

  it("puts date and time in a left sidebar, not in the copy shell", () => {
    expect(page).toContain('class="aktivitaet__frame"');
    expect(page).toContain('class="detail-when aktivitaet__when"');
    expect(page).toContain('class="detail-hero__copy aktivitaet__copy"');
    expect(page).toContain('class="detail-when__date"');
    expect(page).toContain('class="detail-when__span"');
    expect(
      page.includes('class="detail-prose__beschreibung"') ||
        page.includes("<BeschreibungProse"),
    ).toBe(true);
    expect(page).not.toMatch(/class="detail-hero__copy"[\s\S]*formatWallClock/);
    expect(page).not.toMatch(
      /<p>\s*\{start !== null && <time datetime=\{start\}>\{formatWallClock\(start\)\}/,
    );
  });
});

describe("activity when rail CSS", () => {
  const detailCss = readSrc("styles/detail.css");
  const themeCss = readSrc("styles/theme.css");

  it("keeps the prose shell wide and hangs the when-rail left of the copy from 54rem up", () => {
    expect(themeCss).toMatch(/--detail-when-inline:\s*9rem/);
    expect(themeCss).toMatch(
      /\.page-shell--detail-prose:has\(\.detail-when\)\s*\{[^}]*max-inline-size:\s*min\(\s*calc\(\s*var\(--detail-when-inline\)\s*\+\s*1rem\s*\+\s*var\(--detail-prose-max-inline\)/s,
    );
    expect(detailCss).toMatch(/\.detail-hero__split\s*\{[^}]*display:\s*grid/s);
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*54rem\)\s*and\s*\(max-width:\s*81\.999rem\)\s*\{[^}]*\.detail-hero__split:has\(>\s*\.detail-when\)\s*\{[^}]*grid-template-columns:\s*var\(--detail-when-inline\)\s*minmax\(0,\s*1fr\)/s,
    );
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*82rem\)\s*\{[^}]*\.detail-hero__split:has\(>\s*\.detail-when\)\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/s,
    );
    expect(detailCss).toMatch(
      /\.detail-hero__split\s*>\s*\.detail-when\s*\{[^}]*margin-inline-start:\s*calc\(-1 \* \(var\(--detail-when-inline\) \+ 1rem\)\)/s,
    );
    expect(detailCss).toMatch(
      /\.detail-when__span\s*\{[^}]*font-weight:\s*900/s,
    );
    expect(detailCss).toMatch(
      /\.detail-when__span\s*\{[^}]*white-space:\s*nowrap/s,
    );
    expect(detailCss).toMatch(
      /\.detail-hero__copy\s*>\s*:first-child\s*\{[^}]*margin-block-start:\s*0/s,
    );
  });

  it("sizes the activity when-box for a long German date", () => {
    expect(detailCss).toMatch(
      /\.aktivitaet__when\s*\{[^}]*background:\s*var\(--color-type-aktivitaet-marker\)/s,
    );
    expect(detailCss).toMatch(
      /\.aktivitaet__when\s*\{[^}]*inline-size:\s*min\(15rem,\s*85%\)/s,
    );
    expect(detailCss).toMatch(
      /\.aktivitaet__frame \.detail-when\.aktivitaet__when \.detail-when__date\s*\{[^}]*font-size:\s*1rem/s,
    );
  });

  it("hangs the 15rem stamp over the hero only when a photo is present", () => {
    expect(detailCss).toMatch(
      /\.aktivitaet__frame:has\(\.aktivitaet__bild\) \.aktivitaet__when \{[^}]*margin-inline-end:\s*calc\(var\(--detail-when-inline\) - 15rem\)/s,
    );
    const whenRule = detailCss.match(
      /@media \(min-width: 64rem\) \{[\s\S]*?\n  \.aktivitaet__when \{[^}]+\}/,
    )?.[0];
    expect(whenRule).toBeDefined();
    expect(whenRule).not.toMatch(
      /\n  \.aktivitaet__when \{[^}]*margin-inline-end/s,
    );
  });

  it("puts the when-box full-width below the image below 64rem", () => {
    const mobile = detailCss.slice(
      detailCss.indexOf("@media (max-width: 63.999rem)"),
      detailCss.indexOf("@media (max-width: 53.999rem)"),
    );
    expect(mobile).toContain("inline-size: 100%");
    expect(mobile).toContain("font-size: 1.125rem");
    expect(mobile).toContain("font-size: 0.875rem");
    expect(mobile).not.toContain("grid-row: 1");
  });
});

describe("activity when rail HTML", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("renders date and clock span beside copy on the activity page", () => {
    buildWithSanitizedEnv(mini);

    const woche = readFileSync(
      join(clientDist, "de/aktivitaet/woche/index.html"),
      "utf8",
    );
    const kurs = readFileSync(
      join(clientDist, "de/aktivitaet/kurs/index.html"),
      "utf8",
    );
    const park = readFileSync(
      join(clientDist, "de/treffpunkt/park/index.html"),
      "utf8",
    );

    expect(woche).toContain('class="detail-when aktivitaet__when"');
    expect(woche).toContain('class="detail-hero__copy aktivitaet__copy"');
    expect(woche).toMatch(
      /<p class="detail-when__date">\s*<time datetime="2026-09-02T18:00:00\+02:00">Mittwoch, 2\. September 2026<\/time>/,
    );
    expect(woche).toMatch(
      /<p class="detail-when__span">\s*<time datetime="2026-09-02T18:00:00\+02:00">18:00<\/time>/,
    );
    expect(woche.indexOf("detail-when__date")).toBeLessThan(
      woche.indexOf("detail-when__span"),
    );
    expect(woche).toContain("FREQ=WEEKLY;BYDAY=WE");
    expect(woche).not.toContain("02.09.2026 18:00");

    expect(kurs).toMatch(
      /<p class="detail-when__span">[\s\S]*<time datetime="2026-09-01T18:00:00\+02:00">18:00<\/time>[\s\S]*<time datetime="2026-09-01T18:45:00\+02:00">18:45<\/time>/,
    );
    expect(kurs).not.toContain("01.09.2026 18:00");

    expect(park).not.toContain('class="detail-when__span"');
    expect(park).not.toContain('class="detail-when__date"');
    expect(park).not.toContain('class="detail-when"');
    expect(park).toContain('class="aktivitaet__meta"');
    expect(park).toContain("hervorheben--compact");
  });
});

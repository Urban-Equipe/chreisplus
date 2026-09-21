import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { webRoot } from "./helpers/build-harness";

function readCss(relativePath: string): string {
  return readFileSync(join(webRoot, "src/styles", relativePath), "utf8");
}

describe("touch targets (44×44 / 2.75rem)", () => {
  const listeCss = readCss("liste.css");
  const kopfCss = readCss("kopf.css");
  const quellenCss = readCss("quellen.css");
  const detailCss = readCss("detail.css");

  it("requires at least 2.75rem for hub, card category, filter, and view controls", () => {
    expect(listeCss).toMatch(
      /\.hub-links > li > a\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(listeCss).not.toMatch(/\.entry-card li > a/);
    expect(listeCss).toMatch(
      /nav\[aria-label="Filter"\] a,\s*nav\[aria-label="Filter"\] span\[aria-current="true"\],\s*nav\[aria-label="Filter"\] span\[aria-current="page"\]\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(listeCss).toMatch(
      /\.filter-bar__kategorie\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(listeCss).toMatch(
      /\.filter-bar__kategorie\s*\{[^}]*min-width:\s*2\.75rem/s,
    );
    expect(listeCss).toMatch(
      /\.filter-bar__quartier summary\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(listeCss).toMatch(
      /nav\[aria-label="Ansicht"\] a,\s*nav\[aria-label="Ansicht"\] span\[aria-current="page"\]\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(listeCss).toMatch(
      /\.ansicht-toggle\s*\{[^}]*display:\s*inline-flex/s,
    );
    expect(listeCss).not.toMatch(
      /nav\[aria-label="Ansicht"\][\s\S]*?min-height:\s*2\.25rem/,
    );
    expect(quellenCss).toMatch(
      /\.quelle-org-card__source-name\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    const meldungCss = readCss("meldung.css");
    expect(quellenCss).toMatch(
      /\.quellen-eintragen > summary\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(meldungCss).toMatch(
      /\.meldung-consent\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(meldungCss).toMatch(
      /input\[type="text"\][^}]*min-height:\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*min-width:\s*2\.75rem/s,
    );
  });

  it("keeps header navigation links compact and vertically centered", () => {
    expect(kopfCss).toMatch(
      /\.site-header__links a\s*\{[^}]*min-height:\s*1\.75rem/s,
    );
    expect(kopfCss).toMatch(
      /\.site-header__links a\s*\{[^}]*align-items:\s*center/s,
    );
  });

  it("sizes the collapsed correction-form summary as a 2.75rem target", () => {
    const meldungCss = readCss("meldung.css");
    expect(meldungCss).toMatch(
      /\.meldung-details\s*\{[^}]*margin-block-start:\s*1\.5rem/s,
    );
    expect(meldungCss).toMatch(
      /\.meldung-details > summary\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(meldungCss).toMatch(
      /\.meldung-details > summary\s*\{[^}]*margin-block-end:\s*1\.5rem/s,
    );
  });

  it("keeps footer links and icon controls at 2.75rem minimum", () => {
    const fussCss = readCss("fuss.css");
    expect(fussCss).toMatch(
      /\.site-fuss__links a,\s*\.site-fuss__cc,\s*\.site-fuss__github,\s*\.site-fuss__orgs a\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(fussCss).toMatch(
      /\.site-fuss__links a,\s*\.site-fuss__cc,\s*\.site-fuss__github,\s*\.site-fuss__orgs a\s*\{[^}]*min-width:\s*2\.75rem/s,
    );
  });
});

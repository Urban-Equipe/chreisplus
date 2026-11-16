import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertNoClientJs,
  BUILD_TEST_TIMEOUT,
  build,
  clientDist,
  jsonLd,
} from "./helpers/build-harness";
import { writePagingFixture } from "./helpers/paging-fixture";
import { fetchSsr, startSsrServer } from "./helpers/ssr-handler";

describe("astro build liste", { timeout: BUILD_TEST_TIMEOUT }, () => {
  it("pages treffpunkte at 20 and stays usable without JS", async () => {
    const dir = mkdtempSync(join(tmpdir(), "chreisplus-list-"));
    let close: (() => Promise<void>) | null = null;
    try {
      writePagingFixture(dir);
      build(dir);
      const server = await startSsrServer({
        CHREISPLUS_INSTANCE: dir,
        CHREISPLUS_NOW: "2026-09-01T10:30:00+02:00",
      });
      close = server.close;
      const page1 = readFileSync(
        join(clientDist, "de/liste/treffpunkt/index.html"),
        "utf8",
      );
      expect(page1).toContain("Seite 1 von 2");
      expect(page1).toContain('rel="next"');
      expect(page1).toContain('href="/de/liste/treffpunkt/2/"');
      expect(page1).not.toContain('href="/de/liste/treffpunkt/" aria-current');
      expect((page1.match(/<article/g) ?? []).length).toBe(20);
      assertNoClientJs(page1);

      const page2 = readFileSync(
        join(clientDist, "de/liste/treffpunkt/2/index.html"),
        "utf8",
      );
      expect(page2).toContain("Park 21");
      expect(page2).toContain("Seite 2 von 2");
      expect(page2).toContain('rel="prev"');
      expect(page2).toContain('href="/de/liste/treffpunkt/"');
      expect(page2).not.toContain('rel="next"');
      expect((page2.match(/<article/g) ?? []).length).toBe(1);
      const ld = jsonLd(page2);
      const main = ld.mainEntity as {
        numberOfItems: number;
        itemListElement: { position: number }[];
      };
      expect(main.numberOfItems).toBe(21);
      expect(main.itemListElement[0].position).toBe(21);

      expect(existsSync(join(clientDist, "de/liste/treffpunkt/1"))).toBe(false);
      expect(existsSync(join(clientDist, "de/liste/treffpunkt/3"))).toBe(false);

      const aktivitaetResponse = await fetchSsr(
        server.origin,
        "/de/liste/aktivitaet/",
      );
      expect(aktivitaetResponse.status).toBe(200);
      const aktivitaetListe = await aktivitaetResponse.text();
      const ressourceListe = readFileSync(
        join(clientDist, "de/liste/ressource/index.html"),
        "utf8",
      );
      expect(aktivitaetListe).toContain("Keine Einträge.");
      expect(aktivitaetListe).toContain('content="noindex"');
      expect(ressourceListe).toContain("Hier gibt es noch keine Ressourcen.");
      expect(ressourceListe).toContain('content="noindex"');
      assertNoClientJs(
        readFileSync(join(clientDist, "de/liste/index.html"), "utf8"),
      );

      const sitemap = readFileSync(join(clientDist, "sitemap.xml"), "utf8");
      expect(sitemap).toContain("/de/liste/treffpunkt/2/</loc>");
      expect(sitemap).not.toContain("/de/liste/treffpunkt/1/");

      expect(
        existsSync(
          join(clientDist, "de/liste/treffpunkt/kategorie/meet/2/index.html"),
        ),
      ).toBe(true);
      const meet2 = readFileSync(
        join(clientDist, "de/liste/treffpunkt/kategorie/meet/2/index.html"),
        "utf8",
      );
      expect((meet2.match(/<article/g) ?? []).length).toBe(1);
      expect(meet2).toContain("kategorie/meet");
      expect(sitemap).not.toContain("/de/liste/treffpunkt/kategorie/meet/2/");
      expect(sitemap).not.toContain(
        "/de/liste/treffpunkt/quartier/testquartier/</loc>",
      );

      const hub = readFileSync(join(clientDist, "de/liste/index.html"), "utf8");
      expect(hub).toContain('class="abo-panel"');
      expect(hub).toContain('class="site-fuss"');
      expect(hub).toContain('value="/"');

      expect(page1).toContain('class="abo-panel"');
      expect(page1.indexOf('class="abo-panel"')).toBeGreaterThan(
        page1.indexOf('class="eintrags-liste"'),
      );
      expect(page1.indexOf('class="abo-panel"')).toBeLessThan(
        page1.indexOf('class="site-fuss"'),
      );
      expect(aktivitaetListe).toContain('class="abo-panel"');
      expect(aktivitaetListe).toContain(
        "Benachrichtige mich, wenn etwas dazukommt",
      );
    } finally {
      await close?.();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

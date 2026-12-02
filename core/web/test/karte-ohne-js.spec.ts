import { type Browser, chromium, expect, test } from "@playwright/test";
import type { ViteDevServer } from "vite";

import {
  kreisNumbers,
  loadKategorien,
  loadQuartiere,
} from "../src/lib/export/load-config";
import { filterRedirectLocation } from "../src/lib/filter/redirect";
import { resolveInstanceDir } from "../src/lib/paths";
import { mini, webRoot } from "./helpers/build-harness";

let server: ViteDevServer;
let origin = "";

test.beforeAll(async () => {
  process.env.CHREISPLUS_INSTANCE = mini;
  process.env.CHREISPLUS_NOW = "2026-09-01T10:30:00+02:00";
  const { getViteConfig } = await import("astro/config");
  const { experimental_AstroContainer: AstroContainer } = await import(
    "astro/container"
  );
  const { createServer } = await import("vite");
  const viteConfig = await getViteConfig(
    {},
    { configFile: false, root: webRoot, srcDir: "./src" },
  )({ mode: "test", command: "serve" });
  const renderer = await createServer(viteConfig);
  await renderer.pluginContainer.buildStart({});
  const karte = (
    await renderer.ssrLoadModule("/src/components/KarteSeite.astro")
  ).default;
  const container = await AstroContainer.create();
  const rendered = await container.renderToString(karte, {
    props: {
      state: {
        typ: "treffpunkt",
        kategorien: [],
        quartier: null,
        kreis: null,
        zeit: null,
        page: 1,
      },
    },
  });
  await renderer.close();
  const html = `${rendered.replace(
    /<script\b[^>]*>[\s\S]*?<\/script>/gi,
    "",
  )}<script type="module" src="/src/scripts/filter-blatt-client.ts"></script>`;

  const instanceDir = resolveInstanceDir(mini, webRoot);
  const kategorien = loadKategorien(instanceDir);
  const quartiere = loadQuartiere(instanceDir);
  server = await createServer({
    root: webRoot,
    appType: "custom",
    server: { host: "127.0.0.1", port: 0 },
    plugins: [
      {
        name: "karte-ohne-js-fixture",
        configureServer(dev) {
          dev.middlewares.use((req, res, next) => {
            const url = new URL(req.url ?? "/", "http://127.0.0.1");
            if (
              url.pathname === "/de/filter" ||
              url.pathname === "/de/filter/"
            ) {
              const location = filterRedirectLocation(url.searchParams, {
                base: "/",
                now: new Date("2026-09-01T10:30:00+02:00"),
                allowedKeys: new Set(kategorien.map((entry) => entry.key)),
                quartierSlugs: new Set(quartiere.map((entry) => entry.slug)),
                allowedKreis: new Set(kreisNumbers(quartiere)),
              });
              res.statusCode = 303;
              res.setHeader("Location", location);
              res.end();
              return;
            }
            if (url.pathname === "/") {
              res.setHeader("content-type", "text/html; charset=utf-8");
              res.end(html);
              return;
            }
            next();
          });
        },
      },
    ],
  });
  await server.listen();
  const address = server.httpServer?.address();
  if (
    address === null ||
    address === undefined ||
    typeof address === "string"
  ) {
    throw new Error("No-JS fixture server did not bind a port");
  }
  origin = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  await server?.close();
});

test("without JS the list stays visible and the filter sheet submits with 303", async () => {
  let browser: Browser | null = null;
  try {
    browser = await chromium.launch();
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    const statuses: number[] = [];
    page.on("response", (response) => {
      if (new URL(response.url()).pathname.startsWith("/de/filter")) {
        statuses.push(response.status());
      }
    });
    await page.goto(`${origin}/`);
    await expect(page.locator(".eintrags-liste")).toBeVisible();
    await expect(page.locator(".entry-card").first()).toBeVisible();
    const sheet = page.locator("#filter-blatt");
    await expect(sheet).toBeVisible();
    // why: sections are <section> or <fieldset>; both carry this class.
    await expect(
      sheet.locator(".filter-blatt__abschnitt").first(),
    ).toBeVisible();
    await expect(page.locator("dialog")).toHaveCount(0);
    await sheet.locator('input[value="food"]').check();
    await sheet.locator("button[type=submit]").click();
    await page.waitForURL("**/de/karte/treffpunkt/kategorie/food/");
    expect(statuses).toContain(303);
    await context.close();
  } finally {
    await browser?.close();
  }
});

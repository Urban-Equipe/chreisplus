import { type Browser, chromium, expect, test } from "@playwright/test";
import type { ViteDevServer } from "vite";

import {
  kreisNumbers,
  loadKategorien,
  loadQuartiere,
} from "../src/lib/export/load-config";
import { filterRedirectLocation } from "../src/lib/filter/redirect";
import type { FilterState } from "../src/lib/filter/state";
import { resolveInstanceDir } from "../src/lib/paths";
import { webRoot } from "./helpers/build-harness";

const target = "/de/karte/treffpunkt/kategorie/spielen/quartier/enge/";

function bare(over: Partial<FilterState> = {}): FilterState {
  return {
    typ: "treffpunkt",
    kategorien: [],
    quartier: null,
    kreis: 2,
    zeit: null,
    page: 1,
    ...over,
  };
}

async function fixtureHtml(): Promise<string> {
  process.env.CHREISPLUS_INSTANCE = `${webRoot}/../../instance-zuerich`;
  const { getViteConfig } = await import("astro/config");
  const { experimental_AstroContainer: AstroContainer } = await import(
    "astro/container"
  );
  const { createServer } = await import("vite");
  const viteConfig = await getViteConfig(
    {},
    { configFile: false, root: webRoot, srcDir: "./src" },
  )({ mode: "test", command: "serve" });
  const server = await createServer(viteConfig);
  await server.pluginContainer.buildStart({});
  const blatt = (
    await server.ssrLoadModule("/src/components/FilterBlatt.astro")
  ).default;
  const leiste = (
    await server.ssrLoadModule("/src/components/FilterLeiste.astro")
  ).default;
  const container = await AstroContainer.create();
  const props = {
    state: bare(),
    base: "/",
    mount: "karte",
    von: null,
    today: "2026-11-04",
    count: 18,
  };
  const bar = await container.renderToString(leiste, { props });
  const sheet = await container.renderToString(blatt, { props });
  await server.close();
  const body = `${bar}${sheet}`.replace(
    /<script\b[^>]*type="module"[^>]*>\s*<\/script>/gi,
    "",
  );
  return `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="/src/styles/filter.css" />
  </head>
  <body>
    <p><a id="satz-ort" href="#filter-blatt" data-filter-section="ort">Ort</a></p>
    <div style="height: 1600px"></div>
    ${body}
    <script type="module" src="/src/scripts/filter-blatt-client.ts"></script>
  </body>
</html>`;
}

let server: ViteDevServer;
let origin = "";

test.beforeAll(async () => {
  const html = await fixtureHtml();
  const instanceDir = resolveInstanceDir(
    process.env.CHREISPLUS_INSTANCE,
    webRoot,
  );
  const kategorien = loadKategorien(instanceDir);
  const quartiere = loadQuartiere(instanceDir);
  const { createServer } = await import("vite");
  server = await createServer({
    root: webRoot,
    appType: "custom",
    server: { host: "127.0.0.1", port: 0 },
    plugins: [
      {
        name: "filter-fixture",
        configureServer(dev) {
          dev.middlewares.use((req, res, next) => {
            const url = new URL(req.url ?? "/", "http://127.0.0.1");
            if (
              url.pathname === "/de/filter" ||
              url.pathname === "/de/filter/"
            ) {
              const location = filterRedirectLocation(url.searchParams, {
                base: "/",
                now: new Date(),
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
    throw new Error("Filter fixture server did not bind a port");
  }
  origin = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  await server?.close();
});

test("opens, returns focus on Escape, and Anzeigen goes to the path", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  await page.goto(`${origin}/`);
  const opener = page.locator("#filter-leiste-oeffnen");
  // why: full sheet "Treffpunkte filtern", short sheet its section; both end in "filtern".
  const dialog = page.getByRole("dialog", { name: "filtern" });
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("#filter-leiste-oeffnen")?.click();
  });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(page.url()).not.toContain("#filter-blatt");
  await page.keyboard.press("Escape");
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>("#satz-ort")?.click();
  });
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator("#satz-ort")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(page.locator("#filter-leiste-oeffnen")).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(
    page.locator('[data-filter-section="ort"] input:checked'),
  ).toBeFocused();
  await expect(
    page.getByRole("dialog", {
      name: "Nach Kreis/Quartier filtern",
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.locator('[data-filter-section="kategorie"]')).toBeHidden();
  await page.getByText("Enge", { exact: true }).click();
  await page.getByRole("button", { name: "Zurücksetzen" }).click();
  await expect(page.locator('input[name="ort"][value="stadt"]')).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(page.locator("#satz-ort")).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await opener.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await page.getByRole("button", { name: "Filter schliessen" }).click();
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await page.mouse.click(8, 8);
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
  await opener.click();
  await expect(page.locator('[data-filter-section="kategorie"]')).toBeVisible();
  await page.locator('label:has(input[value="kreis-2"])').click();
  await page.getByText("Enge", { exact: true }).click();
  await page.getByText("Spielen", { exact: true }).click();
  await page.getByRole("button", { name: "Anzeigen" }).click();
  await page.waitForURL(`**${target}`);
  expect(errors).toEqual([]);
});

test("reaches the same path via 303 when JS is off", async () => {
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
    await page.locator("#filter-leiste-oeffnen").click();
    expect(page.url()).toContain("#filter-blatt");
    await page.goto(`${origin}/`);
    await page.getByText("Enge", { exact: true }).click();
    await page.getByText("Spielen", { exact: true }).click();
    await page.locator("button[type=submit]").click();
    await page.waitForURL(`**${target}`);
    expect(statuses).toContain(303);
    await context.close();
  } finally {
    await browser?.close();
  }
});

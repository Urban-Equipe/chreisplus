import { expect, test } from "@playwright/test";
import type { ViteDevServer } from "vite";

import { webRoot } from "./helpers/build-harness";

declare global {
  interface Window {
    __kartePitch: number;
    __karteReady: boolean;
  }
}

const html = `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="/src/styles/karte.css" />
    <link rel="stylesheet" href="/src/styles/filter.css" />
  </head>
  <body>
    <div class="karte-wrap karte-wrap--streifen" data-karte-wrap>
      <div
        id="chreisplus-karte"
        class="karte-canvas"
        data-karte
        data-karte-layout="streifen"
        style="width: 1200px; height: 440px"
      ></div>
      <div class="karte-streifen__steuerung" data-karte-steuerung>
        <button type="button" data-karte-zoom="in" aria-label="Hineinzoomen">+</button>
        <button type="button" data-karte-zoom="out" aria-label="Herauszoomen">−</button>
        <button type="button" data-karte-neigung aria-pressed="false" aria-label="2D, Neigung ausschalten">2D</button>
      </div>
      <button type="button" class="karte-streifen__weit" data-karte-vergroessern>
        Karte vergrössern
      </button>
    </div>
    <ul data-karte-liste><li>Park</li></ul>
    <a class="filter-leiste__oeffnen" href="#filter-blatt">Filter</a>
    <script type="module" src="/test/karte-reduced-motion-boot.ts"></script>
  </body>
</html>`;

const style = JSON.stringify({ version: 8, sources: {}, layers: [] });

let server: ViteDevServer;
let origin = "";

test.beforeAll(async () => {
  const { createServer } = await import("vite");
  server = await createServer({
    root: webRoot,
    appType: "custom",
    server: { host: "127.0.0.1", port: 0 },
    plugins: [
      {
        name: "karte-reduced-motion-fixture",
        configureServer(dev) {
          dev.middlewares.use((req, res, next) => {
            const url = new URL(req.url ?? "/", "http://127.0.0.1");
            if (url.pathname === "/style.json") {
              res.setHeader("content-type", "application/json");
              res.end(style);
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
    throw new Error("Reduced-motion fixture server did not bind a port");
  }
  origin = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  await server?.close();
});

test("reduced motion starts the map in 2D and runs no transitions", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`${origin}/`);
  await page.waitForFunction(() => window.__karteReady === true);
  expect(await page.evaluate(() => window.__kartePitch)).toBe(0);
  // The column is hidden until the map is fullscreen, so the name is checked there.
  await page.getByRole("button", { name: "Karte vergrössern" }).click();
  await expect(
    page.getByRole("button", { name: "2D, Neigung einschalten" }),
  ).toHaveAttribute("aria-pressed", "true");

  const durations = await page.evaluate(() => {
    const selectors = [
      ".karte-streifen__weit",
      ".karte-streifen__steuerung button",
      ".filter-leiste__oeffnen",
      "[data-karte-liste] > li",
    ];
    return selectors.map((selector) => {
      const element = document.querySelector(selector);
      const duration =
        element === null ? "" : getComputedStyle(element).transitionDuration;
      return { selector, duration };
    });
  });
  for (const row of durations) {
    expect(row.duration, row.selector).not.toBe("");
    for (const part of row.duration.split(",")) {
      expect(Number.parseFloat(part), row.selector).toBe(0);
    }
  }
  expect(errors).toEqual([]);
});

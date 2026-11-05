import { expect, test } from "@playwright/test";
import type { ViteDevServer } from "vite";

import { webRoot } from "./helpers/build-harness";

const html = `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="/src/styles/kopf.css" />
    <link rel="stylesheet" href="/src/styles/filter.css" />
    <link rel="stylesheet" href="/src/styles/karte.css" />
  </head>
  <body>
    <div class="page-shell">
      <header class="site-header">Kopf</header>
      <h1 class="satz-titel">18 Treffpunkte in der Stadt</h1>
      <div class="karte-wrap karte-wrap--streifen" data-karte-wrap>
        <div
          id="chreisplus-karte"
          class="karte-canvas"
          data-karte
          role="application"
          aria-label="3 Treffpunkte"
          tabindex="0"
        ></div>
        <button type="button" class="karte-streifen__weit" data-karte-vergroessern>
          <svg width="16" height="16" aria-hidden="true"></svg>
          Karte vergrössern
        </button>
      </div>
      <div style="height: 1800px"></div>
      <div class="filter-leiste">Filter</div>
    </div>
    <script type="module" src="/test/karte-vollbild-boot.ts"></script>
  </body>
</html>`;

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
        name: "karte-vollbild-fixture",
        configureServer(dev) {
          dev.middlewares.use((req, res, next) => {
            const url = new URL(req.url ?? "/", "http://127.0.0.1");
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
    throw new Error("Vollbild fixture server did not bind a port");
  }
  origin = `http://127.0.0.1:${address.port}`;
});

test.afterAll(async () => {
  await server?.close();
});

test("opens from the button and from the URL, and Escape returns focus", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(error.message);
  });
  await page.goto(`${origin}/?foo=1`);
  const button = page.getByRole("button", { name: "Karte vergrössern" });
  const map = page.locator("[data-karte]");
  await button.click();
  await expect(page).toHaveURL(/foo=1/);
  await expect(page).toHaveURL(/karte=voll/);
  expect(await page.evaluate(() => window.__boot)).toBe(1);
  await expect(map).toBeFocused();
  await expect(map).toHaveAttribute("tabindex", "-1");
  await expect(map).toHaveAttribute("aria-label", "3 Treffpunkte");
  await expect(map).toHaveAttribute("data-karte-vollbild", "true");
  await expect(
    page.getByRole("button", { name: "Karte verkleinern" }),
  ).toBeVisible();
  await expect(page.locator("button svg")).toHaveCount(1);
  const box = await page.locator("[data-karte-wrap]").evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return {
      position: getComputedStyle(el).position,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    };
  });
  const viewport = page.viewportSize();
  expect(box.position).toBe("fixed");
  expect(box.x).toBe(0);
  expect(box.y).toBe(0);
  if (viewport) {
    expect(box.width).toBeGreaterThan(viewport.width - 2);
    expect(box.height).toBeGreaterThan(viewport.height - 2);
  }
  const stacked = await page.evaluate(() => {
    const title = document.querySelector(".satz-titel");
    const header = document.querySelector(".site-header");
    const bar = document.querySelector(".filter-leiste");
    const hit = (node: Element | null) => {
      if (!node) return false;
      const rect = node.getBoundingClientRect();
      const el = document.elementFromPoint(rect.left + 12, rect.top + 8);
      return el !== null && (el === node || node.contains(el));
    };
    const barHit = document.elementFromPoint(24, window.innerHeight - 8);
    return {
      header: hit(header),
      title: hit(title),
      bar: bar !== null && barHit !== null && bar.contains(barHit),
    };
  });
  expect(stacked).toEqual({ header: true, title: true, bar: true });
  const fitted = await page.evaluate(() => window.__karteCalls);
  expect(
    fitted.some(
      (call) =>
        call.type === "fit" && call.paddingTop === 290 && call.pitch === 45,
    ),
  ).toBe(true);
  expect(
    await page.evaluate(
      () =>
        window.__karteMap.dragPan.enabled &&
        window.__karteMap.scrollZoom.enabled &&
        window.__karteMap.touchPitch.enabled,
    ),
  ).toBe(true);

  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await expect(page).toHaveURL(/\?foo=1$/);
  await expect(map).not.toHaveAttribute("data-karte-vollbild", "true");
  expect(errors).toEqual([]);
});

test("a load with karte=voll opens fullscreen", async ({ page }) => {
  await page.goto(`${origin}/?karte=voll`);
  await expect(
    page.getByRole("button", { name: "Karte verkleinern" }),
  ).toBeVisible();
  await expect(page.locator("[data-karte]")).toHaveAttribute(
    "data-karte-vollbild",
    "true",
  );
  await expect(page.locator("[data-karte]")).toBeFocused();
  expect(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).overflow,
    ),
  ).toBe("hidden");
});

test("Back closes fullscreen and returns focus to the button", async ({
  page,
}) => {
  await page.goto(`${origin}/`);
  const button = page.getByRole("button", { name: "Karte vergrössern" });
  await button.click();
  await expect(page).toHaveURL(/karte=voll/);
  await page.goBack();
  await expect(page).not.toHaveURL(/karte=voll/);
  await expect(button).toBeFocused();
  await expect(button).toHaveText(/Karte vergrössern/);
});

test("the document does not scroll while fullscreen is open", async ({
  page,
}) => {
  await page.goto(`${origin}/`);
  await page.evaluate(() => window.scrollTo(0, 240));
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Karte vergrössern" }).click();
  const locked = await page.evaluate(() => window.scrollY);
  await page.mouse.wheel(0, 700);
  expect(await page.evaluate(() => window.scrollY)).toBe(locked);
  expect(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).overflow,
    ),
  ).toBe("hidden");
  await page.keyboard.press("Escape");
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(before);
});

test("reduced motion jumps the fullscreen camera", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`${origin}/`);
  await page.getByRole("button", { name: "Karte vergrössern" }).click();
  const calls = await page.evaluate(() => window.__karteCalls);
  // why: fullscreen fits the pins in place; reduced motion does that without an ease.
  expect(calls.some((call) => call.type === "fit" && call.duration === 0)).toBe(
    true,
  );
  expect(calls.map((call) => call.type)).not.toContain("easeTo");
});

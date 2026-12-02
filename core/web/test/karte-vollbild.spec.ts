import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { ViteDevServer } from "vite";

import { webRoot } from "./helpers/build-harness";

// The real markup of the pin card, the Ort-Karte templates and the live line.
const auswahlMarkup = readFileSync(
  join(webRoot, "src/components/KartenAuswahl.astro"),
  "utf8",
).replace(/^---[\s\S]*?---\n/, "");

const ortKoepfe = JSON.stringify({
  gz: {
    titel: "GZ Wollishofen",
    adresse: "Bachstrasse 1",
    quartier: "Wollishofen",
    href: "/de/treffpunkt/gz/",
  },
});

const html = `<!doctype html>
<html lang="de">
  <head>
    <meta charset="utf-8" />
    <link rel="stylesheet" href="/src/styles/kopf.css" />
    <link rel="stylesheet" href="/src/styles/filter.css" />
    <link rel="stylesheet" href="/src/styles/karte.css" />
    <link rel="stylesheet" href="/src/styles/karte-auswahl.css" />
  </head>
  <body>
    <div class="page-shell">
      <header class="site-header">Kopf</header>
      <div class="satz-kopf" data-mount="karte">
        <h1 class="satz-titel" data-mount="karte">18 Treffpunkte in der Stadt</h1>
      </div>
      <div class="karte-wrap karte-wrap--streifen" data-karte-wrap>
        <div
          id="chreisplus-karte"
          class="karte-canvas"
          data-karte
          aria-label="3 Treffpunkte"
          tabindex="0"
          data-ort-koepfe='${ortKoepfe}'
        >${auswahlMarkup}</div>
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

const map = (page: import("@playwright/test").Page) =>
  page.locator("[data-karte]");
const pinCard = (page: import("@playwright/test").Page) =>
  page.locator("[data-karte-auswahl]");
const ortCard = (page: import("@playwright/test").Page) =>
  page.locator("[data-ort-karte]");
const live = (page: import("@playwright/test").Page) =>
  page.locator("[data-karte-auswahl-ansage]");

test.describe("selection in fullscreen", () => {
  test("a tap on a pin of the closed strip opens fullscreen with its card", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => {
      errors.push(error.message);
    });
    await page.goto(`${origin}/`);
    await page.evaluate(() => window.__tapPin("p1", "treffpunkt"));
    await expect(map(page)).toHaveAttribute("data-karte-vollbild", "true");
    await expect(page).toHaveURL(/\?karte=voll&auswahl=p1$/);
    await expect(pinCard(page)).toBeVisible();
    await expect(pinCard(page).locator("a").first()).toHaveText("Muraltengut");
    // why: the fullscreen focus microtask must not take the card title away.
    await expect(pinCard(page).locator("a").first()).toBeFocused();
    await expect(live(page)).toHaveText("Muraltengut, Treffpunkt");
    expect(errors).toEqual([]);
  });

  test("a tap on a stack opens the Ort-Karte, focus on its first row", async ({
    page,
  }) => {
    await page.goto(`${origin}/`);
    await page.evaluate(() => window.__tapPin("a1", "aktivitaet"));
    await expect(page).toHaveURL(/\?karte=voll&auswahl=ort-gz$/);
    await expect(ortCard(page)).toBeVisible();
    await expect(pinCard(page)).toBeHidden();
    await expect(page.locator(".ort-karte__link").first()).toBeFocused();
    await expect(live(page)).toHaveText("GZ Wollishofen, 2 Aktivitäten");
  });

  test("a place without a head keeps its geo: key in the URL", async ({
    page,
  }) => {
    await page.goto(`${origin}/`);
    await page.evaluate(() => window.__tapPin("g1", "ressource"));
    await expect(page).toHaveURL(
      /\?karte=voll&auswahl=ort-geo%3A47\.31%2C8\.52$/,
    );
    await expect(ortCard(page)).toBeVisible();
    await page.reload();
    await expect(ortCard(page)).toBeVisible();
  });

  test("Escape closes the card first and keeps fullscreen, a second Escape closes it", async ({
    page,
  }) => {
    await page.goto(`${origin}/`);
    await page.evaluate(() => window.__tapPin("p1", "treffpunkt"));
    await expect(pinCard(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pinCard(page)).toBeHidden();
    await expect(map(page)).toHaveAttribute("data-karte-vollbild", "true");
    await expect(page).toHaveURL(/\?karte=voll$/);
    await expect(map(page)).toBeFocused();
    await expect(live(page)).toHaveText("");
    await page.keyboard.press("Escape");
    await expect(map(page)).not.toHaveAttribute("data-karte-vollbild", "true");
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole("button", { name: "Karte vergrössern" }),
    ).toBeFocused();
  });

  test("the close button of either card closes it and keeps fullscreen", async ({
    page,
  }) => {
    await page.goto(`${origin}/`);
    await page.evaluate(() => window.__tapPin("p1", "treffpunkt"));
    await page.locator(".karte-auswahl__zu").click();
    await expect(pinCard(page)).toBeHidden();
    await expect(page).toHaveURL(/\?karte=voll$/);
    await expect(map(page)).toBeFocused();

    await page.evaluate(() => window.__tapPin("a1", "aktivitaet"));
    await expect(ortCard(page)).toBeVisible();
    await page.locator("[data-auswahl-schliessen]").click();
    await expect(ortCard(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\?karte=voll$/);
    await expect(map(page)).toBeFocused();
    await expect(map(page)).toHaveAttribute("data-karte-vollbild", "true");
  });

  test("a click on bare map closes the card, a click on a pin does not", async ({
    page,
  }) => {
    await page.goto(`${origin}/`);
    await page.evaluate(() => window.__tapPin("p1", "treffpunkt"));
    await page.evaluate(() => window.__tapMap(true));
    await expect(pinCard(page)).toBeVisible();
    await page.evaluate(() => window.__tapMap(false));
    await expect(pinCard(page)).toBeHidden();
    await expect(page).toHaveURL(/\?karte=voll$/);
    await expect(map(page)).toBeFocused();
    await expect(map(page)).toHaveAttribute("data-karte-vollbild", "true");
  });

  test("Back closes the card first, then fullscreen", async ({ page }) => {
    await page.goto(`${origin}/`);
    await page.evaluate(() => window.__tapPin("p1", "treffpunkt"));
    await expect(pinCard(page)).toBeVisible();
    await page.goBack();
    await expect(pinCard(page)).toBeHidden();
    await expect(page).toHaveURL(/\?karte=voll$/);
    await expect(map(page)).toHaveAttribute("data-karte-vollbild", "true");
    await page.goBack();
    await expect(map(page)).not.toHaveAttribute("data-karte-vollbild", "true");
    await expect(page).toHaveURL(/\/$/);
  });

  test("another marker replaces the card, so one Back still closes it", async ({
    page,
  }) => {
    await page.goto(`${origin}/`);
    await page.evaluate(() => window.__tapPin("p1", "treffpunkt"));
    await page.evaluate(() => window.__tapPin("p2", "ressource"));
    await expect(page).toHaveURL(/auswahl=p2$/);
    await expect(pinCard(page).locator(".ressource-pin__titel")).toHaveText(
      "Werkstatt",
    );
    await page.evaluate(() => window.__tapPin("a1", "aktivitaet"));
    await expect(pinCard(page)).toBeHidden();
    await expect(ortCard(page)).toHaveCount(1);
    await page.goBack();
    await expect(ortCard(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\?karte=voll$/);
  });

  test("shrinking the map with a card open goes back to the closed page", async ({
    page,
  }) => {
    await page.goto(`${origin}/`);
    await page.evaluate(() => window.__tapPin("p1", "treffpunkt"));
    await expect(pinCard(page)).toBeVisible();
    await page
      .getByRole("button", { name: "Karte verkleinern" })
      .dispatchEvent("click");
    await expect(map(page)).not.toHaveAttribute("data-karte-vollbild", "true");
    await expect(pinCard(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
  });

  test("a URL with auswahl opens fullscreen with the card and the marker in view", async ({
    page,
  }) => {
    await page.goto(`${origin}/?karte=voll&auswahl=p-top`);
    await expect(map(page)).toHaveAttribute("data-karte-vollbild", "true");
    await expect(pinCard(page)).toBeVisible();
    await expect(pinCard(page).locator("a").first()).toBeFocused();
    await expect(live(page)).toHaveText("Obenauf, Aktivität");
    const calls = await page.evaluate(() => window.__karteCalls);
    expect(calls.some((c) => c.type === "easeTo" && c.center)).toBe(true);
    // why: the paper fade over the fullscreen header ends at 246px from 64rem;
    // the selected marker's radius is 21px.
    const markerY = await page.evaluate(
      () => window.__karteMap.project([8.5, 47.312]).y,
    );
    expect(markerY - 21).toBeCloseTo(246, 3);
    // Closing a card the URL opened has no entry to go back to.
    await page.keyboard.press("Escape");
    await expect(pinCard(page)).toBeHidden();
    await expect(page).toHaveURL(/\?karte=voll$/);
  });

  test("a URL with an ort opens the Ort-Karte", async ({ page }) => {
    await page.goto(`${origin}/?karte=voll&auswahl=ort-gz`);
    await expect(ortCard(page)).toBeVisible();
    await expect(page.locator(".ort-karte__link").first()).toBeFocused();
  });

  test("reduced motion jumps the camera for the card", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`${origin}/?karte=voll&auswahl=p-top`);
    await expect(pinCard(page)).toBeVisible();
    const calls = await page.evaluate(() => window.__karteCalls);
    expect(calls.some((c) => c.type === "jumpTo" && c.center)).toBe(true);
    expect(calls.map((c) => c.type)).not.toContain("easeTo");
  });

  test("a swipe down of 60px closes the card on a narrow screen only", async ({
    page,
  }) => {
    const swipe = (dy: number) =>
      page.evaluate((travel) => {
        const el = document.querySelector("[data-karte-auswahl]");
        if (!el) throw new Error("no card");
        const touch = (y: number) =>
          new Touch({ identifier: 1, target: el, clientX: 100, clientY: y });
        el.dispatchEvent(
          new TouchEvent("touchstart", {
            bubbles: true,
            touches: [touch(300)],
          }),
        );
        el.dispatchEvent(
          new TouchEvent("touchend", {
            bubbles: true,
            changedTouches: [touch(300 + travel)],
          }),
        );
      }, dy);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${origin}/`);
    await page.evaluate(() => window.__tapPin("p1", "treffpunkt"));
    await expect(pinCard(page)).toBeVisible();
    await swipe(40);
    await expect(pinCard(page)).toBeVisible();
    await swipe(80);
    await expect(pinCard(page)).toBeHidden();
    await expect(page).toHaveURL(/\?karte=voll$/);
    await expect(map(page)).toBeFocused();

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => window.__tapPin("p1", "treffpunkt"));
    await expect(pinCard(page)).toBeVisible();
    await swipe(120);
    await expect(pinCard(page)).toBeVisible();
  });
});

const KREIS_2 = {
  west: 8.5006,
  south: 47.3202,
  east: 8.5539,
  north: 47.3695,
};

async function expectKreisFrame(page: import("@playwright/test").Page) {
  await expect
    .poll(() =>
      page.evaluate((kreis) => {
        const fits = window.__karteCalls.filter((call) => call.type === "fit");
        const fit = fits[fits.length - 1];
        if (fit?.type !== "fit") return null;
        const [[west, south], [east, north]] = fit.visible;
        return {
          bearing: fit.bearing,
          pitch: fit.pitch,
          tight: window.__karteMap.getZoom() > 13,
          covers:
            west <= kreis.west &&
            south <= kreis.south &&
            east >= kreis.east &&
            north >= kreis.north,
        };
      }, KREIS_2),
    )
    .toEqual({ bearing: 78, pitch: 45, tight: true, covers: true });
}

test.describe("fullscreen frames the Kreis", () => {
  test.use({ viewport: { width: 1440, height: 1600 } });

  test("the expand button fits Kreis 2 once the canvas is the viewport", async ({
    page,
  }) => {
    await page.goto(`${origin}/`);
    await page.getByRole("button", { name: "Karte vergrössern" }).click();
    await expectKreisFrame(page);
  });

  test("a load with karte=voll fits Kreis 2", async ({ page }) => {
    await page.goto(`${origin}/?karte=voll`);
    await expectKreisFrame(page);
  });

  test("a load with karte=voll and auswahl fits Kreis 2", async ({ page }) => {
    await page.goto(`${origin}/?karte=voll&auswahl=p1`);
    await expect(pinCard(page)).toBeVisible();
    await expectKreisFrame(page);
  });
});

import { expect, test } from "@playwright/test";

const baseUrl = process.env.A11Y_BASE_URL ?? "http://127.0.0.1:4321";

test("narrow Kreis hero map is a full-width strip under the text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto(new URL("/de/kreis/1/", baseUrl).href);
  expect(response?.ok()).toBe(true);

  const map = page.locator(".kreis-hero .karte-wrap--hero");
  const box = await map.boundingBox();
  expect(box).not.toBeNull();
  if (box === null) return;
  expect(box.x).toBe(0);
  expect(box.width).toBe(390);
  expect(box.height).toBe(480);

  const copy = await page.locator(".kreis-hero__copy").boundingBox();
  expect(copy).not.toBeNull();
  if (copy === null) return;
  expect(copy.y + copy.height).toBeLessThanOrEqual(box.y + 1);

  const legend = await page.locator(".kreis-legende").boundingBox();
  expect(legend).not.toBeNull();
  if (legend === null) return;
  expect(legend.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
});

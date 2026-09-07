import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { a11yPaths } from "./inventory";

const baseUrl = process.env.A11Y_BASE_URL ?? "http://127.0.0.1:4321";
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test("desktop menu disclosures are independent and closed links stay hidden", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(new URL("/de/liste/", baseUrl).toString());
  const groups = page.locator(".site-header__group");
  await groups.nth(0).locator("summary").click();
  await groups.nth(1).locator("summary").click();
  await expect(groups.nth(0)).toHaveAttribute("open", "");
  await expect(groups.nth(1)).toHaveAttribute("open", "");
  await groups.nth(2).locator("a").first().focus();
  await expect(groups.nth(2).locator("a").first()).not.toBeFocused();
});

test("portal navigation landmark stays in the accessibility tree", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(new URL("/de/liste/", baseUrl).toString());
  await expect(
    page.getByRole("navigation", { name: "Portalnavigation" }),
  ).toBeVisible();
});

test("dedicated search page shows the search field on arrival", async ({
  page,
}) => {
  await page.goto(new URL("/de/suche/", baseUrl).toString());
  const searchDetails = page.locator("details.header-search");
  await expect(searchDetails).toHaveAttribute("open", "");
  await expect(page.locator("#site-suche")).toBeVisible();
});

test("reduced motion keeps static arrow rotation without transitions", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(new URL("/de/liste/", baseUrl).toString());
  const summary = page
    .locator(".site-header__group")
    .first()
    .locator("summary");

  const closed = await summary.evaluate((element) => {
    const styles = getComputedStyle(element, "::after");
    return {
      transform: styles.transform,
      transitionDuration: styles.transitionDuration,
    };
  });
  expect(closed.transitionDuration).toBe("0s");
  await summary.click();
  const open = await summary.evaluate((element) => {
    const styles = getComputedStyle(element, "::after");
    return {
      transform: styles.transform,
      transitionDuration: styles.transitionDuration,
    };
  });
  expect(open.transitionDuration).toBe("0s");
  expect(open.transform).not.toBe(closed.transform);
});

for (const path of a11yPaths()) {
  test(`${path} has no axe violations`, async ({ page }) => {
    const response = await page.goto(new URL(path, baseUrl).toString());
    expect(
      response && response.status() < 400,
      `${path} returned HTTP ${response?.status() ?? "no response"}`,
    ).toBe(true);

    const results = await new AxeBuilder({ page }).withTags(tags).analyze();

    expect(results.violations).toEqual([]);
  });
}

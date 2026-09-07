import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import { a11yPaths } from "./inventory";

const baseUrl = process.env.A11Y_BASE_URL ?? "http://127.0.0.1:4321";
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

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

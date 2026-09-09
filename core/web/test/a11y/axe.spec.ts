import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";

import { a11yPaths } from "./inventory";

const baseUrl = process.env.A11Y_BASE_URL ?? "http://127.0.0.1:4321";
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const MIN_TOUCH_PX = 44;

async function snapshotFocusStyles(locator: Locator): Promise<{
  outlineWidth: string;
  outlineStyle: string;
  outlineColor: string;
  boxShadow: string;
}> {
  return locator.evaluate((element) => {
    const styles = getComputedStyle(element);
    return {
      outlineWidth: styles.outlineWidth,
      outlineStyle: styles.outlineStyle,
      outlineColor: styles.outlineColor,
      boxShadow: styles.boxShadow,
    };
  });
}

function isTransparentColor(color: string): boolean {
  return (
    color === "transparent" ||
    color === "rgba(0, 0, 0, 0)" ||
    /,\s*0\)$/.test(color)
  );
}

function isVisibleBoxShadow(shadow: string): boolean {
  if (shadow === "none" || shadow.trim() === "") {
    return false;
  }
  return !/^rgba?\([^)]*,\s*0(?:\.0+)?\s*\)/.test(shadow);
}

function focusIndicatorBecameVisible(
  before: Awaited<ReturnType<typeof snapshotFocusStyles>>,
  after: Awaited<ReturnType<typeof snapshotFocusStyles>>,
): boolean {
  const widthBefore = Number.parseFloat(before.outlineWidth) || 0;
  const widthAfter = Number.parseFloat(after.outlineWidth) || 0;
  const outlineDrawable = after.outlineStyle !== "none" && widthAfter > 0;
  const outlineChanged =
    outlineDrawable &&
    (widthAfter > widthBefore ||
      before.outlineStyle === "none" ||
      (before.outlineColor !== after.outlineColor &&
        !isTransparentColor(after.outlineColor)));

  const shadowChanged =
    isVisibleBoxShadow(after.boxShadow) &&
    before.boxShadow !== after.boxShadow &&
    isVisibleBoxShadow(after.boxShadow);

  return outlineChanged || shadowChanged;
}

async function tabUntilFocused(
  page: Page,
  locator: Locator,
  maxTabs = 60,
): Promise<void> {
  for (let step = 0; step < maxTabs; step += 1) {
    if (
      await locator.evaluate((element) => element === document.activeElement)
    ) {
      return;
    }
    await page.keyboard.press("Tab");
  }
  await expect(locator).toBeFocused();
}

async function expectKeyboardFocusVisible(
  page: Page,
  locator: Locator,
): Promise<void> {
  const before = await snapshotFocusStyles(locator);
  await tabUntilFocused(page, locator);
  const after = await snapshotFocusStyles(locator);
  expect(focusIndicatorBecameVisible(before, after)).toBe(true);
}

async function expectTabFocusVisible(
  page: Page,
  locator: Locator,
): Promise<void> {
  const before = await snapshotFocusStyles(locator);
  await page.keyboard.press("Tab");
  await expect(locator).toBeFocused();
  const after = await snapshotFocusStyles(locator);
  expect(focusIndicatorBecameVisible(before, after)).toBe(true);
}

function hexToRgb(hex: string): string | null {
  const normalized = hex.trim().replace("#", "");
  if (!/^[0-9a-f]{6}$/i.test(normalized)) {
    return null;
  }
  const value = Number.parseInt(normalized, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgb(${r}, ${g}, ${b})`;
}

test("Ressourcen submenu exposes one link and orientation labels", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(new URL("/de/liste/", baseUrl).toString());
  const group = page.locator(".site-header__group--ressource");
  await group.locator("summary").click();
  await expect(group.locator(".site-header__links a")).toHaveCount(1);
  await expect(group.locator(".site-header__links a").first()).toHaveText(
    "Alle Ressourcen",
  );
  await expect(group.locator(".site-header__label")).toHaveCount(3);
  await expect(group.getByText("räume", { exact: true })).toHaveAttribute(
    "class",
    "site-header__label",
  );
  await group.getByText("räume", { exact: true }).focus();
  await expect(group.getByText("räume", { exact: true })).not.toBeFocused();
});

test("mobile touch targets meet 44px for filter, view, and card links", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(new URL("/de/liste/aktivitaet/", baseUrl).toString());

  for (const selector of [
    'nav[aria-label="Filter"] a',
    'nav[aria-label="Ansicht"] a',
    ".entry-card li > a",
  ]) {
    const target = page.locator(selector).first();
    await expect(target).toBeVisible();
    const box = await target.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
  }
});

for (const [typeKey, markerVar] of [
  ["aktivitaet", "--color-type-aktivitaet-marker"],
  ["treffpunkt", "--color-type-treffpunkt-marker"],
] as const) {
  test(`entry cards on ${typeKey} lists apply type marker tokens to category chips`, async ({
    page,
  }) => {
    await page.goto(new URL(`/de/liste/${typeKey}/`, baseUrl).toString());
    const chip = page.locator(".entry-card .category-icon-chip").first();
    await expect(chip).toBeVisible();

    const match = await page.evaluate(
      ({ markerVariable }: { markerVariable: string }) => {
        const card = document.querySelector(".entry-card");
        const chipEl = card?.querySelector(".category-icon-chip");
        if (!card || !chipEl) {
          return { ok: false, reason: "missing card or chip" };
        }

        const root = getComputedStyle(document.documentElement);
        const expectedHex = root.getPropertyValue(markerVariable).trim();
        const chipBg = getComputedStyle(chipEl).backgroundColor;
        const cardStyle = card.getAttribute("style") ?? "";
        const passesToken =
          cardStyle.includes(markerVariable) &&
          cardStyle.includes("-marker-text");

        return {
          ok: passesToken,
          chipBg,
          expectedHex,
        };
      },
      { markerVariable: markerVar },
    );

    expect(match.ok, match.reason ?? "marker vars missing on card").toBe(true);
    const expectedRgb = hexToRgb(match.expectedHex ?? "");
    expect(expectedRgb, `invalid marker hex ${match.expectedHex}`).toBeTruthy();
    expect(match.chipBg).toBe(expectedRgb);
  });
}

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

const ABO_PANEL_ROUTE = "/de/liste/aktivitaet/kategorie/food/";
const ABO_TOKENLESS_ROUTES = [
  "/de/abo/hinweis/",
  "/de/abo/bestaetigen/",
  "/de/abo/verwalten/",
  "/de/abo/beenden/",
] as const;

test("Mail-Abo panel disclosure supports keyboard focus through form controls", async ({
  page,
}) => {
  await page.goto(new URL(ABO_PANEL_ROUTE, baseUrl).toString());
  const details = page.locator(".abo-panel__details");
  await expect(details).toHaveCount(1);

  const summary = details.locator("summary");
  await expectKeyboardFocusVisible(page, summary);
  await page.keyboard.press("Enter");
  await expect(details).toHaveAttribute("open", "");

  const email = details.locator('input[type="email"]');
  const weekly = details.locator('input[value="woechentlich"]');
  const monthly = details.locator('input[value="monatlich"]');
  const submit = details.locator('button[type="submit"]');

  await expectTabFocusVisible(page, email);

  const weeklyBefore = await snapshotFocusStyles(weekly);
  await page.keyboard.press("Tab");
  await expect(weekly).toBeFocused();
  expect(
    focusIndicatorBecameVisible(
      weeklyBefore,
      await snapshotFocusStyles(weekly),
    ),
  ).toBe(true);

  await page.keyboard.press("ArrowRight");
  await expect(monthly).toBeFocused();
  await expect(monthly).toBeChecked();
  await expect(weekly).not.toBeChecked();

  const submitBefore = await snapshotFocusStyles(submit);
  await page.keyboard.press("Tab");
  await expect(submit).toBeFocused();
  expect(
    focusIndicatorBecameVisible(
      submitBefore,
      await snapshotFocusStyles(submit),
    ),
  ).toBe(true);
});

for (const path of ABO_TOKENLESS_ROUTES) {
  test(`${path} exposes keyboard focus on Zur Startseite`, async ({ page }) => {
    await page.goto(new URL(path, baseUrl).toString());
    const homeLink = page.getByRole("link", { name: "Zur Startseite" });
    await expect(homeLink).toBeVisible();
    await expectKeyboardFocusVisible(page, homeLink);
  });
}

const TREFFPUNKT_DETAIL_ROUTE = "/de/treffpunkt/park/";

test(`${TREFFPUNKT_DETAIL_ROUTE} exposes keyboard focus on Kontakt links`, async ({
  page,
}) => {
  await page.goto(new URL(TREFFPUNKT_DETAIL_ROUTE, baseUrl).toString());
  const website = page.getByRole("link", { name: "example.org" }).first();
  const email = page.getByRole("link", { name: "park@example.org" });
  const phone = page.getByRole("link", { name: "+41 44 111 22 33" });

  await expect(website).toBeVisible();
  await expect(email).toBeVisible();
  await expect(phone).toBeVisible();
  await expectKeyboardFocusVisible(page, website);
  await expectKeyboardFocusVisible(page, email);
  await expectKeyboardFocusVisible(page, phone);
});

test(`${TREFFPUNKT_DETAIL_ROUTE} has no axe violations`, async ({ page }) => {
  const response = await page.goto(
    new URL(TREFFPUNKT_DETAIL_ROUTE, baseUrl).toString(),
  );
  expect(
    response && response.status() < 400,
    `${TREFFPUNKT_DETAIL_ROUTE} returned HTTP ${response?.status() ?? "no response"}`,
  ).toBe(true);

  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(results.violations).toEqual([]);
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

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

test("Ressourcen header group links to the type overview", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(new URL("/de/liste/", baseUrl).toString());
  await page.getByRole("button", { name: "Menü" }).click();
  const group = page.locator(".site-header__group--ressource");
  await expect(group).toBeVisible();
  await expect(group).toHaveAttribute("href", "/de/liste/ressource/");
  await expect(group).toHaveText(/Ressourcen/);
  await expect(page.locator(".site-header__links")).toHaveCount(0);
});

test("mobile touch targets meet 44px for expand, filter bar, and sheet", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto(new URL("/de/karte/treffpunkt/", baseUrl).toString());

  // Hidden from screen readers and the tab order, so not reachable by role.
  const expand = page.locator("[data-karte-vergroessern]");
  const filter = page.locator("#filter-leiste-oeffnen");
  await expect(expand).toBeVisible();
  await expect(filter).toBeVisible();
  for (const target of [expand, filter]) {
    const box = await target.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
  }
  // why: the map is not operable without sight, so its controls are hidden.
  await expect(expand).toHaveAttribute("aria-hidden", "true");
  await expect(expand).toHaveAttribute("tabindex", "-1");
  await expectKeyboardFocusVisible(page, filter);

  await filter.click();
  const dialog = page.getByRole("dialog", { name: "Filter" });
  await expect(dialog).toBeVisible();
  const anzeigen = dialog.locator("button.filter-blatt__anzeigen");
  const face = dialog.locator(".filter-blatt__face").first();
  const thema = dialog
    .locator(".filter-blatt__wahl--kat .filter-blatt__face")
    .first();
  for (const target of [anzeigen, face, thema]) {
    await expect(target).toBeVisible();
    const box = await target.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
  }
  await expectKeyboardFocusVisible(page, anzeigen);

  const results = await new AxeBuilder({ page }).withTags(tags).analyze();
  expect(results.violations).toEqual([]);
});

test("mobile touch targets meet 44px for filter, view, and card links", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 667 });
  // Aktivitäten have no list view; the untyped Liste keeps filter and view.
  await page.goto(new URL("/de/liste/kategorie/meet/", baseUrl).toString());

  for (const selector of [
    'nav[aria-label="Filter"] a',
    'nav[aria-label="Ansicht"] a',
    ".entry-card",
  ]) {
    const target = page.locator(selector).first();
    await expect(target).toBeVisible();
    const box = await target.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(MIN_TOUCH_PX);
  }
});

for (const typeKey of ["treffpunkt"] as const) {
  test(`entry cards on ${typeKey} lists have no category chips`, async ({
    page,
  }) => {
    await page.goto(new URL(`/de/liste/${typeKey}/`, baseUrl).toString());
    await expect(page.locator(".entry-card").first()).toBeVisible();
    await expect(page.locator(".entry-card .category-icon-chip")).toHaveCount(
      0,
    );
  });
}

test("desktop portal groups are overview links with no drawers", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(new URL("/de/liste/", baseUrl).toString());
  const groups = page.locator(".site-header__group");
  await expect(groups).toHaveCount(3);
  await expect(groups.nth(0)).toHaveAttribute("href", "/de/agenda/aktivitaet/");
  await expect(groups.nth(1)).toHaveAttribute("href", "/de/karte/treffpunkt/");
  await expect(groups.nth(2)).toHaveAttribute("href", "/de/liste/ressource/");
  await expect(page.locator(".site-header__links")).toHaveCount(0);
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
  await expect(
    page.getByRole("button", { name: "Suche", exact: true }),
  ).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#site-suche")).toBeVisible();
});

test("header type arrows point right", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(new URL("/de/liste/", baseUrl).toString());
  const arrow = page.locator(".site-header__group .site-header__arrow").first();
  await expect(arrow).toBeVisible();
  const transform = await arrow.evaluate(
    (element) => getComputedStyle(element).transform,
  );
  expect(transform).toBe("matrix(0, -1, 1, 0, 0, 0)");
});

const ABO_PANEL_ROUTE = "/de/liste/kategorie/food/";
const ABO_TOKENLESS_ROUTES = [
  "/de/abo/hinweis/",
  "/de/abo/bestaetigen/",
  "/de/abo/verwalten/",
  "/de/abo/beenden/",
] as const;

test("Mail-Abo panel supports keyboard focus through form controls", async ({
  page,
}) => {
  await page.goto(new URL(ABO_PANEL_ROUTE, baseUrl).toString());
  const details = page.locator(".abo-panel");
  await expect(details).toHaveCount(1);

  const email = details.locator('input[type="email"]');
  const weekly = details.locator('input[value="woechentlich"]');
  const monthly = details.locator('input[value="monatlich"]');
  const submit = details.locator('button[type="submit"]');

  await expectKeyboardFocusVisible(page, email);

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

test("Abo button at the filter sentence opens and closes the popover", async ({
  page,
}) => {
  await page.goto(new URL("/de/agenda/aktivitaet/", baseUrl).toString());
  const trigger = page.getByRole("button", {
    name: "Diese Auswahl abonnieren",
  });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await trigger.click();
  const dialog = page.locator("dialog.abo-blatt-dialog");
  await expect(dialog).toHaveAttribute("open", "");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(
    dialog.getByRole("link", { name: "Kalender abonnieren" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toHaveAttribute("open", "");
  await expect(trigger).toBeFocused();
});

for (const path of ABO_TOKENLESS_ROUTES) {
  test(`${path} exposes keyboard focus on Zur Startseite`, async ({ page }) => {
    await page.goto(new URL(path, baseUrl).toString());
    const homeLink = page.getByRole("link", { name: "Zur Startseite" });
    await expect(homeLink).toBeVisible();
    await expectKeyboardFocusVisible(page, homeLink);
  });
}

const NULLPUNKT_ROUTE = "/de/treffpunkt/nullpunkt-d989c64a/";

test(`${NULLPUNKT_ROUTE} exposes keyboard focus on Kontakt links`, async ({
  page,
}) => {
  await page.goto(new URL(NULLPUNKT_ROUTE, baseUrl).toString());
  // B2: Kontakt is a closed accordion section; the button in its heading
  // opens it.
  const kontakt = page.locator(".detail-abschnitt", {
    has: page.getByRole("heading", { name: "Kontakt" }),
  });
  const schalter = kontakt.getByRole("button", { name: "Kontakt" });
  await expect(schalter).toHaveAttribute("aria-expanded", "false");
  await schalter.click();
  await expect(schalter).toHaveAttribute("aria-expanded", "true");
  const website = kontakt.locator(
    'a[href="https://beispiel.test/nullpunkt-info"]',
  );
  const email = kontakt.getByRole("link", { name: "nullpunkt@beispiel.test" });
  const phone = kontakt.getByRole("link", { name: "+41 44 000 00 01" });

  await expect(website).toBeVisible();
  await expect(email).toBeVisible();
  await expect(phone).toBeVisible();
  await expectKeyboardFocusVisible(page, website);
  await expectKeyboardFocusVisible(page, email);
  await expectKeyboardFocusVisible(page, phone);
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

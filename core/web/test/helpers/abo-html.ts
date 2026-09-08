import { expect } from "vitest";
import { aboPanelIdSuffix } from "../../src/lib/abo/panel-id";
import type { BrowseMount } from "../../src/lib/zeit/windows";
import { assertNoClientJs } from "./build-harness";

export function extractMain(html: string): string {
  const start = html.indexOf("<main");
  const end = html.indexOf("</main>");
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return html.slice(start, end);
}

export function extractAboForm(html: string): string {
  const match = html.match(/<form class="abo-form"[\s\S]*?<\/form>/);
  expect(match, "abo-form").not.toBeNull();
  return match?.[0] ?? "";
}

export type AboPlacementExpectation = {
  mount?: BrowseMount;
  filterPath?: string;
  afterMarkers: string[];
  afterPager?: boolean;
};

export function expectAboPanelPlacement(
  html: string,
  options: AboPlacementExpectation,
): void {
  const main = extractMain(html);
  const panelIdx = main.indexOf('class="abo-panel"');
  const fussIdx = main.indexOf('class="site-fuss"');
  expect(panelIdx, "abo-panel in main").toBeGreaterThanOrEqual(0);
  expect(fussIdx, "site-fuss after abo-panel").toBeGreaterThan(panelIdx);

  for (const marker of options.afterMarkers) {
    const markerIdx = main.lastIndexOf(marker);
    expect(markerIdx, `marker ${marker}`).toBeGreaterThanOrEqual(0);
    expect(panelIdx, `panel after ${marker}`).toBeGreaterThan(markerIdx);
  }

  if (options.afterPager) {
    const pagerIdx = main.lastIndexOf('aria-label="Blättern"');
    expect(pagerIdx).toBeGreaterThanOrEqual(0);
    expect(panelIdx).toBeGreaterThan(pagerIdx);
  }

  if (options.mount && options.filterPath) {
    const suffix = aboPanelIdSuffix(options.mount, options.filterPath);
    expect(main).toContain(`id="abo-panel-heading-${suffix}"`);
  }
}

export function expectPresentedAboFields(
  html: string,
  suffix: string,
  action: string,
): void {
  const form = extractAboForm(html);
  expect(form).toContain(`method="post" action="${action}"`);

  expect(form.match(/type="email"/g)).toHaveLength(1);
  expect(form).toMatch(
    new RegExp(`<label[^>]*for="abo-email-${suffix}"[^>]*>E-Mail<\\/label>`),
  );
  expect(form).toMatch(
    new RegExp(
      `<input[^>]*id="abo-email-${suffix}"[^>]*name="email"[^>]*type="email"`,
    ),
  );

  expect(form.match(/<fieldset/g)?.length).toBe(1);
  expect(form).toContain("<legend>Wie oft?</legend>");
  const radios = form.match(/name="frequenz"[^>]*type="radio"/g) ?? [];
  expect(radios).toHaveLength(2);
  expect(form).toContain('value="woechentlich"');
  expect(form).toContain('value="monatlich"');

  expect(form).toContain('type="hidden" name="filter_pfad"');
  expect(form).toContain('type="hidden" name="filter_version"');
  expect(form).not.toContain('type="hidden" name="email"');

  expect(form).toContain('class="abo-hp"');
  expect(form).toMatch(
    new RegExp(`<label[^>]*for="abo-firma-${suffix}"[^>]*>Firma<\\/label>`),
  );
  expect(form).toMatch(
    new RegExp(
      `<input[^>]*id="abo-firma-${suffix}"[^>]*name="firma"[^>]*tabindex="-1"`,
    ),
  );

  expect(form).not.toContain("<select");
  expect(form).not.toContain("<textarea");
  expect(form.match(/<button/g)?.length).toBe(1);
}

export function expectNoCalendarLink(html: string): void {
  const panel = html.match(/<section class="abo-panel"[\s\S]*?<\/section>/);
  const scope = panel?.[0] ?? html;
  expect(scope).not.toContain('href="/export/');
  expect(scope).not.toContain("In den Kalender");
}

export function expectCalendarLink(html: string, href: string): void {
  const panel = html.match(/<section class="abo-panel"[\s\S]*?<\/section>/);
  const scope = panel?.[0] ?? html;
  expect(scope).toContain(`href="${href}"`);
  expect(scope).toContain("In den Kalender");
}

export function expectAboBrowseSemantics(html: string): void {
  expect(html).not.toContain("client:");
  assertNoClientJs(html);
}

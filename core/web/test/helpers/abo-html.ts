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

function attr(tag: string, name: string): string | null {
  const match = tag.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"),
  );
  return match?.[1] ?? match?.[2] ?? null;
}

function stripHoneypot(formHtml: string): string {
  return formHtml.replace(/<div class="abo-hp"[\s\S]*?<\/div>\s*/i, "");
}

function collectTags(html: string, tag: string): string[] {
  const tags: string[] = [];
  const re = new RegExp(`<${tag}\\b[^>]*>`, "gi");
  for (const match of html.matchAll(re)) {
    tags.push(match[0]);
  }
  return tags;
}

function isHiddenInput(tag: string): boolean {
  return attr(tag, "type")?.toLowerCase() === "hidden";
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
  expect(panelIdx, "abo-panel in main").toBeGreaterThanOrEqual(0);
  expect(main, "site-fuss stays outside main").not.toContain(
    'class="site-fuss"',
  );
  const fussIdx = html.indexOf('class="site-fuss"');
  expect(fussIdx, "site-fuss after main").toBeGreaterThan(
    html.indexOf("</main>"),
  );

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

  const presented = stripHoneypot(form);
  const inputTags = collectTags(presented, "input");
  const hiddenInputs = inputTags.filter(isHiddenInput);
  const visibleInputs = inputTags.filter((tag) => !isHiddenInput(tag));

  expect(hiddenInputs.map((tag) => attr(tag, "name"))).toEqual([
    "filter_pfad",
    "filter_version",
  ]);

  const emailInputs = visibleInputs.filter(
    (tag) => attr(tag, "type")?.toLowerCase() === "email",
  );
  const radioInputs = visibleInputs.filter(
    (tag) => attr(tag, "type")?.toLowerCase() === "radio",
  );
  const otherVisibleInputs = visibleInputs.filter((tag) => {
    const type = attr(tag, "type")?.toLowerCase() ?? "text";
    return type !== "email" && type !== "radio";
  });

  expect(emailInputs, "presented email inputs").toHaveLength(1);
  expect(radioInputs, "presented frequency radios").toHaveLength(2);
  expect(otherVisibleInputs, "unexpected visible inputs").toHaveLength(0);
  expect(collectTags(presented, "select"), "presented selects").toHaveLength(0);
  expect(
    collectTags(presented, "textarea"),
    "presented textareas",
  ).toHaveLength(0);
  expect(
    collectTags(presented, "fieldset"),
    "presented fieldsets",
  ).toHaveLength(1);
  expect(presented).toContain("<legend>Wie oft?</legend>");

  const emailTag = emailInputs[0];
  expect(attr(emailTag, "id")).toBe(`abo-email-${suffix}`);
  expect(attr(emailTag, "name")).toBe("email");
  expect(emailTag).toMatch(/spellcheck="false"/);
  expect(form).toMatch(
    new RegExp(`<label[^>]*for="abo-email-${suffix}"[^>]*>E-Mail<\\/label>`),
  );

  for (const radioTag of radioInputs) {
    expect(attr(radioTag, "name")).toBe("frequenz");
  }
  expect(radioInputs.some((tag) => attr(tag, "value") === "woechentlich")).toBe(
    true,
  );
  expect(radioInputs.some((tag) => attr(tag, "value") === "monatlich")).toBe(
    true,
  );

  expect(form).toMatch(/<div class="abo-hp"[^>]*aria-hidden="true"/);
  const honeypotInputs = collectTags(form, "input").filter(
    (tag) =>
      form.indexOf(tag) > form.indexOf('class="abo-hp"') && !isHiddenInput(tag),
  );
  expect(honeypotInputs, "honeypot visible input").toHaveLength(1);
  expect(attr(honeypotInputs[0], "id")).toBe(`abo-firma-${suffix}`);
  expect(attr(honeypotInputs[0], "name")).toBe("firma");
  expect(honeypotInputs[0]).toMatch(/tabindex="-1"/);
  expect(honeypotInputs[0]).toMatch(/autocomplete="off"/);
  expect(form).toMatch(
    new RegExp(`<label[^>]*for="abo-firma-${suffix}"[^>]*>Firma<\\/label>`),
  );

  expect(collectTags(form, "button"), "submit buttons").toHaveLength(1);
}

export function expectNoCalendarLink(html: string): void {
  const panel = html.match(/<section class="abo-panel"[\s\S]*?<\/section>/);
  const scope = panel?.[0] ?? html;
  expect(scope).not.toContain("/de/kalender/filter/");
  expect(scope).not.toContain("Kalender abonnieren");
}

export function expectCalendarLink(html: string, href: string): void {
  const panel = html.match(/<section class="abo-panel"[\s\S]*?<\/section>/);
  const scope = panel?.[0] ?? html;
  expect(scope).toContain(`href="${href}"`);
  expect(scope).toContain("Kalender abonnieren");
  expect(scope).toContain('aria-live="polite"');
}

export function expectAboBrowseSemantics(html: string): void {
  expect(html).not.toContain("client:");
  assertNoClientJs(html);
}

export function expectAboConfirmForm(html: string, token: string): void {
  expect(html).toContain("<h1>Mail-Abo bestätigen</h1>");
  const form = extractAboForm(html);
  expect(form).toContain('method="post"');
  expect(form).toContain(`name="token" value="${token}"`);
  expect(form).toContain('type="hidden"');
  expect(form).toContain("Mail-Abo bestätigen");
  expect(form.match(/<button/g)?.length).toBe(1);
  assertNoClientJs(html);
}

export function expectAboManageForms(html: string, token: string): void {
  expect(html).toContain("<h1>Mail-Abo verwalten</h1>");
  const forms = html.match(/<form class="abo-form"[\s\S]*?<\/form>/g) ?? [];
  expect(forms.length).toBeGreaterThanOrEqual(2);
  for (const form of forms) {
    expect(form).toContain('method="post"');
    expect(form).toContain(`name="token" value="${token}"`);
  }
  expect(html).toContain('name="frequenz"');
  expect(html).toContain('name="email"');
  expect(html).toContain('type="hidden" name="action"');
  assertNoClientJs(html);
}

export function expectAboDeleteForm(html: string, token: string): void {
  expect(html).toContain("<h1>Mail-Abo beenden</h1>");
  const form = extractAboForm(html);
  expect(form).toContain('method="post"');
  expect(form).toContain(`name="token" value="${token}"`);
  expect(form).toContain("Mail-Abo endgültig beenden");
  expect(form.match(/<button/g)?.length).toBe(1);
  assertNoClientJs(html);
}

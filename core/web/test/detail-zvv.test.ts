import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { zvvFahrplanHref } from "../src/lib/detail/zvv";
import { webRoot } from "./helpers/build-harness";

function parseHref(href: string): URL {
  return new URL(href);
}

function readSrc(relativePath: string): string {
  return readFileSync(join(webRoot, "src", relativePath), "utf8");
}

describe("zvvFahrplanHref", () => {
  it("builds the Fahrplan URL from title and pin coordinates", () => {
    const href = zvvFahrplanHref({
      title: "Glaubten-Müseli (Süd)",
      lat: 47.40754,
      lon: 8.512166,
    });
    expect(href).not.toBeNull();
    const url = parseHref(href!);
    expect(url.protocol).toBe("https:");
    expect(url.hostname).toBe("www.zvv.ch");
    expect(url.pathname).toBe("/de/fahrplan-und-informationen/fahrplan.html");
    expect(url.searchParams.get("toname")).toBe("Glaubten-Müseli (Süd)");
    expect(url.searchParams.get("tolat")).toBe("47.40754");
    expect(url.searchParams.get("tolon")).toBe("8.512166");
    expect(url.searchParams.has("fromname")).toBe(false);
  });

  it("encodes special characters so decoded toname round-trips", () => {
    const href = zvvFahrplanHref({
      title: "Park & Café, Zürich",
      lat: 47.38,
      lon: 8.54,
    });
    expect(href).not.toBeNull();
    expect(parseHref(href!).searchParams.get("toname")).toBe(
      "Park & Café, Zürich",
    );
  });

  it("returns null for an empty title", () => {
    expect(zvvFahrplanHref({ title: "   ", lat: 47.38, lon: 8.54 })).toBeNull();
  });

  it("returns null for non-finite coordinates", () => {
    expect(
      zvvFahrplanHref({
        title: "Park",
        lat: Number.NaN,
        lon: 8.54,
      }),
    ).toBeNull();
  });
});

describe("DetailActions source", () => {
  const src = readSrc("components/DetailActions.astro");

  it("is an aside of icon-only Fahrplan links without a new tab", () => {
    expect(src).toContain('class="detail-actions"');
    expect(src).toContain('class="detail-actions__zvv"');
    expect(src).toContain('aria-label="Fahrplan (ZVV)"');
    expect(src).toContain('title="Fahrplan (ZVV)"');
    expect(src).toContain('viewBox="0 0 24 24"');
    expect(src).toContain("currentColor");
    expect(src).not.toContain("marker-link");
    expect(src).not.toContain('target="_blank"');
    expect(src).not.toContain("<button");
  });
});

describe("detail action rail CSS", () => {
  const detailCss = readSrc("styles/detail.css");
  const themeCss = readSrc("styles/theme.css");

  it("keeps 48rem prose and places a 2.75rem rail from 54rem up", () => {
    expect(themeCss).toMatch(
      /\.page-shell--detail-prose:has\(\.detail-actions\)\s*\{[^}]*max-inline-size:\s*min\(\s*calc\(\s*var\(--detail-prose-max-inline\)\s*\+\s*1rem\s*\+\s*2\.75rem\s*\)/s,
    );
    expect(detailCss).toMatch(/\.detail-hero\s*\{[^}]*display:\s*grid/s);
    expect(detailCss).toMatch(
      /\.detail-hero\s*>\s*\.detail-actions\s*\{[^}]*flex-direction:\s*row/s,
    );
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*54rem\)\s*\{[^}]*\.detail-hero:has\(>\s*\.detail-actions\)\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*var\(--detail-prose-max-inline\)\)\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*54rem\)\s*\{[^}]*\.detail-hero\s*>\s*\.detail-actions\s*\{[^}]*flex-direction:\s*column/s,
    );
    expect(detailCss).toMatch(
      /@media\s*\(min-width:\s*54rem\)\s*\{[^}]*grid-row:\s*2\s*\/\s*-1/s,
    );
  });

  it("styles the tram control as a 2.75rem ink square", () => {
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*min-height:\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*min-width:\s*2\.75rem/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*border:\s*2px\s+solid\s+var\(--color-ink/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv\s*\{[^}]*border-radius:\s*0/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv:hover\s*\{[^}]*color-mix\(\s*in\s+srgb,\s*var\(--color-ink[^)]*\)\s*10%/s,
    );
    expect(detailCss).toMatch(
      /\.detail-actions__zvv:focus-visible\s*\{[^}]*outline:\s*3px\s+solid\s+var\(--focus-color/s,
    );
  });
});

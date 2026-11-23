import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { webRoot } from "./helpers/build-harness";

describe("agenda rail CSS", () => {
  const css = readFileSync(join(webRoot, "src/styles/liste.css"), "utf8");
  it("sticks the rail and shortens labels below desktop", () => {
    expect(css).toMatch(/\.agenda-rail\s*\{[^}]*position:\s*sticky/s);
    expect(css).toMatch(
      /\.agenda-rail\s*\{[^}]*scroll-margin-top:\s*var\(--site-header-offset/s,
    );
    expect(css).toMatch(
      /\.agenda-rail\s*\{[^}]*top:\s*var\(--site-header-offset, 0px\)/s,
    );
    expect(css).toMatch(
      /\.page-shell:has\(\.agenda-rail\)\s+\.agenda-day__date\s*\{[^}]*position:\s*sticky/s,
    );
    expect(css).toMatch(
      /\.page-shell:has\(\.agenda-rail\)\s+\.agenda-day__date\s*\{[^}]*--agenda-rail-height/s,
    );
    expect(css).toMatch(
      /\.page-shell:has\(\.agenda-rail\)\s+\.agenda-day__date\s*\{[^}]*z-index:\s*3/s,
    );
    expect(css).toMatch(
      /\.page-shell:has\(\.agenda-rail\)\s+\.agenda-day\s*\{[^}]*border-block-start:\s*0/s,
    );
    expect(css).toMatch(
      /\.page-shell:has\(\.agenda-rail\)\s+\.agenda-day\s*\+\s*\.agenda-day\s*\{[^}]*margin-top:\s*0/s,
    );
    expect(css).toMatch(
      /\.page-shell:has\(\.agenda-rail\)\s+\.agenda-day\s*>\s*:is\(\.eintrags-liste,\s*p\)\s*\{[^}]*border-block-start:\s*2px/s,
    );
    expect(css).toMatch(
      /\.agenda-day\s*\{[^}]*scroll-margin-top:\s*calc\(\s*var\(--agenda-rail-height, 3\.5rem\)\s*\+\s*var\(--site-header-offset, 0px\)\s*\)/s,
    );
    expect(css).toMatch(
      /html:has\(\.agenda-rail\)\s*\{[^}]*scroll-padding-top:\s*calc\(\s*var\(--agenda-rail-height, 3\.5rem\)\s*\+\s*var\(--site-header-offset, 0px\)\s*\)/s,
    );
    expect(css).toContain(".agenda-rail__short");
    expect(css).toContain(".agenda-rail__long");
    expect(css).toMatch(/\.agenda-rail__dial\s*\{[^}]*pointer-events:\s*none/s);
    expect(css).toMatch(/\.agenda-rail__dial\s*\{[^}]*touch-action:\s*none/s);
    expect(css).toMatch(/\.agenda-rail\s*\{[^}]*user-select:\s*none/s);
    expect(css).toMatch(/\.agenda-rail__day\s*\{[^}]*white-space:\s*nowrap/s);
    expect(css).toContain(".agenda-rail__step");
    expect(css).toContain(".agenda-rail__days");
    expect(css).toContain(".filter-bar__datum");
    expect(css).toContain(".filter-bar__kalender");
    expect(css).toMatch(/\.filter-bar__kalender\s*\{[^}]*border-radius:\s*0/s);
    expect(css).toMatch(
      /\.filter-bar__datum input\[type="date"\]\s*\{[^}]*border:\s*2px solid var\(--color-primary/s,
    );
    expect(css).toMatch(
      /\.agenda-rail__track:focus-within\s*~\s*\.agenda-rail__dial\s*\{[^}]*z-index:\s*0/s,
    );
    expect(css).toMatch(
      /html:has\(\.agenda-rail\)\s*\{[^}]*--agenda-rail-height:\s*3\.5rem/s,
    );
    expect(css).toMatch(
      /html:has\(\.agenda-rail\)\s*\{[^}]*scroll-behavior:\s*smooth/s,
    );
    expect(css).toMatch(
      /prefers-reduced-motion:\s*reduce[\s\S]*html:has\(\.agenda-rail\)\s*\{[^}]*scroll-behavior:\s*auto/s,
    );
    expect(css).toMatch(
      /html\.agenda-rail--dragging\s*\{[^}]*user-select:\s*none/s,
    );
    expect(css).toMatch(
      /html\.agenda-rail--dragging\s*\{[^}]*scroll-behavior:\s*auto/s,
    );
  });
});

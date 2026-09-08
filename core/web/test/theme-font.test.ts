import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildThemeFontFaces,
  serializeCssUrl,
} from "../src/lib/theme/asset-url";
import { webRoot } from "./helpers/build-harness";

describe("serializeCssUrl", () => {
  it("escapes quotes, backslashes, and angle brackets for style safety", () => {
    expect(serializeCssUrl('/theme-assets/x"mask\\test.woff2')).toBe(
      '/theme-assets/x\\"mask\\\\test.woff2',
    );
    expect(serializeCssUrl("/fonts/evil</style><script>.woff2")).toBe(
      "/fonts/evil\\</style\\>\\<script\\>.woff2",
    );
  });

  it("preserves valid local paths with query and fragment", () => {
    expect(serializeCssUrl("/theme-assets/fonts/roboto.woff2?v=2#a")).toBe(
      "/theme-assets/fonts/roboto.woff2?v=2#a",
    );
  });
});

describe("buildThemeFontFaces", () => {
  it("emits @font-face rules for gated local font URLs", () => {
    const css = buildThemeFontFaces({
      regular: "/theme-assets/fonts/roboto-regular.woff2",
      black: "/theme-assets/fonts/roboto-black.woff2",
    });

    expect(css).toContain("font-weight:400");
    expect(css).toContain("font-weight:900");
    expect(css).toContain(
      'url("/theme-assets/fonts/roboto-regular.woff2") format("woff2")',
    );
    expect(css).toContain(
      'url("/theme-assets/fonts/roboto-black.woff2") format("woff2")',
    );
  });

  it.each([
    ["https://evil.example/font.woff2", "https"],
    ["//cdn.example/font.woff2", "protocol-relative"],
    ["javascript:alert(1)", "javascript"],
    ["data:font/woff2;base64,AAAA", "data"],
    [" https://evil.example/font.woff2", "leading whitespace"],
    ["https://evil.example/font.woff2 ", "trailing whitespace"],
  ])("omits @font-face for unsafe font URL %s (%s)", (url) => {
    expect(buildThemeFontFaces({ regular: url, black: null })).toBe("");
    expect(buildThemeFontFaces({ regular: null, black: url })).toBe("");
  });

  it("neither emits external urls nor terminates style for </style> payloads", () => {
    const css = buildThemeFontFaces({
      regular: "/theme-assets/x</style><script>alert(1)</script>.woff2",
      black: null,
    });

    expect(css).not.toMatch(/url\(["']?https?:/);
    expect(css).not.toMatch(/url\(["']?\/\//);
    expect(css).not.toContain("</style>");
    expect(css).toContain("\\<");
    expect(css).toContain("\\>");
    expect(css).toMatch(/@font-face\{[^}]*url\("[^"]*\\<[^"]*"\)/);
  });

  it("ThemeStyles gates fonts through buildThemeFontFaces", () => {
    const themeStyles = readFileSync(
      join(webRoot, "src/components/ThemeStyles.astro"),
      "utf8",
    );

    expect(themeStyles).toContain("buildThemeFontFaces");
    expect(themeStyles).not.toContain("JSON.stringify(regular)");
    expect(themeStyles).not.toContain("JSON.stringify(black)");
  });
});

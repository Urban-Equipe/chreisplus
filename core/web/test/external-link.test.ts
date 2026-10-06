import { describe, expect, it } from "vitest";
import { externalLinkAttrs, isExternalPage } from "../src/lib/external-link";

const page = "https://chreisplus.test/de/rechtliches/";

describe("isExternalPage", () => {
  it("treats other http(s) origins as external pages", () => {
    expect(isExternalPage("https://urban-equipe.ch", page)).toBe(true);
    expect(isExternalPage("//maps.example/dir", page)).toBe(true);
  });

  it("keeps same-site, relative, and non-page links in this tab", () => {
    expect(isExternalPage("/de/liste/", page)).toBe(false);
    expect(isExternalPage("https://chreisplus.test/de/", page)).toBe(false);
    expect(isExternalPage("mailto:hallo@example.org", page)).toBe(false);
    expect(isExternalPage("tel:+41441234567", page)).toBe(false);
  });
});

describe("externalLinkAttrs", () => {
  it("sets a new tab only for an external page", () => {
    expect(externalLinkAttrs("https://urban-equipe.ch", page)).toEqual({
      target: "_blank",
      rel: "noopener noreferrer",
    });
    expect(externalLinkAttrs("/de/liste/", page)).toBeUndefined();
    expect(externalLinkAttrs("mailto:hallo@example.org", page)).toBeUndefined();
  });
});

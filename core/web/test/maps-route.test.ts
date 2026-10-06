import { describe, expect, it } from "vitest";

import { mapsRouteHref } from "../src/lib/detail/maps-route";
import { quelleDomId, quelleVerzeichnisHref } from "../src/lib/quellen/anchor";

describe("mapsRouteHref", () => {
  it("builds a directions URL from coordinates", () => {
    const href = mapsRouteHref({ lat: 47.38, lon: 8.54, address: "Weg 1" });
    expect(href).not.toBeNull();
    const url = new URL(href ?? "");
    expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
    expect(url.searchParams.get("api")).toBe("1");
    expect(url.searchParams.get("destination")).toBe("47.38,8.54");
  });

  it("falls back to a trimmed address and skips an empty destination", () => {
    const href = mapsRouteHref({ address: "  Teststrasse 1, Testquartier " });
    const url = new URL(href ?? "");
    expect(url.searchParams.get("destination")).toBe(
      "Teststrasse 1, Testquartier",
    );
    expect(
      mapsRouteHref({ lat: Number.NaN, lon: 1, address: "  " }),
    ).toBeNull();
  });
});

describe("quelleVerzeichnisHref", () => {
  it("jumps to the source row", () => {
    const srcA = quelleDomId("src-a");
    expect(srcA).toMatch(/^quelle-[a-z0-9]+$/);
    expect(quelleVerzeichnisHref("/", "src-a")).toBe(`/de/quellen/#${srcA}`);
    expect(quelleDomId("jsonld")).not.toMatch(/\bjsonld\b/);
    expect(quelleDomId("///")).toBeNull();
    expect(quelleVerzeichnisHref("/", "///")).toBe("/de/quellen/");
  });
});

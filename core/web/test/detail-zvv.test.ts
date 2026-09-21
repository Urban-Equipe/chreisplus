import { describe, expect, it } from "vitest";

import { zvvFahrplanHref } from "../src/lib/detail/zvv";

function parseHref(href: string): URL {
  return new URL(href);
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
    expect(url.pathname).toBe(
      "/de/fahrplan-und-informationen/fahrplan.html",
    );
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
    expect(
      zvvFahrplanHref({ title: "   ", lat: 47.38, lon: 8.54 }),
    ).toBeNull();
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

import { describe, expect, it } from "vitest";

import {
  KARTE_DATEN_INLINE_LIMIT,
  karteDatenExtern,
  karteDatenPath,
  readKarteDaten,
  registerKarteDaten,
} from "../src/lib/karte/daten";
import { GET } from "../src/pages/de/karte/punkte/[hash].json";

const big = "x".repeat(KARTE_DATEN_INLINE_LIMIT + 1);

describe("karteDatenExtern", () => {
  it("moves big browse and hero maps out of the HTML", () => {
    expect(
      karteDatenExtern({ json: big, mode: "browse", prerendered: false }),
    ).toBe(true);
    expect(
      karteDatenExtern({ json: big, mode: "area", prerendered: false }),
    ).toBe(true);
  });

  it("keeps small maps, locator maps and prerendered pages inline", () => {
    expect(
      karteDatenExtern({ json: "{}", mode: "browse", prerendered: false }),
    ).toBe(false);
    expect(
      karteDatenExtern({ json: big, mode: "locator", prerendered: false }),
    ).toBe(false);
    expect(
      karteDatenExtern({ json: big, mode: "browse", prerendered: true }),
    ).toBe(false);
  });
});

describe("registerKarteDaten", () => {
  it("serves the same JSON under a stable content hash", () => {
    const json = '{"type":"FeatureCollection","features":[]}';
    const hash = registerKarteDaten(json);
    expect(hash).toMatch(/^[0-9a-f]{20}$/);
    expect(registerKarteDaten(json)).toBe(hash);
    expect(readKarteDaten(hash)).toBe(json);
    expect(karteDatenPath("/", hash)).toBe(`/de/karte/punkte/${hash}.json`);
    expect(karteDatenPath("/portal/", hash)).toBe(
      `/portal/de/karte/punkte/${hash}.json`,
    );
  });

  it("refuses unknown and malformed hashes", () => {
    expect(readKarteDaten("0".repeat(20))).toBeNull();
    expect(readKarteDaten("../../etc/passwd")).toBeNull();
  });
});

describe("GET /de/karte/punkte/[hash].json", () => {
  it("answers a registered hash with cacheable JSON and others with 404", async () => {
    const json = '{"type":"FeatureCollection","features":[1]}';
    const hash = registerKarteDaten(json);
    // biome-ignore lint/suspicious/noExplicitAny: the endpoint reads params only.
    const ok = await GET({ params: { hash } } as any);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("Cache-Control")).toContain("immutable");
    expect(await ok.text()).toBe(json);

    // biome-ignore lint/suspicious/noExplicitAny: the endpoint reads params only.
    const missing = await GET({ params: { hash: "f".repeat(20) } } as any);
    expect(missing.status).toBe(404);
    expect(missing.headers.get("Cache-Control")).toBe("no-store");
  });
});

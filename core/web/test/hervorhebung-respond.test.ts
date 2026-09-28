import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

import { readHervorhebungEnv } from "../src/lib/hervorhebung/env";
import { tippResponse } from "../src/lib/hervorhebung/respond";

const instanceDir = fileURLToPath(
  new URL("../../../instance-zuerich", import.meta.url),
);

describe("readHervorhebungEnv", () => {
  it("requires the pocketbase token", () => {
    expect(() =>
      readHervorhebungEnv(
        { CHREISPLUS_INSTANCE: instanceDir },
        { isProd: false },
      ),
    ).toThrow(/PB_API_TOKEN/);
  });

  it("requires the rate-limit salt in production", () => {
    expect(() =>
      readHervorhebungEnv(
        { PB_API_TOKEN: "token", CHREISPLUS_INSTANCE: instanceDir },
        { isProd: true },
      ),
    ).toThrow(/HERVORHEBUNG_RATE_LIMIT_SALT/);
  });

  it("uses the directory name and a fixed collection", () => {
    const env = readHervorhebungEnv(
      {
        PB_API_TOKEN: "token",
        CHREISPLUS_INSTANCE: instanceDir,
        PB_COLLECTION: "meldungen",
      },
      { isProd: false },
    );

    expect(env.instance).toBe("instance-zuerich");
    expect(env.pb).toEqual({
      baseUrl: "http://127.0.0.1:8090",
      collection: "hervorhebungen",
      createToken: "token",
    });
    expect(env.rateLimitSalt).toBe("chreisplus-development-only");
  });

  it("keeps an explicit pocketbase url and salt", () => {
    const env = readHervorhebungEnv(
      {
        PB_API_TOKEN: "token",
        PB_URL: "http://pb.internal:8090",
        HERVORHEBUNG_RATE_LIMIT_SALT: "prod-salt",
        CHREISPLUS_INSTANCE: instanceDir,
      },
      { isProd: true },
    );

    expect(env.pb.baseUrl).toBe("http://pb.internal:8090");
    expect(env.rateLimitSalt).toBe("prod-salt");
  });
});

describe("tippResponse", () => {
  it("redirects a browser form to the confirmation pages", () => {
    const redirectTo = vi.fn(
      (location: string) =>
        new Response(null, { status: 303, headers: { Location: location } }),
    );

    tippResponse({ kind: "ok" }, { json: false }, redirectTo);
    tippResponse({ kind: "error" }, { json: false }, redirectTo);

    expect(redirectTo).toHaveBeenNthCalledWith(1, "/de/hervorheben/danke/");
    expect(redirectTo).toHaveBeenNthCalledWith(2, "/de/hervorheben/fehler/");
  });

  it("returns the same json shape for success and hides every stored field", async () => {
    const response = tippResponse({ kind: "ok" }, { json: true }, vi.fn());

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("returns a failure without a reason", async () => {
    const response = tippResponse({ kind: "error" }, { json: true }, vi.fn());

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ ok: false });
  });
});

describe("hervorheben relay route", () => {
  const source = readFileSync(
    fileURLToPath(
      new URL("../src/pages/de/hervorheben/senden.ts", import.meta.url),
    ),
    "utf8",
  );

  it("stays on the node relay and does not rebuild", () => {
    const respond = readFileSync(
      fileURLToPath(
        new URL("../src/lib/hervorhebung/respond.ts", import.meta.url),
      ),
      "utf8",
    );
    expect(source).toContain("prerender = false");
    expect(source).toContain("TIPP_RATE_LIMIT");
    expect(source).toContain("TIPP_RATE_WINDOW_MS");
    expect(source).toContain("wantsJson");
    expect(respond).toContain("application/json");
    expect(source).not.toContain("QUELLEN_REBUILD");
    expect(source).not.toMatch(/altcha/i);
  });
});

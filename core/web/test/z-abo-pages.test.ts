import { readFileSync, rmSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAboRouteDepsForTests } from "../src/lib/abo/deps";
import {
  expectAboConfirmForm,
  expectAboDeleteForm,
  expectAboManageForms,
} from "./helpers/abo-html";
import { signAboSsrToken, startAboPbMock } from "./helpers/abo-ssr-fixture";
import {
  assertNoClientJs,
  buildWithGermanSeriesFixture,
  mini,
} from "./helpers/build-harness";

const webRoot = fileURLToPath(new URL("..", import.meta.url));
const serverEntry = join(webRoot, "dist", "server", "entry.mjs");

type Handler = (
  req: import("node:http").IncomingMessage,
  res: import("node:http").ServerResponse,
) => void;

async function startHandlerServer(
  handler: Handler,
): Promise<{ origin: string; close: () => Promise<void> }> {
  const server: Server = createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    server.close();
    throw new Error("Failed to bind ephemeral Abo pages server");
  }
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

async function fetchHtml(
  origin: string,
  pathname: string,
  init?: RequestInit,
): Promise<string> {
  const response = await fetch(`${origin}${pathname}`, init);
  expect(response.status).toBe(200);
  return response.text();
}

const ABO_TEST_ENV: Record<string, string> = {
  PB_API_TOKEN: "pb-token",
  SMTP_HOST: "mail.example.org",
  SMTP_PORT: "587",
  SMTP_USER: "smtp-user",
  SMTP_PASS: "smtp-pass",
  SMTP_FROM: "noreply@example.org",
  CHREISPLUS_SITE: "https://stadt.example.org",
  ABO_HMAC_CURRENT_KID: "k2",
  ABO_HMAC_CURRENT_SECRET: "x".repeat(32),
  ABO_RATE_LIMIT_SALT: "rate-limit-salt",
  ABO_BOUNCE_LOCAL: "bounce",
  ABO_BOUNCE_DOMAIN: "bounce.example.org",
  IMAP_HOST: "imap.example.org",
  IMAP_PORT: "993",
  IMAP_USER: "imap-user",
  IMAP_PASS: "imap-pass",
  IMAP_TLS: "true",
};

describe("Abo management pages (rendered)", { timeout: 120_000 }, () => {
  let origin = "";
  let closeServer: (() => Promise<void>) | null = null;
  let closePbMock: (() => Promise<void>) | null = null;
  const savedEnv = { ...process.env };
  let confirmToken = "";
  let manageToken = "";
  let unsubscribeToken = "";

  beforeAll(async () => {
    rmSync(join(webRoot, "dist"), { recursive: true, force: true });
    buildWithGermanSeriesFixture();
    const pbMock = await startAboPbMock();
    closePbMock = pbMock.close;
    Object.assign(process.env, ABO_TEST_ENV);
    process.env.PB_URL = pbMock.origin;
    process.env.CHREISPLUS_INSTANCE = mini;
    process.env.CHREISPLUS_BUILD_TIME = "2026-09-01T10:30:00+02:00";
    process.env.ASTRO_NODE_AUTOSTART = "disabled";
    resetAboRouteDepsForTests();

    confirmToken = signAboSsrToken("confirm");
    manageToken = signAboSsrToken("manage");
    unsubscribeToken = signAboSsrToken("unsubscribe");

    const { handler } = (await import(pathToFileURL(serverEntry).href)) as {
      handler: Handler;
    };
    const server = await startHandlerServer(handler);
    origin = server.origin;
    closeServer = server.close;
  }, 120_000);

  afterAll(async () => {
    const errors: unknown[] = [];
    try {
      await closeServer?.();
    } catch (error) {
      errors.push(error);
    }
    try {
      await closePbMock?.();
    } catch (error) {
      errors.push(error);
    }
    process.env = savedEnv;
    resetAboRouteDepsForTests();
    if (errors.length > 0) {
      throw errors[0];
    }
  });

  it("hinweis renders guidance without mutation forms or client scripts", async () => {
    const html = await fetchHtml(origin, "/de/abo/hinweis/");
    expect(html).toContain("<h1>Mail-Abo</h1>");
    expect(html).toContain("Bestätigungslink");
    expect(html).toContain('class="page-shell page-shell--diagnose"');
    expect(html).toContain('class="abo-page__actions"');
    expect(html).not.toContain('class="abo-form"');
    expect(html).not.toContain("client:");
    assertNoClientJs(html);
  });

  it("tokenless bestaetigen GET shows invalid interstitial without POST form", async () => {
    const html = await fetchHtml(origin, "/de/abo/bestaetigen/");
    expect(html).toContain("<h1>Bestätigung nicht möglich</h1");
    expect(html).toContain("ungültig oder abgelaufen");
    expect(html).not.toMatch(
      /<form[^>]*class="abo-form"[^>]*method="post"[^>]*>[\s\S]*Mail-Abo bestätigen/,
    );
    assertNoClientJs(html);
  });

  it("valid bestaetigen GET renders confirm POST interstitial via SSR", async () => {
    const html = await fetchHtml(
      origin,
      `/de/abo/bestaetigen/?token=${encodeURIComponent(confirmToken)}`,
    );
    expectAboConfirmForm(html, confirmToken);
    expect(html).toContain("Scope:");
    expect(html).toContain("Intervall:");
  });

  it("tokenless verwalten GET shows invalid interstitial without management controls", async () => {
    const html = await fetchHtml(origin, "/de/abo/verwalten/");
    expect(html).toContain("<h1>Verwaltung nicht möglich</h1>");
    expect(html).not.toContain('name="frequenz"');
    expect(html).not.toContain('name="email"');
    expect(html).not.toMatch(/<select[^>]*name="frequenz"/);
    assertNoClientJs(html);
  });

  it("valid verwalten GET renders management POST forms via SSR", async () => {
    const html = await fetchHtml(
      origin,
      `/de/abo/verwalten/?token=${encodeURIComponent(manageToken)}`,
    );
    expectAboManageForms(html, manageToken);
    expect(html).toContain("person@example.org");
    expect(html).toContain("/de/abo/beenden/?token=");
  });

  it("tokenless beenden GET shows invalid interstitial without delete POST form", async () => {
    const html = await fetchHtml(origin, "/de/abo/beenden/");
    expect(html).toContain("<h1>Beendigung nicht möglich</h1>");
    expect(html).not.toMatch(
      /<form[^>]*class="abo-form"[^>]*method="post"[^>]*>[\s\S]*Mail-Abo endgültig beenden/,
    );
    assertNoClientJs(html);
  });

  it("valid beenden GET renders delete POST interstitial via SSR", async () => {
    const html = await fetchHtml(
      origin,
      `/de/abo/beenden/?token=${encodeURIComponent(unsubscribeToken)}`,
    );
    expectAboDeleteForm(html, unsubscribeToken);
    expect(html).toContain("Scope:");
    expect(html).toContain("Intervall:");
  });

  it("spaces adjacent Mail-Abo page action links", () => {
    const css = readFileSync(
      join(webRoot, "src", "styles", "abo.css"),
      "utf8",
    );
    expect(css).toMatch(
      /\.abo-page__actions\s*\{[^}]*display:\s*flex[^}]*gap:/,
    );
  });

  it("management pages ship abo.css primitives in rendered markup", async () => {
    const html = await fetchHtml(origin, "/de/abo/hinweis/");
    expect(html).toContain('class="abo-page__actions"');
    expect(html).toContain('class="site-fuss"');
    if (!html.includes(".abo-page__actions")) {
      const stylesheets = [
        ...html.matchAll(
          /<link[^>]+rel=["']stylesheet["'][^>]*href=["']([^"']+)["']/g,
        ),
      ].map((match) => match[1]);
      expect(stylesheets.length).toBeGreaterThan(0);
      const css = await Promise.all(
        stylesheets.map((href) =>
          fetch(`${origin}${href}`).then((response) => {
            expect(response.status).toBe(200);
            return response.text();
          }),
        ),
      );
      expect(css.some((sheet) => sheet.includes(".abo-page__actions"))).toBe(
        true,
      );
    }
  });
});

describe("a11y inventory", () => {
  it("lists representative tokenless Abo state routes for Task 11 axe", async () => {
    const { a11yPaths } = await import("./a11y/inventory");
    const paths = a11yPaths("/");
    expect(paths).toContain("/de/abo/hinweis/");
    expect(paths).toContain("/de/abo/bestaetigen/");
    expect(paths).toContain("/de/abo/verwalten/");
    expect(paths).toContain("/de/abo/beenden/");
    expect(paths).toContain("/de/liste/aktivitaet/kategorie/food/");
  });
});

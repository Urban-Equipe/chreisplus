import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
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

async function fetchHtml(origin: string, pathname: string): Promise<string> {
  const response = await fetch(`${origin}${pathname}`);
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
  const savedEnv = { ...process.env };

  beforeAll(async () => {
    buildWithGermanSeriesFixture();
    Object.assign(process.env, ABO_TEST_ENV);
    process.env.CHREISPLUS_INSTANCE = mini;
    process.env.CHREISPLUS_BUILD_TIME = "2026-09-01T10:30:00+02:00";
    process.env.ASTRO_NODE_AUTOSTART = "disabled";
    const { handler } = (await import(pathToFileURL(serverEntry).href)) as {
      handler: Handler;
    };
    const server = await startHandlerServer(handler);
    origin = server.origin;
    closeServer = server.close;
  }, 120_000);

  afterAll(async () => {
    await closeServer?.();
    process.env = savedEnv;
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

  it("tokenless verwalten GET shows invalid interstitial without management controls", async () => {
    const html = await fetchHtml(origin, "/de/abo/verwalten/");
    expect(html).toContain("<h1>Verwaltung nicht möglich</h1>");
    expect(html).not.toContain('name="frequenz"');
    expect(html).not.toContain('name="email"');
    expect(html).not.toMatch(/<select[^>]*name="frequenz"/);
    assertNoClientJs(html);
  });

  it("tokenless beenden GET shows invalid interstitial without delete POST form", async () => {
    const html = await fetchHtml(origin, "/de/abo/beenden/");
    expect(html).toContain("<h1>Beendigung nicht möglich</h1>");
    expect(html).not.toMatch(
      /<form[^>]*class="abo-form"[^>]*method="post"[^>]*>[\s\S]*Mail-Abo endgültig beenden/,
    );
    assertNoClientJs(html);
  });

  it("management pages ship abo.css primitives in rendered markup", async () => {
    const html = await fetchHtml(origin, "/de/abo/hinweis/");
    expect(html).toContain(".abo-page__actions");
    expect(html).toContain('class="site-fuss"');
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

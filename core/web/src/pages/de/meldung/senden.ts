import type { APIRoute } from "astro";

import { parseSiteOrigin } from "../../../lib/detail/site";
import { handleMeldungSubmit } from "../../../lib/meldung/handle-submit";
import { createSmtpMailSender } from "../../../lib/meldung/mail";
import { createMeldungClient } from "../../../lib/meldung/pocketbase";
import { createMemoryRateLimit } from "../../../lib/meldung/rate-limit";

export const prerender = false;

const rateLimit = createMemoryRateLimit({
  limit: 5,
  windowMs: 600_000,
});

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value === "") {
    throw new Error(`${name} is required`);
  }
  return value;
}

function rateLimitSalt(): string {
  const salt = process.env.MELDUNG_RATE_LIMIT_SALT;
  if (salt !== undefined && salt !== "") {
    return salt;
  }
  if (import.meta.env.PROD) {
    throw new Error("MELDUNG_RATE_LIMIT_SALT is required in production");
  }
  return "chreisplus-development-only";
}

function redirect(location: string, origin: string): Response {
  const baseUrl = new URL(import.meta.env.BASE_URL, `${origin}/`);
  const target = new URL(location.replace(/^\//, ""), baseUrl);
  return Response.redirect(target, 303);
}

export const POST: APIRoute = async ({ request, url }) => {
  try {
    const formData = await request.formData();
    const fields = Object.fromEntries(
      [...formData.entries()].filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      "0.0.0.0";
    const publicOrigin =
      parseSiteOrigin(process.env.CHREISPLUS_SITE) ?? url.origin;

    const result = await handleMeldungSubmit(
      {
        fields,
        ip,
        base: import.meta.env.BASE_URL,
      },
      {
        rateLimit,
        rateLimitSalt: rateLimitSalt(),
        pb: createMeldungClient({
          baseUrl: process.env.PB_URL || "http://127.0.0.1:8090",
          collection: process.env.PB_COLLECTION || "meldungen",
          createToken: requiredEnv("PB_API_TOKEN"),
        }),
        mail: createSmtpMailSender({
          host: requiredEnv("SMTP_HOST"),
          port: Number(requiredEnv("SMTP_PORT")),
          user: requiredEnv("SMTP_USER"),
          pass: requiredEnv("SMTP_PASS"),
          from: requiredEnv("SMTP_FROM"),
          moderationEmail: requiredEnv("MODERATION_EMAIL"),
        }),
        adminPublicUrl: `${publicOrigin.replace(/\/+$/, "")}/pb/_/`,
      },
    );

    return redirect(result.location, url.origin);
  } catch (error) {
    console.error("Failed to submit Meldung", error);
    return redirect("/de/meldung/fehler/", url.origin);
  }
};

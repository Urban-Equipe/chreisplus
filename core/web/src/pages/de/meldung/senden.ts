import type { APIRoute } from "astro";

import { parseSiteOrigin } from "../../../lib/detail/site";
import { clientIpFromForwardedFor } from "../../../lib/meldung/client-ip";
import { readMeldungEnv } from "../../../lib/meldung/env";
import {
  handleMeldungSubmit,
  type SubmitDeps,
} from "../../../lib/meldung/handle-submit";
import { createSmtpMailSender } from "../../../lib/meldung/mail";
import { createMeldungClient } from "../../../lib/meldung/pocketbase";
import { createMemoryRateLimit } from "../../../lib/meldung/rate-limit";

export const prerender = false;

const rateLimit = createMemoryRateLimit({
  limit: 5,
  windowMs: 600_000,
});

// The PocketBase client and the SMTP transport are reused across requests;
// nodemailer pools its connection and rebuilding them per submission would
// throw away that state. Lazy so that importing the route needs no env.
let cachedDeps: Omit<SubmitDeps, "adminPublicUrl"> | null = null;

function meldungDeps(): Omit<SubmitDeps, "adminPublicUrl"> {
  if (cachedDeps === null) {
    const env = readMeldungEnv(process.env, { isProd: import.meta.env.PROD });
    cachedDeps = {
      rateLimit,
      rateLimitSalt: env.rateLimitSalt,
      pb: createMeldungClient(env.pb),
      mail: createSmtpMailSender(env.smtp),
    };
  }
  return cachedDeps;
}

function redirect(location: string, origin: string): Response {
  const baseUrl = new URL(import.meta.env.BASE_URL, `${origin}/`);
  const target = new URL(location.replace(/^\//, ""), baseUrl);
  return Response.redirect(target, 303);
}

export const POST: APIRoute = async ({ request, url }) => {
  try {
    // Configuration errors must surface before anything is stored or sent.
    const deps = meldungDeps();

    const formData = await request.formData();
    const fields = Object.fromEntries(
      [...formData.entries()].filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
    const ip = clientIpFromForwardedFor(request.headers.get("x-forwarded-for"));
    const publicOrigin =
      parseSiteOrigin(process.env.CHREISPLUS_SITE) ?? url.origin;

    const result = await handleMeldungSubmit(
      {
        fields,
        ip,
        base: import.meta.env.BASE_URL,
      },
      {
        ...deps,
        adminPublicUrl: `${publicOrigin.replace(/\/+$/, "")}/pb/_/`,
      },
    );

    return redirect(result.location, url.origin);
  } catch (error) {
    console.error("Failed to submit Meldung", error);
    return redirect("/de/meldung/fehler/", url.origin);
  }
};

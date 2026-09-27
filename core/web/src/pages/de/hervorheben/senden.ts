import type { APIRoute } from "astro";
import {
  TIPP_RATE_LIMIT,
  TIPP_RATE_WINDOW_MS,
} from "../../../lib/hervorhebung/copy";
import { readHervorhebungEnv } from "../../../lib/hervorhebung/env";
import {
  handleTippSubmit,
  type TippDeps,
} from "../../../lib/hervorhebung/handle-submit";
import { createHervorhebungClient } from "../../../lib/hervorhebung/pocketbase";
import { tippResponse, wantsJson } from "../../../lib/hervorhebung/respond";
import { clientIpFromForwardedFor } from "../../../lib/meldung/client-ip";
import { createMemoryRateLimit } from "../../../lib/meldung/rate-limit";

export const prerender = false;

const rateLimit = createMemoryRateLimit({
  limit: TIPP_RATE_LIMIT,
  windowMs: TIPP_RATE_WINDOW_MS,
});

let cachedDeps: Omit<TippDeps, "nowMs"> | null = null;

function tippDeps(): Omit<TippDeps, "nowMs"> {
  if (cachedDeps === null) {
    const env = readHervorhebungEnv(process.env, {
      isProd: import.meta.env.PROD,
    });
    cachedDeps = {
      rateLimit,
      rateLimitSalt: env.rateLimitSalt,
      instance: env.instance,
      pb: createHervorhebungClient(env.pb),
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
  const json = wantsJson(request.headers.get("accept"));
  try {
    const deps = tippDeps();
    const formData = await request.formData();
    const fields = Object.fromEntries(
      [...formData.entries()].filter(
        (entry): entry is [string, string] => typeof entry[1] === "string",
      ),
    );
    const result = await handleTippSubmit(
      {
        fields,
        ip: clientIpFromForwardedFor(request.headers.get("x-forwarded-for")),
      },
      deps,
    );
    return tippResponse(result, { json }, (location) =>
      redirect(location, url.origin),
    );
  } catch (error) {
    console.error("Failed to submit highlight tip", error);
    return tippResponse({ kind: "error" }, { json }, (location) =>
      redirect(location, url.origin),
    );
  }
};

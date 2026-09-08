import type { APIRoute } from "astro";

import { parseSiteOrigin } from "../../../lib/detail/site";
import { subscribeDeps as buildSubscribeDeps } from "../../../lib/abo/deps";
import {
  handleSubscribe,
  type SubscribeDeps,
} from "../../../lib/abo/subscribe";
import { clientIpFromForwardedFor } from "../../../lib/meldung/client-ip";

export const prerender = false;

export type AnmeldenRouteDeps = {
  handleSubscribe: typeof handleSubscribe;
  subscribeDeps: SubscribeDeps;
  publicOrigin: string;
};

function redirect(location: string, origin: string): Response {
  const baseUrl = new URL(import.meta.env.BASE_URL, `${origin}/`);
  const target = new URL(location.replace(/^\//, ""), baseUrl);
  return Response.redirect(target, 303);
}

export async function handleAnmeldenRequest(
  request: Request,
  url: URL,
  deps: AnmeldenRouteDeps,
): Promise<Response> {
  const formData = await request.formData();
  const fields = Object.fromEntries(
    [...formData.entries()].filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
  const ip = clientIpFromForwardedFor(request.headers.get("x-forwarded-for"));
  const publicOrigin =
    parseSiteOrigin(process.env.CHREISPLUS_SITE) ?? deps.publicOrigin;

  await deps.handleSubscribe({ fields, ip }, deps.subscribeDeps);

  return redirect("/de/abo/hinweis/", url.origin);
}

export const POST: APIRoute = async ({ request, url }) => {
  try {
    const deps = buildSubscribeDeps();
    return await handleAnmeldenRequest(request, url, {
      handleSubscribe,
      subscribeDeps: deps,
      publicOrigin: deps.publicOrigin,
    });
  } catch (error) {
    console.error("Failed to submit Abo subscription");
    if (error instanceof Error) {
      console.error(error.message);
    }
    return redirect("/de/abo/hinweis/", url.origin);
  }
};

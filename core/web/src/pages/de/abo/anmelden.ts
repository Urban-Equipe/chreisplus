import type { APIRoute } from "astro";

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

export function logAnmeldenFailure(_error: unknown): void {
  console.error("abo_anmelden_failed");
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
    logAnmeldenFailure(error);
    return redirect("/de/abo/hinweis/", url.origin);
  }
};

import type { APIRoute } from "astro";

import { subscribeDeps as buildSubscribeDeps } from "../../../lib/abo/deps";
import {
  aboAbsoluteUrl,
  readAnmeldenRedirectBase,
} from "../../../lib/abo/paths";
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

function redirect(location: string, origin: string, base: string): Response {
  return Response.redirect(aboAbsoluteUrl(origin, base, location), 303);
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

  return redirect("/de/abo/hinweis/", url.origin, deps.subscribeDeps.base);
}

export async function handleAnmeldenPost(
  request: Request,
  url: URL,
  buildDeps: typeof buildSubscribeDeps = buildSubscribeDeps,
): Promise<Response> {
  const redirectBase = readAnmeldenRedirectBase();
  try {
    const deps = buildDeps();
    return await handleAnmeldenRequest(request, url, {
      handleSubscribe,
      subscribeDeps: deps,
      publicOrigin: deps.publicOrigin,
    });
  } catch (error) {
    logAnmeldenFailure(error);
    return redirect("/de/abo/hinweis/", url.origin, redirectBase);
  }
}

export const POST: APIRoute = async ({ request, url }) =>
  handleAnmeldenPost(request, url);

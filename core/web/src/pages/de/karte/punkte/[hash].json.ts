import type { APIRoute } from "astro";

import { readKarteDaten } from "../../../../lib/karte/daten";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
  const json = readKarteDaten(params.hash ?? "");
  if (json === null) {
    return new Response('{"type":"FeatureCollection","features":[]}', {
      status: 404,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
  return new Response(json, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      // Content-addressed: a new point set gets a new URL.
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
};

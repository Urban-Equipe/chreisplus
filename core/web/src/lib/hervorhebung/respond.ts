import type { TippResult } from "./handle-submit";

export function wantsJson(accept: string | null): boolean {
  return (accept ?? "").includes("application/json");
}

export function tippResponse(
  result: TippResult,
  options: { json: boolean },
  redirectTo: (location: string) => Response,
): Response {
  if (options.json) {
    if (result.kind === "ok") {
      return Response.json({ ok: true });
    }
    return Response.json({ ok: false }, { status: 400 });
  }
  return redirectTo(
    result.kind === "ok" ? "/de/hervorheben/danke/" : "/de/hervorheben/fehler/",
  );
}

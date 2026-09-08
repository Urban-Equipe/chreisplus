import { confirmDeps as buildConfirmDeps } from "../../../lib/abo/deps";
import {
  type ConfirmDeps,
  confirmAbo,
  inspectConfirmation,
} from "../../../lib/abo/subscribe";

export type BestaetigenView =
  | { state: "invalid" }
  | { state: "confirm"; scope: string; cadence: string; token: string }
  | { state: "confirmed"; scope: string; cadence: string };

export type BestaetigenRouteDeps = {
  inspectConfirmation: typeof inspectConfirmation;
  confirmAbo: typeof confirmAbo;
  confirmDeps: ConfirmDeps;
};

export async function resolveBestaetigenView(
  request: Request,
  url: URL,
  deps: BestaetigenRouteDeps,
): Promise<BestaetigenView> {
  if (request.method === "POST") {
    const formData = await request.formData();
    const tokenEntry = formData.get("token");
    const token = typeof tokenEntry === "string" ? tokenEntry : "";
    const result = await deps.confirmAbo(token, deps.confirmDeps);
    if (result.kind === "invalid") {
      return { state: "invalid" };
    }
    return {
      state: "confirmed",
      scope: result.scope,
      cadence: result.cadence,
    };
  }

  const token = url.searchParams.get("token") ?? "";
  const result = await deps.inspectConfirmation(token, deps.confirmDeps);
  if (result.kind === "invalid") {
    return { state: "invalid" };
  }

  return {
    state: "confirm",
    scope: result.scope,
    cadence: result.cadence,
    token: result.token,
  };
}

export type { ConfirmDeps };

export function defaultBestaetigenRouteDeps(): BestaetigenRouteDeps {
  return {
    inspectConfirmation,
    confirmAbo,
    confirmDeps: buildConfirmDeps(),
  };
}

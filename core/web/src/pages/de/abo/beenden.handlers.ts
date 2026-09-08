import { manageDeps as buildManageDeps } from "../../../lib/abo/deps";
import {
  deleteAbo,
  inspectUnsubscribe,
  type ManageDeps,
} from "../../../lib/abo/manage";

export type BeendenView =
  | { state: "invalid" }
  | { state: "confirm"; scope: string; cadence: string; token: string }
  | { state: "deleted"; scope: string; cadence: string };

export type BeendenRouteDeps = {
  inspectUnsubscribe: typeof inspectUnsubscribe;
  deleteAbo: typeof deleteAbo;
  manageDeps: ManageDeps;
};

type BeendenRouteDepsSource = BeendenRouteDeps | (() => BeendenRouteDeps);

function resolveRouteDeps(
  source: BeendenRouteDepsSource = defaultBeendenRouteDeps,
): BeendenRouteDeps {
  return typeof source === "function" ? source() : source;
}

export async function resolveBeendenGetView(
  url: URL,
  depsSource: BeendenRouteDepsSource = defaultBeendenRouteDeps,
): Promise<BeendenView> {
  const token = url.searchParams.get("token") ?? "";
  if (!token.trim()) {
    return { state: "invalid" };
  }
  const deps = resolveRouteDeps(depsSource);
  const result = await deps.inspectUnsubscribe(token, deps.manageDeps);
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

export async function resolveBeendenPostView(
  request: Request,
  depsSource: BeendenRouteDepsSource = defaultBeendenRouteDeps,
): Promise<BeendenView> {
  const deps = resolveRouteDeps(depsSource);
  const formData = await request.formData();
  const tokenEntry = formData.get("token");
  const token = typeof tokenEntry === "string" ? tokenEntry : "";
  const inspection = await deps.inspectUnsubscribe(token, deps.manageDeps);
  if (inspection.kind === "invalid") {
    return { state: "invalid" };
  }

  const result = await deps.deleteAbo(token, deps.manageDeps);
  if (result.kind === "invalid") {
    return { state: "invalid" };
  }

  return {
    state: "deleted",
    scope: inspection.scope,
    cadence: inspection.cadence,
  };
}

export function defaultBeendenRouteDeps(): BeendenRouteDeps {
  return {
    inspectUnsubscribe,
    deleteAbo,
    manageDeps: buildManageDeps(),
  };
}

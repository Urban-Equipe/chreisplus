import { manageDeps as buildManageDeps } from "../../../lib/abo/deps";
import {
  changeFrequency,
  inspectManagedAbo,
  type ManageDeps,
  startEmailReplacement,
} from "../../../lib/abo/manage";
import { aboAbsoluteUrl } from "../../../lib/abo/paths";

export const REPLACEMENT_NEUTRAL_MESSAGE =
  "Der Vorgang wurde entgegengenommen. Prüfen Sie den Posteingang der neuen Adresse; falls keine Nachricht ankommt, können Sie ihn erneut starten.";

export type VerwaltenView =
  | { state: "invalid" }
  | {
      state: "manage";
      scope: string;
      cadence: string;
      email: string;
      token: string;
      unsubscribeUrl: string;
    }
  | {
      state: "updated";
      scope: string;
      cadence: string;
      email: string;
      token: string;
      unsubscribeUrl: string;
    }
  | {
      state: "replacement-notified";
      scope: string;
      cadence: string;
      email: string;
      token: string;
      unsubscribeUrl: string;
    }
  | {
      state: "collision";
      scope: string;
      cadence: string;
      email: string;
      token: string;
      unsubscribeUrl: string;
    };

export type VerwaltenRouteDeps = {
  inspectManagedAbo: typeof inspectManagedAbo;
  changeFrequency: typeof changeFrequency;
  startEmailReplacement: typeof startEmailReplacement;
  manageDeps: ManageDeps;
  publicOrigin: string;
};

type VerwaltenRouteDepsSource = VerwaltenRouteDeps | (() => VerwaltenRouteDeps);

function resolveRouteDeps(
  source: VerwaltenRouteDepsSource = defaultVerwaltenRouteDeps,
): VerwaltenRouteDeps {
  return typeof source === "function" ? source() : source;
}

function unsubscribeUrl(deps: ManageDeps, token: string): string {
  return aboAbsoluteUrl(
    deps.publicOrigin,
    deps.base,
    `/de/abo/beenden/?token=${encodeURIComponent(token)}`,
  );
}

function manageContext(
  inspection: Extract<
    Awaited<ReturnType<typeof inspectManagedAbo>>,
    { kind: "valid" }
  >,
  deps: ManageDeps,
) {
  return {
    scope: inspection.scope,
    cadence: inspection.cadence,
    email: inspection.email,
    token: inspection.token,
    unsubscribeUrl: unsubscribeUrl(deps, inspection.unsubscribeToken),
  };
}

export async function resolveVerwaltenGetView(
  url: URL,
  depsSource: VerwaltenRouteDepsSource = defaultVerwaltenRouteDeps,
): Promise<VerwaltenView> {
  const token = url.searchParams.get("token") ?? "";
  if (!token.trim()) {
    return { state: "invalid" };
  }
  const deps = resolveRouteDeps(depsSource);
  const result = await deps.inspectManagedAbo(token, deps.manageDeps);
  if (result.kind === "invalid") {
    return { state: "invalid" };
  }

  return {
    state: "manage",
    ...manageContext(result, deps.manageDeps),
  };
}

export async function resolveVerwaltenPostView(
  request: Request,
  depsSource: VerwaltenRouteDepsSource = defaultVerwaltenRouteDeps,
): Promise<VerwaltenView> {
  const deps = resolveRouteDeps(depsSource);
  const formData = await request.formData();
  const tokenEntry = formData.get("token");
  const token = typeof tokenEntry === "string" ? tokenEntry : "";
  const actionEntry = formData.get("action");
  const action = typeof actionEntry === "string" ? actionEntry : "";

  if (action === "frequency") {
    const frequenzEntry = formData.get("frequenz");
    const frequenz = typeof frequenzEntry === "string" ? frequenzEntry : "";
    const result = await deps.changeFrequency(token, frequenz, deps.manageDeps);
    if (result.kind === "invalid") {
      return { state: "invalid" };
    }
    if (result.kind === "collision") {
      const inspection = await deps.inspectManagedAbo(token, deps.manageDeps);
      if (inspection.kind === "invalid") {
        return { state: "invalid" };
      }
      return {
        state: "collision",
        ...manageContext(inspection, deps.manageDeps),
      };
    }
    const inspection = await deps.inspectManagedAbo(token, deps.manageDeps);
    if (inspection.kind === "invalid") {
      return { state: "invalid" };
    }
    return {
      state: "updated",
      scope: result.scope,
      cadence: result.cadence,
      email: result.email,
      token: inspection.token,
      unsubscribeUrl: unsubscribeUrl(
        deps.manageDeps,
        inspection.unsubscribeToken,
      ),
    };
  }

  if (action === "email") {
    const emailEntry = formData.get("email");
    const email = typeof emailEntry === "string" ? emailEntry : "";
    const result = await deps.startEmailReplacement(
      token,
      email,
      deps.manageDeps,
    );
    if (result.kind === "invalid") {
      return { state: "invalid" };
    }
    const inspection = await deps.inspectManagedAbo(token, deps.manageDeps);
    if (inspection.kind === "invalid") {
      return { state: "invalid" };
    }
    return {
      state: "replacement-notified",
      scope: inspection.scope,
      cadence: inspection.cadence,
      email: inspection.email,
      token: inspection.token,
      unsubscribeUrl: unsubscribeUrl(
        deps.manageDeps,
        inspection.unsubscribeToken,
      ),
    };
  }

  return { state: "invalid" };
}

export function defaultVerwaltenRouteDeps(): VerwaltenRouteDeps {
  const deps = buildManageDeps();
  return {
    inspectManagedAbo,
    changeFrequency,
    startEmailReplacement,
    manageDeps: deps,
    publicOrigin: deps.publicOrigin,
  };
}

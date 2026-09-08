import { manageDeps as buildManageDeps } from "../../../lib/abo/deps";
import {
  changeFrequency,
  inspectManagedAbo,
  type ManageDeps,
  startEmailReplacement,
} from "../../../lib/abo/manage";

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

function unsubscribeUrl(publicOrigin: string, token: string): string {
  const base = publicOrigin.replace(/\/+$/, "");
  return `${base}/de/abo/beenden/?token=${encodeURIComponent(token)}`;
}

function manageContext(
  inspection: Extract<
    Awaited<ReturnType<typeof inspectManagedAbo>>,
    { kind: "valid" }
  >,
  publicOrigin: string,
) {
  return {
    scope: inspection.scope,
    cadence: inspection.cadence,
    email: inspection.email,
    token: inspection.token,
    unsubscribeUrl: unsubscribeUrl(publicOrigin, inspection.unsubscribeToken),
  };
}

export async function resolveVerwaltenGetView(
  url: URL,
  deps: VerwaltenRouteDeps,
): Promise<VerwaltenView> {
  const token = url.searchParams.get("token") ?? "";
  const result = await deps.inspectManagedAbo(token, deps.manageDeps);
  if (result.kind === "invalid") {
    return { state: "invalid" };
  }

  return {
    state: "manage",
    ...manageContext(result, deps.publicOrigin),
  };
}

export async function resolveVerwaltenPostView(
  request: Request,
  deps: VerwaltenRouteDeps,
): Promise<VerwaltenView> {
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
        ...manageContext(inspection, deps.publicOrigin),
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
        deps.publicOrigin,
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
        deps.publicOrigin,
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

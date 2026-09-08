import { confirmDeps as buildConfirmDeps } from "../../../lib/abo/deps";
import {
  confirmAbo,
  inspectConfirmation,
  type ConfirmDeps,
} from "../../../lib/abo/subscribe";

export type BestaetigenRouteDeps = {
  inspectConfirmation: typeof inspectConfirmation;
  confirmAbo: typeof confirmAbo;
  confirmDeps: ConfirmDeps;
};

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function pageShell(title: string, body: string): string {
  return `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
}

export async function handleBestaetigenGet(
  url: URL,
  deps: BestaetigenRouteDeps,
): Promise<string> {
  const token = url.searchParams.get("token") ?? "";
  const result = await deps.inspectConfirmation(token, deps.confirmDeps);

  if (result.kind === "invalid") {
    return pageShell(
      "Bestätigung nicht möglich",
      "<h1>Bestätigung nicht möglich</h1><p>Der Link ist ungültig oder abgelaufen.</p>",
    );
  }

  return pageShell(
    "Mail-Abo bestätigen",
    `<h1>Mail-Abo bestätigen</h1>
<p>Scope: ${escapeHtml(result.scope)}</p>
<p>Intervall: ${escapeHtml(result.cadence)}</p>
<form method="post">
<input type="hidden" name="token" value="${escapeHtml(result.token)}">
<button type="submit">Mail-Abo bestätigen</button>
</form>`,
  );
}

export async function handleBestaetigenPost(
  request: Request,
  deps: BestaetigenRouteDeps,
): Promise<string> {
  const formData = await request.formData();
  const tokenEntry = formData.get("token");
  const token = typeof tokenEntry === "string" ? tokenEntry : "";

  const result = await deps.confirmAbo(token, deps.confirmDeps);

  if (result.kind === "invalid") {
    return pageShell(
      "Bestätigung nicht möglich",
      "<h1>Bestätigung nicht möglich</h1><p>Der Link ist ungültig oder abgelaufen.</p>",
    );
  }

  return pageShell(
    "Mail-Abo bestätigt",
    `<h1>Mail-Abo bestätigt</h1>
<p>Scope: ${escapeHtml(result.scope)}</p>
<p>Intervall: ${escapeHtml(result.cadence)}</p>
<p>Ihr Mail-Abo ist aktiv.</p>`,
  );
}

export type { ConfirmDeps };

export function defaultBestaetigenRouteDeps(): BestaetigenRouteDeps {
  return {
    inspectConfirmation,
    confirmAbo,
    confirmDeps: buildConfirmDeps(),
  };
}

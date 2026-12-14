import { assertMailUrl } from "./mail";

export function readBasePath(raw: string | undefined): string {
  if (raw === undefined || raw.trim() === "") {
    return "/";
  }
  let base = raw.trim();
  if (!base.startsWith("/")) {
    base = `/${base}`;
  }
  if (!base.endsWith("/")) {
    base = `${base}/`;
  }
  return base;
}

export function originBase(publicOrigin: string): string {
  return publicOrigin.replace(/\/+$/, "");
}

export function aboAbsoluteUrl(
  publicOrigin: string,
  base: string,
  path: string,
): string {
  const origin = originBase(publicOrigin);
  const normalizedBase =
    base === "/" ? "" : base.replace(/\/+$/, "").replace(/^\//, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  if (normalizedBase === "") {
    return `${origin}${normalizedPath}`;
  }
  return `${origin}/${normalizedBase}${normalizedPath}`;
}

export function aboListViewUrl(
  publicOrigin: string,
  base: string,
  filterPath: string,
): string {
  if (filterPath === "/") {
    return aboAbsoluteUrl(publicOrigin, base, "/de/liste/");
  }
  // Aktivitäten have no list view: their digest links open the Agenda.
  if (filterPath.startsWith("/aktivitaet/")) {
    return aboAbsoluteUrl(publicOrigin, base, `/de/agenda${filterPath}`);
  }
  return aboAbsoluteUrl(publicOrigin, base, `/de/liste${filterPath}`);
}

export function validateDeploymentPaths(
  publicOrigin: string,
  base: string,
  options: { isProd: boolean },
): void {
  let parsed: URL;
  try {
    parsed = new URL(publicOrigin);
  } catch {
    throw new Error("deployment_paths_invalid");
  }
  if (options.isProd && parsed.protocol !== "https:") {
    throw new Error("deployment_paths_invalid");
  }
  if (parsed.username || parsed.password) {
    throw new Error("deployment_paths_invalid");
  }
  if (base !== "/" && !base.startsWith("/")) {
    throw new Error("deployment_paths_invalid");
  }
  if (base.includes("..")) {
    throw new Error("deployment_paths_invalid");
  }
  for (const char of base) {
    const code = char.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f) {
      throw new Error("deployment_paths_invalid");
    }
  }
  if (base !== "/" && !/^\/[a-zA-Z0-9._/-]+\/$/.test(base)) {
    throw new Error("deployment_paths_invalid");
  }

  for (const url of [
    aboAbsoluteUrl(publicOrigin, base, "/de/abo/verwalten/?token=sample"),
    aboAbsoluteUrl(publicOrigin, base, "/de/abo/beenden/?token=sample"),
    aboListViewUrl(publicOrigin, base, "/aktivitaet/kategorie/food/"),
  ]) {
    assertMailUrl(url);
  }
}

export function readAnmeldenRedirectBase(
  raw: string | undefined = import.meta.env.BASE_URL,
): string {
  if (raw === undefined || raw.trim() === "") {
    return "/";
  }
  const base = readBasePath(raw);
  for (const char of base) {
    const code = char.charCodeAt(0);
    if (code <= 0x1f || code === 0x7f) {
      return "/";
    }
  }
  if (base !== "/" && !/^\/[a-zA-Z0-9._/-]+\/$/.test(base)) {
    return "/";
  }
  if (base.includes("..")) {
    return "/";
  }
  return base;
}

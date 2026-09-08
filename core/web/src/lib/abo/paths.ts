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
  if (base !== "/" && !base.startsWith("/")) {
    throw new Error("deployment_paths_invalid");
  }
}

export function parseSiteOrigin(raw: string | undefined): string | null {
  if (raw === undefined || raw === "") {
    return null;
  }

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("CHREISPLUS_SITE must be a valid origin URL");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("CHREISPLUS_SITE must use http or https");
  }

  if (url.pathname !== "" && url.pathname !== "/") {
    throw new Error("CHREISPLUS_SITE must not include a path");
  }

  if (url.search !== "" || url.hash !== "") {
    throw new Error("CHREISPLUS_SITE must not include search or hash");
  }

  return `${url.protocol}//${url.host}`;
}

export type AllowedDomainPattern = {
  hostname?: string;
  protocol?: string;
  port?: string;
};

export function allowedDomainsFromSite(
  site: string | null,
): AllowedDomainPattern[] {
  if (site === null) {
    return [];
  }

  const url = new URL(site);
  const domain: AllowedDomainPattern = {
    hostname: url.hostname,
    protocol: url.protocol.replace(/:$/, ""),
  };
  if (url.port !== "") {
    domain.port = url.port;
  }
  return [domain];
}

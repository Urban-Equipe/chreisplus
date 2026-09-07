export const UNKNOWN_CLIENT_IP = "0.0.0.0";

/**
 * Caddy is configured to overwrite X-Forwarded-For with {remote_host} for the
 * Meldung relay, so the header carries exactly one hop. Reading the last hop
 * keeps the value trustworthy even if another proxy appends to a client
 * supplied header: only the entry added by the closest trusted proxy counts.
 */
export function clientIpFromForwardedFor(
  headerValue: string | null | undefined,
): string {
  if (!headerValue) return UNKNOWN_CLIENT_IP;
  const hops = headerValue
    .split(",")
    .map((hop) => hop.trim())
    .filter((hop) => hop !== "");
  return hops.at(-1) ?? UNKNOWN_CLIENT_IP;
}

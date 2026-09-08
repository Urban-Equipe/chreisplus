import { parseSiteOrigin } from "../detail/site";

import { readBasePath } from "./paths";
import { assertBounceEnvelopeCapacity, maxBounceLocalOctets } from "./bounce-tag";
import type { AboKeyRing } from "./token";

export type AboPbConfig = {
  baseUrl: string;
  createToken: string;
};

export type AboSmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
};

export type AboBounceConfig = {
  local: string;
  domain: string;
  address: string;
};

export type AboImapConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  tls: boolean;
};

export type AboEnv = {
  pb: AboPbConfig;
  smtp: AboSmtpConfig;
  publicOrigin: string;
  base: string;
  rateLimitSalt: string;
  keys: AboKeyRing;
  bounce: AboBounceConfig;
  imap: AboImapConfig;
};

const DEVELOPMENT_RATE_LIMIT_SALT = "chreisplus-development-only";
const MIN_HMAC_SECRET_BYTES = 32;
const BOUNCE_LOCAL_PART = /^[a-zA-Z0-9!#$%&'*+/=?^_`{|}~.-]+$/;
const BOUNCE_HOSTNAME =
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

const REQUIRED = [
  "PB_API_TOKEN",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "ABO_HMAC_CURRENT_KID",
  "ABO_HMAC_CURRENT_SECRET",
  "ABO_BOUNCE_LOCAL",
  "ABO_BOUNCE_DOMAIN",
  "IMAP_HOST",
  "IMAP_PORT",
  "IMAP_USER",
  "IMAP_PASS",
  "IMAP_TLS",
] as const;

function parsePort(name: string, raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") {
    throw new Error(`Missing required Abo environment variables: ${name}`);
  }

  const trimmed = raw.trim();
  if (raw !== trimmed || !/^\d+$/.test(trimmed)) {
    throw new Error(`${name} must contain decimal digits only, got "${raw}"`);
  }

  const port = Number(trimmed);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(
      `${name} must be an integer between 1 and 65535, got "${raw}"`,
    );
  }
  return port;
}

function parseBoolean(name: string, raw: string | undefined): boolean {
  if (raw === undefined || raw.trim() === "") {
    throw new Error(`Missing required Abo environment variables: ${name}`);
  }

  const normalized = raw.trim().toLowerCase();
  if (normalized === "true") {
    return true;
  }
  if (normalized === "false") {
    return false;
  }

  throw new Error(`${name} must be "true" or "false", got "${raw}"`);
}

function assertHmacSecret(name: string, secret: string): void {
  if (Buffer.byteLength(secret, "utf8") < MIN_HMAC_SECRET_BYTES) {
    throw new Error(
      `${name} must be at least ${MIN_HMAC_SECRET_BYTES} bytes, got ${Buffer.byteLength(secret, "utf8")}`,
    );
  }
}

function readSigningKey(
  idName: string,
  secretName: string,
  env: Record<string, string | undefined>,
): { id: string; secret: string } {
  const id = env[idName]?.trim();
  const secret = env[secretName]?.trim();

  if (id === undefined || id === "" || secret === undefined || secret === "") {
    throw new Error(
      `Missing required Abo environment variables: ${idName}, ${secretName}`,
    );
  }

  assertHmacSecret(secretName, secret);
  return { id, secret };
}

function readPublicOrigin(
  env: Record<string, string | undefined>,
  options: { isProd: boolean },
): string {
  const configured = parseSiteOrigin(env.CHREISPLUS_SITE);
  if (configured !== null) {
    if (options.isProd) {
      const protocol = new URL(configured).protocol;
      if (protocol !== "https:") {
        throw new Error("CHREISPLUS_SITE must use https in production");
      }
    }
    return configured;
  }

  if (options.isProd) {
    throw new Error("CHREISPLUS_SITE is required in production");
  }

  return "http://127.0.0.1:4321";
}

function assertBounceLocalPart(raw: string, keyRing: AboKeyRing): string {
  const local = raw.trim();
  if (local === "") {
    throw new Error("ABO_BOUNCE_LOCAL must not be empty");
  }
  if (/[\r\n,<>@\s]/.test(local)) {
    throw new Error(
      "ABO_BOUNCE_LOCAL must not contain CR, LF, comma, angle brackets, whitespace, or @",
    );
  }
  if (!BOUNCE_LOCAL_PART.test(local)) {
    throw new Error("ABO_BOUNCE_LOCAL contains unsupported characters");
  }
  const localOctets = Buffer.byteLength(local, "utf8");
  if (localOctets !== local.length) {
    throw new Error(
      "ABO_BOUNCE_LOCAL must be ASCII (one octet per character)",
    );
  }
  const maxLocalOctets = maxBounceLocalOctets(keyRing);
  if (localOctets > maxLocalOctets) {
    throw new Error(
      `ABO_BOUNCE_LOCAL must be at most ${maxLocalOctets} ASCII bytes with the current compact bounce tag format`,
    );
  }
  if (local.includes(".") && BOUNCE_HOSTNAME.test(local.toLowerCase())) {
    throw new Error(
      "ABO_BOUNCE_LOCAL must not be a hostname outside the configured bounce domain",
    );
  }
  return local;
}

function assertBounceDomain(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === "") {
    throw new Error("ABO_BOUNCE_DOMAIN must not be empty");
  }
  if (/[:/?#@]/.test(trimmed)) {
    throw new Error(
      "ABO_BOUNCE_DOMAIN must be a plain DNS hostname without scheme, path, or port",
    );
  }
  const domain = trimmed.toLowerCase();
  if (!BOUNCE_HOSTNAME.test(domain)) {
    throw new Error("ABO_BOUNCE_DOMAIN must be a valid DNS hostname");
  }
  return domain;
}

function composeBounceAddress(local: string, domain: string): string {
  const address = `${local}@${domain}`;
  const at = address.lastIndexOf("@");
  if (at <= 0 || at === address.length - 1) {
    throw new Error("ABO_BOUNCE_LOCAL must form a valid bounce address");
  }
  const addressDomain = address.slice(at + 1).toLowerCase();
  if (addressDomain !== domain) {
    throw new Error(
      "ABO_BOUNCE_LOCAL must stay inside the configured bounce domain",
    );
  }
  return address;
}

/**
 * Validated once while Abo dependencies are built so a misconfigured deployment
 * fails loudly at startup instead of silently mixing public and batch behaviour.
 */
export function readAboEnv(
  env: Record<string, string | undefined>,
  options: { isProd: boolean },
): AboEnv {
  const missing = REQUIRED.filter((name) => {
    const value = env[name];
    return value === undefined || value.trim() === "";
  });
  if (missing.length > 0) {
    throw new Error(
      `Missing required Abo environment variables: ${missing.join(", ")}`,
    );
  }

  const previousKid = env.ABO_HMAC_PREVIOUS_KID?.trim();
  const previousSecret = env.ABO_HMAC_PREVIOUS_SECRET?.trim();
  const hasPreviousKid = previousKid !== undefined && previousKid !== "";
  const hasPreviousSecret =
    previousSecret !== undefined && previousSecret !== "";

  if (hasPreviousKid !== hasPreviousSecret) {
    const missingName = hasPreviousKid
      ? "ABO_HMAC_PREVIOUS_SECRET"
      : "ABO_HMAC_PREVIOUS_KID";
    throw new Error(
      `Missing required Abo environment variables: ${missingName}`,
    );
  }

  const current = readSigningKey(
    "ABO_HMAC_CURRENT_KID",
    "ABO_HMAC_CURRENT_SECRET",
    env,
  );

  let previous: AboKeyRing["previous"];
  if (hasPreviousKid && hasPreviousSecret) {
    assertHmacSecret("ABO_HMAC_PREVIOUS_SECRET", previousSecret as string);
    if (previousKid === current.id) {
      throw new Error(
        "ABO_HMAC_PREVIOUS_KID must differ from ABO_HMAC_CURRENT_KID",
      );
    }
    previous = {
      id: previousKid as string,
      secret: previousSecret as string,
    };
  }

  const salt = env.ABO_RATE_LIMIT_SALT?.trim();
  if (!salt && options.isProd) {
    throw new Error("ABO_RATE_LIMIT_SALT is required in production");
  }

  const imapTls = parseBoolean("IMAP_TLS", env.IMAP_TLS);
  if (options.isProd && !imapTls) {
    throw new Error("IMAP_TLS must be true in production");
  }

  const keys: AboKeyRing = {
    current,
    ...(previous ? { previous } : {}),
  };

  const bounceLocal = assertBounceLocalPart(
    env.ABO_BOUNCE_LOCAL as string,
    keys,
  );
  const bounceDomain = assertBounceDomain(env.ABO_BOUNCE_DOMAIN as string);
  const bounceAddress = composeBounceAddress(bounceLocal, bounceDomain);
  assertBounceEnvelopeCapacity(bounceLocal, bounceDomain, keys);

  return {
    pb: {
      baseUrl: env.PB_URL?.trim() || "http://127.0.0.1:8090",
      createToken: env.PB_API_TOKEN as string,
    },
    smtp: {
      host: env.SMTP_HOST as string,
      port: parsePort("SMTP_PORT", env.SMTP_PORT),
      user: env.SMTP_USER as string,
      pass: env.SMTP_PASS as string,
      from: env.SMTP_FROM as string,
    },
    publicOrigin: readPublicOrigin(env, options),
    base: readBasePath(env.CHREISPLUS_BASE),
    rateLimitSalt: salt || DEVELOPMENT_RATE_LIMIT_SALT,
    keys,
    bounce: {
      local: bounceLocal,
      domain: bounceDomain,
      address: bounceAddress,
    },
    imap: {
      host: env.IMAP_HOST as string,
      port: parsePort("IMAP_PORT", env.IMAP_PORT),
      user: env.IMAP_USER as string,
      pass: env.IMAP_PASS as string,
      tls: imapTls,
    },
  };
}

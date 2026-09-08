import type { SmtpConnectionConfig } from "../mail/smtp";
import type { PbConfig } from "./pocketbase";

export type MeldungEnv = {
  pb: PbConfig;
  smtp: SmtpConnectionConfig & {
    from: string;
    moderationEmail: string;
  };
  rateLimitSalt: string;
};

const DEVELOPMENT_RATE_LIMIT_SALT = "chreisplus-development-only";

const REQUIRED = [
  "PB_API_TOKEN",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "MODERATION_EMAIL",
] as const;

function parseSmtpPort(raw: string): number {
  const port = Number(raw);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(
      `SMTP_PORT must be an integer between 1 and 65535, got "${raw}"`,
    );
  }
  return port;
}

/**
 * Validated once while the relay dependencies are built, so a misconfigured
 * deployment fails loudly at the first request instead of silently mixing
 * danke and fehler responses.
 */
export function readMeldungEnv(
  env: Record<string, string | undefined>,
  options: { isProd: boolean },
): MeldungEnv {
  const missing = REQUIRED.filter((name) => {
    const value = env[name];
    return value === undefined || value.trim() === "";
  });
  if (missing.length > 0) {
    throw new Error(
      `Missing required Meldung environment variables: ${missing.join(", ")}`,
    );
  }

  const salt = env.MELDUNG_RATE_LIMIT_SALT?.trim();
  if (!salt && options.isProd) {
    throw new Error("MELDUNG_RATE_LIMIT_SALT is required in production");
  }

  return {
    pb: {
      baseUrl: env.PB_URL?.trim() || "http://127.0.0.1:8090",
      collection: env.PB_COLLECTION?.trim() || "meldungen",
      createToken: env.PB_API_TOKEN as string,
    },
    smtp: {
      host: env.SMTP_HOST as string,
      port: parseSmtpPort(env.SMTP_PORT as string),
      user: env.SMTP_USER as string,
      pass: env.SMTP_PASS as string,
      from: env.SMTP_FROM as string,
      moderationEmail: env.MODERATION_EMAIL as string,
    },
    rateLimitSalt: salt || DEVELOPMENT_RATE_LIMIT_SALT,
  };
}

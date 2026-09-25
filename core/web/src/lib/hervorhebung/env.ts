import { basename } from "node:path";

import { resolveInstanceDir } from "../paths";
import type { PbConfig } from "./pocketbase";

export type HervorhebungEnv = {
  pb: PbConfig;
  rateLimitSalt: string;
  instance: string;
};

const DEVELOPMENT_RATE_LIMIT_SALT = "chreisplus-development-only";

/**
 * Validated when the relay dependencies are built. A missing token or, in
 * production, a missing salt fails the request instead of storing a tip
 * under the wrong instance.
 */
export function readHervorhebungEnv(
  env: Record<string, string | undefined>,
  options: { isProd: boolean; cwd?: string },
): HervorhebungEnv {
  const token = env.PB_API_TOKEN?.trim();
  if (!token) {
    throw new Error("PB_API_TOKEN is required");
  }

  const salt = env.HERVORHEBUNG_RATE_LIMIT_SALT?.trim();
  if (!salt && options.isProd) {
    throw new Error("HERVORHEBUNG_RATE_LIMIT_SALT is required in production");
  }

  const instanceDir = resolveInstanceDir(
    env.CHREISPLUS_INSTANCE,
    options.cwd ?? process.cwd(),
  );

  return {
    pb: {
      baseUrl: env.PB_URL?.trim() || "http://127.0.0.1:8090",
      collection: "hervorhebungen",
      createToken: token,
    },
    rateLimitSalt: salt || DEVELOPMENT_RATE_LIMIT_SALT,
    instance: basename(instanceDir),
  };
}

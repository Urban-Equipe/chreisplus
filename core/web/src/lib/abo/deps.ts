import { loadKategorien, loadQuartiere } from "../export/load-config";
import { aboScopeHeading, parseAboFilter } from "./canonical-filter";
import { readAboEnv } from "./env";
import { createAboMailSender } from "./mail";
import { createAboClient } from "./pocketbase";
import {
  cadenceLabel,
  type ConfirmDeps,
  type SubscribeDeps,
} from "./subscribe";
import { resolveInstanceDir } from "../paths";
import { createMemoryRateLimit } from "../meldung/rate-limit";

const rateLimit = createMemoryRateLimit({
  limit: 5,
  windowMs: 600_000,
});

let cachedSubscribeDeps: SubscribeDeps | null = null;
let cachedConfirmDeps: ConfirmDeps | null = null;

function instanceDir(): string {
  return resolveInstanceDir(process.env.CHREISPLUS_INSTANCE, process.cwd());
}

function scopeResolver() {
  const dir = instanceDir();
  const labels = new Map(loadKategorien(dir).map((k) => [k.key, k.labelDe]));
  const quartiers = new Map(
    loadQuartiere(dir).map((q) => [q.slug, q.name]),
  );
  const allowedKeys = new Set(labels.keys());
  const quartierSlugs = new Set(quartiers.keys());

  return {
    allowedKeys,
    quartierSlugs,
    resolveScope(filterPath: string): string {
      const state = parseAboFilter(1, filterPath, allowedKeys, quartierSlugs);
      if (state === null) {
        return "Alle neuen Einträge";
      }
      return aboScopeHeading(state, labels, quartiers);
    },
  };
}

function readEnv() {
  return readAboEnv(process.env, { isProd: import.meta.env.PROD });
}

export function subscribeDeps(): SubscribeDeps {
  if (cachedSubscribeDeps === null) {
    const env = readEnv();
    const scope = scopeResolver();
    cachedSubscribeDeps = {
      pb: createAboClient({
        baseUrl: env.pb.baseUrl,
        collection: "abos",
        apiToken: env.pb.createToken,
      }),
      mail: createAboMailSender(env.smtp),
      keys: env.keys,
      rateLimit,
      rateLimitSalt: env.rateLimitSalt,
      now: () => new Date(),
      publicOrigin: env.publicOrigin,
      smtpFrom: env.smtp.from,
      validationConfig: {
        allowedKeys: scope.allowedKeys,
        quartierSlugs: scope.quartierSlugs,
      },
      resolveScope: scope.resolveScope,
    };
  }
  return cachedSubscribeDeps;
}

export function confirmDeps(): ConfirmDeps {
  if (cachedConfirmDeps === null) {
    const env = readEnv();
    const scope = scopeResolver();
    cachedConfirmDeps = {
      pb: createAboClient({
        baseUrl: env.pb.baseUrl,
        collection: "abos",
        apiToken: env.pb.createToken,
      }),
      keys: env.keys,
      now: () => new Date(),
      resolveScope: scope.resolveScope,
      cadenceLabel,
    };
  }
  return cachedConfirmDeps;
}

/** Resets cached route dependencies (tests only). */
export function resetAboRouteDepsForTests(): void {
  cachedSubscribeDeps = null;
  cachedConfirmDeps = null;
}

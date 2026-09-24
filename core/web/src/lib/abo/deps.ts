import {
  kreisNumbers,
  loadKategorien,
  loadQuartiere,
} from "../export/load-config";
import { createMemoryRateLimit } from "../meldung/rate-limit";
import { resolveInstanceDir } from "../paths";
import { aboScopeHeading, parseAboFilter } from "./canonical-filter";
import { readAboEnv } from "./env";
import { createAboMailSender } from "./mail";
import type { ManageDeps } from "./manage";
import { createAboClient } from "./pocketbase";
import {
  type ConfirmDeps,
  cadenceLabel,
  type SubscribeDeps,
} from "./subscribe";

const rateLimit = createMemoryRateLimit({
  limit: 5,
  windowMs: 600_000,
});

let cachedSubscribeDeps: SubscribeDeps | null = null;
let cachedConfirmDeps: ConfirmDeps | null = null;
let cachedManageDeps: ManageDeps | null = null;

function instanceDir(): string {
  return resolveInstanceDir(process.env.CHREISPLUS_INSTANCE, process.cwd());
}

function scopeResolver() {
  const dir = instanceDir();
  const labels = new Map(loadKategorien(dir).map((k) => [k.key, k.labelDe]));
  const quartiere = loadQuartiere(dir);
  const quartiers = new Map(quartiere.map((q) => [q.slug, q.name]));
  const allowedKeys = new Set(labels.keys());
  const quartierSlugs = new Set(quartiers.keys());
  const allowedKreis = new Set(kreisNumbers(quartiere));

  return {
    allowedKeys,
    quartierSlugs,
    allowedKreis,
    resolveScope(filterPath: string): string {
      const state = parseAboFilter(
        1,
        filterPath,
        allowedKeys,
        quartierSlugs,
        allowedKreis,
      );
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
      base: env.base,
      smtpFrom: env.smtp.from,
      validationConfig: {
        allowedKeys: scope.allowedKeys,
        quartierSlugs: scope.quartierSlugs,
        allowedKreis: scope.allowedKreis,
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

export function manageDeps(): ManageDeps {
  if (cachedManageDeps === null) {
    const env = readEnv();
    const scope = scopeResolver();
    cachedManageDeps = {
      pb: createAboClient({
        baseUrl: env.pb.baseUrl,
        collection: "abos",
        apiToken: env.pb.createToken,
      }),
      mail: createAboMailSender(env.smtp),
      keys: env.keys,
      now: () => new Date(),
      publicOrigin: env.publicOrigin,
      base: env.base,
      smtpFrom: env.smtp.from,
      resolveScope: scope.resolveScope,
      cadenceLabel,
    };
  }
  return cachedManageDeps;
}

/** Resets cached route dependencies (tests only). */
export function resetAboRouteDepsForTests(): void {
  cachedSubscribeDeps = null;
  cachedConfirmDeps = null;
  cachedManageDeps = null;
}

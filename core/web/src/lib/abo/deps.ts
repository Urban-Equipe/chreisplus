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
import { loadMailBrand } from "./mail-brand";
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

let cached: {
  subscribe: SubscribeDeps;
  confirm: ConfirmDeps;
  manage: ManageDeps;
} | null = null;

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

function allDeps() {
  if (cached === null) {
    const env = readEnv();
    const scope = scopeResolver();
    const pb = createAboClient({
      baseUrl: env.pb.baseUrl,
      collection: "abos",
      apiToken: env.pb.createToken,
    });
    const mail = createAboMailSender(env.smtp);
    const now = () => new Date();
    const resolveScope = scope.resolveScope;
    const mailBrand = loadMailBrand(instanceDir());
    cached = {
      subscribe: {
        pb,
        mail,
        keys: env.keys,
        rateLimit,
        rateLimitSalt: env.rateLimitSalt,
        now,
        publicOrigin: env.publicOrigin,
        base: env.base,
        smtpFrom: env.smtp.from,
        validationConfig: {
          allowedKeys: scope.allowedKeys,
          quartierSlugs: scope.quartierSlugs,
          allowedKreis: scope.allowedKreis,
        },
        resolveScope,
        mailBrand,
      },
      confirm: { pb, keys: env.keys, now, resolveScope, cadenceLabel },
      manage: {
        pb,
        mail,
        keys: env.keys,
        now,
        publicOrigin: env.publicOrigin,
        base: env.base,
        smtpFrom: env.smtp.from,
        resolveScope,
        cadenceLabel,
        mailBrand,
      },
    };
  }
  return cached;
}

export function subscribeDeps(): SubscribeDeps {
  return allDeps().subscribe;
}

export function confirmDeps(): ConfirmDeps {
  return allDeps().confirm;
}

export function manageDeps(): ManageDeps {
  return allDeps().manage;
}

/** Resets cached route dependencies (tests only). */
export function resetAboRouteDepsForTests(): void {
  cached = null;
}

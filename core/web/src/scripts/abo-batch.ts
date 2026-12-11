#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import nodemailer from "nodemailer";
import {
  ABO_SMTP_TIMEOUT_MS,
  BatchGlobalError,
  runAboBatch,
} from "../lib/abo/batch";
import { processBounceMessage } from "../lib/abo/bounce";
import { type AboEnv, readAboEnv } from "../lib/abo/env";
import { pollBounceMailbox } from "../lib/abo/imap";
import { createAboMailSender } from "../lib/abo/mail";
import { loadMailBrand } from "../lib/abo/mail-brand";
import { createAboClient } from "../lib/abo/pocketbase";
import {
  kreisNumbers,
  loadKategorien,
  loadQuartiere,
} from "../lib/export/load-config";
import { loadEntities } from "../lib/load-entities";
import { smtpTransportOptions } from "../lib/mail/smtp";
import { resolveInstanceDir } from "../lib/paths";
import { resolveBuildInstant } from "../lib/zeit/build-instant";

const BOUNCE_MAILBOX = "INBOX";
const BOUNCE_QUARANTINE = "Quarantine";

export type AboBatchCliGlobalError =
  | "env_invalid"
  | "build_instant_invalid"
  | "build_instant_unavailable"
  | "dataset_load_failed"
  | "deployment_paths_invalid"
  | "batch_failed";

export type AboBatchCliFailure = {
  ok: false;
  globalError: AboBatchCliGlobalError;
};

export type AboBatchCliDeps = {
  readEnv: typeof readAboEnv;
  resolveBuildInstant: typeof resolveBuildInstant;
  resolveInstanceDir: typeof resolveInstanceDir;
  createPb: typeof createAboClient;
  createMail: typeof createAboMailSender;
  pollBounces: typeof pollBounceMailbox;
  loadEntities: typeof loadEntities;
  loadKategorien: typeof loadKategorien;
  loadQuartiere: typeof loadQuartiere;
  runBatch: typeof runAboBatch;
  workerToken: () => string;
  now: () => Date;
  envSource: NodeJS.ProcessEnv;
  cwd: string;
};

function writeCliFailure(globalError: AboBatchCliGlobalError): number {
  const payload: AboBatchCliFailure = { ok: false, globalError };
  process.stdout.write(`${JSON.stringify(payload)}\n`);
  return 1;
}

function buildBatchDeps(
  env: AboEnv,
  instanceDir: string,
  buildInstant: Date,
  deps: AboBatchCliDeps,
) {
  const pb = deps.createPb({
    baseUrl: env.pb.baseUrl,
    collection: "abos",
    apiToken: env.pb.createToken,
  });
  const mail = deps.createMail(
    { ...env.smtp, from: env.smtp.from },
    {
      transportFactory: (config) =>
        nodemailer.createTransport({
          ...smtpTransportOptions(config),
          ...ABO_SMTP_TIMEOUT_MS,
        }),
    },
  );
  const isProd = deps.envSource.NODE_ENV === "production";

  return {
    pb,
    mail,
    pollBounces: () =>
      deps.pollBounces(
        {
          mailbox: BOUNCE_MAILBOX,
          quarantineMailbox: BOUNCE_QUARANTINE,
        },
        (message) =>
          processBounceMessage(
            { raw: message.raw },
            {
              bounce: env.bounce,
              keys: env.keys,
              now: deps.now,
              pb,
            },
          ),
        { imap: env.imap },
      ),
    loadEntities: () => deps.loadEntities(instanceDir),
    loadFilterConfig: () => {
      const labels = new Map(
        deps
          .loadKategorien(instanceDir)
          .map((entry) => [entry.key, entry.labelDe]),
      );
      const quartiere = deps.loadQuartiere(instanceDir);
      const quartiers = new Map(
        quartiere.map((entry) => [entry.slug, entry.name]),
      );
      return {
        allowedKeys: new Set(labels.keys()),
        quartierSlugs: new Set(quartiers.keys()),
        labels,
        quartiers,
        allowedKreis: new Set(kreisNumbers(quartiere)),
        quartiere,
      };
    },
    now: deps.now,
    buildInstant,
    publicOrigin: env.publicOrigin,
    base: env.base,
    keys: env.keys,
    workerToken: deps.workerToken,
    bounce: env.bounce,
    smtpFrom: env.smtp.from,
    mailBrand: loadMailBrand(instanceDir),
    smtpRedactSecrets: [env.smtp.pass, env.smtp.user],
    isProd,
  };
}

export function defaultAboBatchCliDeps(
  overrides: Partial<AboBatchCliDeps> = {},
): AboBatchCliDeps {
  return {
    readEnv: readAboEnv,
    resolveBuildInstant,
    resolveInstanceDir,
    createPb: createAboClient,
    createMail: createAboMailSender,
    pollBounces: pollBounceMailbox,
    loadEntities,
    loadKategorien,
    loadQuartiere,
    runBatch: runAboBatch,
    workerToken: () => randomUUID(),
    now: () => new Date(),
    envSource: process.env,
    cwd: process.cwd(),
    ...overrides,
  };
}

export async function runAboBatchCli(
  deps: AboBatchCliDeps = defaultAboBatchCliDeps(),
): Promise<number> {
  const isProd = deps.envSource.NODE_ENV === "production";

  let env: AboEnv;
  try {
    env = deps.readEnv(deps.envSource, { isProd });
  } catch {
    return writeCliFailure("env_invalid");
  }

  let buildInstant: Date;
  try {
    buildInstant = deps.resolveBuildInstant(
      deps.envSource,
      deps.now,
      "runtime",
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/buildInstant unavailable/i.test(message)) {
      return writeCliFailure("build_instant_unavailable");
    }
    return writeCliFailure("build_instant_invalid");
  }

  let instanceDir: string;
  try {
    instanceDir = deps.resolveInstanceDir(
      deps.envSource.CHREISPLUS_INSTANCE,
      deps.cwd,
    );
  } catch {
    return writeCliFailure("dataset_load_failed");
  }

  try {
    const summary = await deps.runBatch(
      buildBatchDeps(env, instanceDir, buildInstant, deps),
    );
    process.stdout.write(`${JSON.stringify(summary)}\n`);
    if (summary.globalError) {
      return 1;
    }
    return summary.ok ? 0 : 1;
  } catch (error) {
    if (error instanceof BatchGlobalError) {
      const mapped: AboBatchCliGlobalError =
        error.code === "dataset_load_failed" ||
        error.code === "deployment_paths_invalid" ||
        error.code === "build_instant_invalid" ||
        error.code === "build_instant_after_now"
          ? error.code === "build_instant_after_now"
            ? "build_instant_invalid"
            : error.code
          : "batch_failed";
      return writeCliFailure(mapped);
    }
    return writeCliFailure("batch_failed");
  }
}

export async function main(): Promise<number> {
  return runAboBatchCli();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch(() => {
      writeCliFailure("batch_failed");
      process.exitCode = 1;
    });
}

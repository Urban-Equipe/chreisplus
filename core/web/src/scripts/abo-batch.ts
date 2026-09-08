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
import { readAboEnv } from "../lib/abo/env";
import { pollBounceMailbox } from "../lib/abo/imap";
import { createAboMailSender } from "../lib/abo/mail";
import { createAboClient } from "../lib/abo/pocketbase";
import { loadKategorien, loadQuartiere } from "../lib/export/load-config";
import { loadEntities } from "../lib/load-entities";
import { smtpTransportOptions } from "../lib/mail/smtp";
import { resolveInstanceDir } from "../lib/paths";
import { resolveBuildInstant } from "../lib/zeit/build-instant";

const BOUNCE_MAILBOX = "INBOX";
const BOUNCE_QUARANTINE = "Quarantine";

export async function main(): Promise<number> {
  try {
    const isProd = process.env.NODE_ENV === "production";
    const env = readAboEnv(process.env, { isProd });
    const instanceDir = resolveInstanceDir(
      process.env.CHREISPLUS_INSTANCE,
      process.cwd(),
    );
    const now = () => new Date();
    const buildInstant = resolveBuildInstant(process.env, now, "runtime");
    const pb = createAboClient({
      baseUrl: env.pb.baseUrl,
      collection: "abos",
      apiToken: env.pb.createToken,
    });
    const mail = createAboMailSender(
      { ...env.smtp, from: env.smtp.from },
      {
        transportFactory: (config) =>
          nodemailer.createTransport({
            ...smtpTransportOptions(config),
            ...ABO_SMTP_TIMEOUT_MS,
          }),
      },
    );

    const summary = await runAboBatch({
      pb,
      mail,
      pollBounces: () =>
        pollBounceMailbox(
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
                now,
                pb,
              },
            ),
          { imap: env.imap },
        ),
      loadEntities: () => loadEntities(instanceDir),
      loadFilterConfig: () => {
        const labels = new Map(
          loadKategorien(instanceDir).map((entry) => [
            entry.key,
            entry.labelDe,
          ]),
        );
        const quartiers = new Map(
          loadQuartiere(instanceDir).map((entry) => [entry.slug, entry.name]),
        );
        return {
          allowedKeys: new Set(labels.keys()),
          quartierSlugs: new Set(quartiers.keys()),
          labels,
          quartiers,
        };
      },
      now,
      buildInstant,
      publicOrigin: env.publicOrigin,
      base: "/",
      keys: env.keys,
      workerToken: () => randomUUID(),
      bounce: env.bounce,
      smtpFrom: env.smtp.from,
    });

    process.stdout.write(`${JSON.stringify(summary)}\n`);
    return summary.ok ? 0 : 1;
  } catch (error) {
    const globalError =
      error instanceof BatchGlobalError
        ? error.message
        : error instanceof Error
          ? error.message
          : "Abo batch failed";
    process.stdout.write(`${JSON.stringify({ ok: false, globalError })}\n`);
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      process.stderr.write(
        `${error instanceof Error ? error.message : "Abo batch failed"}\n`,
      );
      process.exitCode = 1;
    });
}

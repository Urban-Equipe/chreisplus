import { indexById } from "../detail/related";
import type { JoinedEntity } from "../types";
import {
  DigestEntityError,
  type DigestSelection,
  selectAdditions,
} from "./additions";
import { resetBounceStreakIfGraceElapsed } from "./bounce";
import { aboScopeHeading, parseAboFilter } from "./canonical-filter";
import type { AboBounceConfig } from "./env";
import type { MailboxSummary } from "./imap";
import { renderDigestMail } from "./mail";
import { nextDueAfter } from "./schedule";
import { ABO_BOUNCE_TTL_MS, type AboKeyRing, signAboToken } from "./token";
import type { AboClient } from "./types";

export class BatchGlobalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BatchGlobalError";
  }
}

export type BatchAboError = {
  aboId: string;
  class:
    | "SavedFilterError"
    | "DigestEntityError"
    | "SmtpError"
    | "PersistenceError";
  entityId?: string;
};

export type BatchSummary = {
  ok: boolean;
  buildInstant: string;
  now: string;
  pendingDeleted: number;
  bounces: MailboxSummary;
  dueScanned: number;
  noHitAdvanced: number;
  sent: number;
  skippedLease: number;
  atLeastOnceRisk: number;
  errors: BatchAboError[];
};

export type BatchDeps = {
  pb: AboClient;
  mail: {
    send(message: {
      from: string;
      to: string;
      subject: string;
      text: string;
      html: string;
      messageId: string;
      envelopeFrom?: string;
    }): Promise<void>;
  };
  pollBounces: () => Promise<MailboxSummary>;
  loadEntities: () => JoinedEntity[];
  loadFilterConfig: () => {
    allowedKeys: Set<string>;
    quartierSlugs: Set<string>;
    labels: Map<string, string>;
    quartiers: Map<string, string>;
  };
  now: () => Date;
  buildInstant: Date;
  publicOrigin: string;
  base: string;
  keys: AboKeyRing;
  workerToken: () => string;
  bounce: AboBounceConfig;
  smtpFrom: string;
};

const PENDING_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const LEASE_TTL_MS = 5 * 60 * 1000;
export const ABO_SMTP_TIMEOUT_MS = {
  connectionTimeout: 60_000,
  greetingTimeout: 30_000,
  socketTimeout: 60_000,
} as const;

function originBase(publicOrigin: string): string {
  return publicOrigin.replace(/\/+$/, "");
}

export function computeDeliveryKey(
  aboId: string,
  after: Date,
  buildInstant: Date,
): string {
  return `${aboId}|${after.toISOString()}|${buildInstant.toISOString()}`;
}

export function digestMessageId(_aboId: string, deliveryKey: string): string {
  const safeKey = deliveryKey.replace(/[^a-zA-Z0-9._-]+/g, "-");
  return `<abo-digest-${safeKey}@chreisplus.local>`;
}

function buildViewUrl(publicOrigin: string, filterPath: string): string {
  const origin = originBase(publicOrigin);
  if (filterPath === "/") {
    return `${origin}/de/liste/`;
  }
  return `${origin}/de/liste${filterPath}`;
}

async function releaseOwnedLease(
  pb: AboClient,
  aboId: string,
  workerToken: string,
): Promise<void> {
  const current = await pb.get(aboId);
  if (current.versandLeaseToken === workerToken) {
    await pb.releaseLease(aboId, workerToken);
  }
}

function assertBatchTiming(buildInstant: Date, now: Date): void {
  if (buildInstant.getTime() > now.getTime()) {
    throw new BatchGlobalError("buildInstant must not be after now");
  }
}

export async function runAboBatch(deps: BatchDeps): Promise<BatchSummary> {
  const now = deps.now();
  const buildInstant = deps.buildInstant;
  assertBatchTiming(buildInstant, now);

  let entities: JoinedEntity[];
  let filterConfig: ReturnType<BatchDeps["loadFilterConfig"]>;
  try {
    entities = deps.loadEntities();
    filterConfig = deps.loadFilterConfig();
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load canonical dataset";
    throw new BatchGlobalError(message);
  }

  const byId = indexById(entities);
  const summary: BatchSummary = {
    ok: true,
    buildInstant: buildInstant.toISOString(),
    now: now.toISOString(),
    pendingDeleted: 0,
    bounces: { fetched: 0, deleted: 0, quarantined: 0, errors: 0 },
    dueScanned: 0,
    noHitAdvanced: 0,
    sent: 0,
    skippedLease: 0,
    atLeastOnceRisk: 0,
    errors: [],
  };

  const pendingCutoff = new Date(
    now.getTime() - PENDING_RETENTION_MS,
  ).toISOString();
  const pending = await deps.pb.listPendingBefore(pendingCutoff);
  for (const record of pending) {
    await deps.pb.delete(record.id);
    summary.pendingDeleted += 1;
  }

  summary.bounces = await deps.pollBounces();

  const due = await deps.pb.listDue(now.toISOString());
  summary.dueScanned = due.length;

  for (const record of due) {
    if (record?.bestaetigtAm === null || record?.bestaetigtAm === undefined) {
      continue;
    }

    const workerToken = deps.workerToken();
    let ownsLease = false;

    try {
      const acquired = await deps.pb.acquireLease(record.id, workerToken);
      if (!acquired.acquired) {
        summary.skippedLease += 1;
        continue;
      }

      const leased = await deps.pb.get(record.id);
      if (leased.versandLeaseToken !== workerToken) {
        summary.skippedLease += 1;
        continue;
      }
      ownsLease = true;

      await resetBounceStreakIfGraceElapsed(record.id, now, { pb: deps.pb });

      const filterState = parseAboFilter(
        record.filterVersion,
        record.filterPath,
        filterConfig.allowedKeys,
        filterConfig.quartierSlugs,
      );
      if (filterState === null) {
        summary.errors.push({ aboId: record.id, class: "SavedFilterError" });
        summary.ok = false;
        continue;
      }

      if (
        record.letztePruefungAm === null ||
        Number.isNaN(new Date(record.letztePruefungAm).getTime())
      ) {
        summary.errors.push({ aboId: record.id, class: "SavedFilterError" });
        summary.ok = false;
        continue;
      }

      const after = new Date(record.letztePruefungAm);
      let selection: DigestSelection;
      try {
        selection = selectAdditions({
          entities,
          state: filterState,
          byId,
          after,
          through: buildInstant,
          base: deps.base,
          siteOrigin: deps.publicOrigin,
        });
      } catch (error) {
        if (error instanceof DigestEntityError) {
          summary.errors.push({
            aboId: record.id,
            class: "DigestEntityError",
            entityId: error.entityId,
          });
          summary.ok = false;
          continue;
        }
        throw error;
      }

      const nextDue = nextDueAfter(now, record.frequenz).toISOString();
      const buildInstantIso = buildInstant.toISOString();

      if (selection.total === 0) {
        await deps.pb.patch(record.id, {
          letztePruefungAm: buildInstantIso,
          naechsterLaufAm: nextDue,
        });
        summary.noHitAdvanced += 1;
        continue;
      }

      const deliveryKey = computeDeliveryKey(record.id, after, buildInstant);
      const scope = aboScopeHeading(
        filterState,
        filterConfig.labels,
        filterConfig.quartiers,
      );
      const manageToken = signAboToken(
        { aboId: record.id, purpose: "manage", issuedAt: now },
        deps.keys,
      );
      const unsubscribeToken = signAboToken(
        { aboId: record.id, purpose: "unsubscribe", issuedAt: now },
        deps.keys,
      );
      const bounceToken = signAboToken(
        {
          aboId: record.id,
          purpose: "bounce",
          issuedAt: now,
          expiresAt: new Date(now.getTime() + ABO_BOUNCE_TTL_MS),
          deliveryKey,
        },
        deps.keys,
      );
      const origin = originBase(deps.publicOrigin);
      const rendered = renderDigestMail({
        scope,
        additions: selection.items,
        totalAdditions: selection.total,
        viewUrl: buildViewUrl(deps.publicOrigin, record.filterPath),
        manageUrl: `${origin}/de/abo/verwalten/?token=${encodeURIComponent(manageToken)}`,
        unsubscribeUrl: `${origin}/de/abo/beenden/?token=${encodeURIComponent(unsubscribeToken)}`,
      });

      try {
        await deps.mail.send({
          from: deps.smtpFrom,
          to: record.email,
          subject: rendered.subject,
          text: rendered.text,
          html: rendered.html,
          messageId: digestMessageId(record.id, deliveryKey),
          envelopeFrom: `${deps.bounce.local}+${bounceToken}@${deps.bounce.domain}`,
        });
      } catch {
        summary.errors.push({ aboId: record.id, class: "SmtpError" });
        summary.ok = false;
        continue;
      }

      try {
        await deps.pb.patch(record.id, {
          letztePruefungAm: buildInstantIso,
          letzterVersandAm: now.toISOString(),
          letzterVersandSchluessel: deliveryKey,
          naechsterLaufAm: nextDue,
        });
        summary.sent += 1;
      } catch {
        summary.errors.push({ aboId: record.id, class: "PersistenceError" });
        summary.atLeastOnceRisk += 1;
        summary.ok = false;
      }
    } finally {
      if (ownsLease) {
        await releaseOwnedLease(deps.pb, record.id, workerToken);
      }
    }
  }

  return summary;
}

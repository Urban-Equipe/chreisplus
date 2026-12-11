import { indexById } from "../detail/related";
import type { QuartierDef } from "../export/load-config";
import type { JoinedEntity } from "../types";
import { getZurichParts } from "../zeit/zurich";
import {
  DigestEntityError,
  type DigestSelection,
  selectAdditions,
} from "./additions";
import { domainFromEmailAddress, formatSmtpTransportError } from "./batch-smtp";
import { resetBounceStreakIfGraceElapsed } from "./bounce";
import {
  compactDeliveryKey,
  composeBounceEnvelopeAddress,
  describeBounceEnvelopeRejection,
  signBounceTag,
} from "./bounce-tag";
import { aboScopeHeading, parseAboFilter } from "./canonical-filter";
import type { AboBounceConfig } from "./env";
import type { MailboxSummary } from "./imap";
import { type MailAttachment, renderDigestMail } from "./mail";
import type { MailBrand } from "./mail-brand";
import {
  aboAbsoluteUrl,
  aboListViewUrl,
  validateDeploymentPaths,
} from "./paths";
import { assertFiniteInstant, parseStoredInstant } from "./pb-datetime";
import { nextDueAfter } from "./schedule";
import { cadenceLabel } from "./subscribe";
import { ABO_BOUNCE_TTL_MS, type AboKeyRing, signAboToken } from "./token";
import type { AboClient, AboRecord } from "./types";

export type BatchGlobalErrorCode =
  | "build_instant_invalid"
  | "build_instant_after_now"
  | "dataset_load_failed"
  | "deployment_paths_invalid";

export class BatchGlobalError extends Error {
  readonly code: BatchGlobalErrorCode;

  constructor(code: BatchGlobalErrorCode) {
    super(code);
    this.name = "BatchGlobalError";
    this.code = code;
  }
}

export type BatchAboErrorClass =
  | "SavedFilterError"
  | "DigestEntityError"
  | "SmtpError"
  | "PersistenceError"
  | "LeaseError"
  | "GraceResetError"
  | "ReleaseError"
  | "InvalidRecordError"
  | "BoundaryError";

export type BatchAboError = {
  aboId: string;
  class: BatchAboErrorClass;
  entityId?: string;
  detail?: string;
};

export type BatchSummaryError =
  | BatchAboError
  | { class: "PendingDeleteError"; aboId: string }
  | { class: "BouncePollError" };

export type BatchSummary = {
  ok: boolean;
  globalError?: BatchGlobalErrorCode;
  buildInstant: string;
  now: string;
  buildStale: boolean;
  pendingDeleted: number;
  bounces: MailboxSummary;
  dueScanned: number;
  noHitAdvanced: number;
  sent: number;
  skippedLease: number;
  atLeastOnceRisk: number;
  errors: BatchSummaryError[];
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
      attachments?: MailAttachment[];
    }): Promise<void>;
  };
  pollBounces: () => Promise<MailboxSummary>;
  loadEntities: () => JoinedEntity[];
  loadFilterConfig: () => {
    allowedKeys: Set<string>;
    quartierSlugs: Set<string>;
    labels: Map<string, string>;
    quartiers: Map<string, string>;
    allowedKreis: Set<number>;
    quartiere: QuartierDef[];
  };
  now: () => Date;
  buildInstant: Date;
  publicOrigin: string;
  base: string;
  keys: AboKeyRing;
  workerToken: () => string;
  bounce: AboBounceConfig;
  smtpFrom: string;
  mailBrand?: MailBrand;
  smtpRedactSecrets?: string[];
  isProd?: boolean;
};

function zurichDate(instant: Date): string {
  const { year, month, day } = getZurichParts(instant);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

const PENDING_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export const LEASE_TTL_MS = 5 * 60 * 1000;
export const MAX_BUILD_AGE_MS = 36 * 60 * 60 * 1000;
export const ABO_SMTP_TIMEOUT_MS = {
  connectionTimeout: 60_000,
  greetingTimeout: 30_000,
  socketTimeout: 60_000,
} as const;

export function computeDeliveryKey(
  aboId: string,
  after: Date,
  buildInstant: Date,
): string {
  return compactDeliveryKey(aboId, after, buildInstant);
}

export { compactDeliveryKey } from "./bounce-tag";

export function digestMessageId(
  aboId: string,
  after: Date,
  messageDomain: string,
): string {
  const safeAfter = after.toISOString().replace(/[^a-zA-Z0-9.-]+/g, "-");
  const safeAbo = aboId.replace(/[^a-zA-Z0-9._-]+/g, "-");
  return `<abo-digest-${safeAbo}-${safeAfter}@${messageDomain}>`;
}

function assertBatchClock(buildInstant: Date, now: Date): void {
  try {
    assertFiniteInstant(buildInstant, "buildInstant");
    assertFiniteInstant(now, "now");
  } catch {
    throw new BatchGlobalError("build_instant_invalid");
  }
  if (buildInstant.getTime() > now.getTime()) {
    throw new BatchGlobalError("build_instant_after_now");
  }
}

function isBuildStale(buildInstant: Date, now: Date): boolean {
  return now.getTime() - buildInstant.getTime() > MAX_BUILD_AGE_MS;
}

function shouldDeletePending(record: AboRecord, cutoff: Date): boolean {
  if (record.bestaetigtAm !== null) {
    return false;
  }
  const created = parseStoredInstant(record.created);
  if (created === null) {
    return false;
  }
  return created.getTime() < cutoff.getTime();
}

function isConfirmedDue(record: AboRecord, now: Date): boolean {
  if (record.bestaetigtAm === null) {
    return false;
  }
  if (
    record.naechsterLaufAm === null ||
    record.naechsterLaufAm === "" ||
    parseStoredInstant(record.naechsterLaufAm) === null
  ) {
    return false;
  }
  const nextDue = parseStoredInstant(record.naechsterLaufAm);
  return nextDue !== null && nextDue.getTime() <= now.getTime();
}

function hasMissingNextDue(record: AboRecord): boolean {
  return (
    record.bestaetigtAm !== null &&
    (record.naechsterLaufAm === null ||
      record.naechsterLaufAm === "" ||
      parseStoredInstant(record.naechsterLaufAm) === null)
  );
}

function pushAboError(summary: BatchSummary, error: BatchAboError): void {
  summary.errors.push(error);
  summary.ok = false;
}

async function releaseOwnedLease(
  pb: AboClient,
  aboId: string,
  workerToken: string,
): Promise<boolean> {
  const current = await pb.get(aboId);
  if (current.versandLeaseToken !== workerToken) {
    return false;
  }
  const released = await pb.releaseLease(aboId, workerToken);
  return released.released;
}

async function processDueAbo(
  record: AboRecord,
  deps: BatchDeps,
  summary: BatchSummary,
  entities: JoinedEntity[],
  byId: Map<string, JoinedEntity>,
  filterConfig: ReturnType<BatchDeps["loadFilterConfig"]>,
  now: Date,
  buildInstant: Date,
): Promise<void> {
  const workerToken = deps.workerToken();
  let ownsLease = false;
  let primaryError: BatchAboError | null = null;

  try {
    let acquired: { acquired: boolean };
    try {
      acquired = await deps.pb.acquireLease(record.id, workerToken);
    } catch {
      pushAboError(summary, { aboId: record.id, class: "LeaseError" });
      return;
    }
    if (!acquired.acquired) {
      summary.skippedLease += 1;
      return;
    }

    let leased: AboRecord;
    try {
      leased = await deps.pb.get(record.id);
    } catch {
      pushAboError(summary, { aboId: record.id, class: "LeaseError" });
      return;
    }
    if (leased.versandLeaseToken !== workerToken) {
      summary.skippedLease += 1;
      return;
    }
    ownsLease = true;

    if (hasMissingNextDue(leased)) {
      pushAboError(summary, {
        aboId: leased.id,
        class: "InvalidRecordError",
      });
      return;
    }

    if (!isConfirmedDue(leased, now)) {
      summary.skippedLease += 1;
      return;
    }

    try {
      await resetBounceStreakIfGraceElapsed(leased.id, now, { pb: deps.pb });
    } catch {
      pushAboError(summary, { aboId: leased.id, class: "GraceResetError" });
      return;
    }

    const filterState = parseAboFilter(
      leased.filterVersion,
      leased.filterPath,
      filterConfig.allowedKeys,
      filterConfig.quartierSlugs,
      filterConfig.allowedKreis,
    );
    if (filterState === null) {
      pushAboError(summary, { aboId: leased.id, class: "SavedFilterError" });
      return;
    }

    const after = parseStoredInstant(leased.letztePruefungAm);
    if (after === null) {
      pushAboError(summary, { aboId: leased.id, class: "SavedFilterError" });
      return;
    }
    if (after.getTime() > buildInstant.getTime()) {
      pushAboError(summary, { aboId: leased.id, class: "BoundaryError" });
      return;
    }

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
        quartiere: filterConfig.quartiere,
      });
    } catch (error) {
      if (error instanceof DigestEntityError) {
        pushAboError(summary, {
          aboId: leased.id,
          class: "DigestEntityError",
          entityId: error.entityId,
        });
        return;
      }
      throw error;
    }

    const nextDue = nextDueAfter(now, leased.frequenz).toISOString();
    const buildInstantIso = buildInstant.toISOString();

    if (selection.total === 0) {
      try {
        await deps.pb.patch(leased.id, {
          letztePruefungAm: buildInstantIso,
          naechsterLaufAm: nextDue,
        });
        summary.noHitAdvanced += 1;
      } catch {
        pushAboError(summary, { aboId: leased.id, class: "PersistenceError" });
      }
      return;
    }

    const deliveryKey = computeDeliveryKey(leased.id, after, buildInstant);
    const scope = aboScopeHeading(
      filterState,
      filterConfig.labels,
      filterConfig.quartiers,
    );
    const manageToken = signAboToken(
      { aboId: leased.id, purpose: "manage", issuedAt: now },
      deps.keys,
    );
    const unsubscribeToken = signAboToken(
      { aboId: leased.id, purpose: "unsubscribe", issuedAt: now },
      deps.keys,
    );
    const bounceTag = signBounceTag(
      {
        aboId: leased.id,
        issuedAt: now,
        expiresAt: new Date(now.getTime() + ABO_BOUNCE_TTL_MS),
        deliveryKey,
      },
      deps.keys,
    );
    const envelopeFrom = composeBounceEnvelopeAddress(
      deps.bounce.local,
      deps.bounce.domain,
      bounceTag,
    );
    if (envelopeFrom === null) {
      const rejection = describeBounceEnvelopeRejection(
        deps.bounce.local,
        deps.bounce.domain,
        bounceTag,
      );
      pushAboError(summary, {
        aboId: leased.id,
        class: "SmtpError",
        detail: rejection ?? "bounce envelope address rejected",
      });
      return;
    }
    const rendered = renderDigestMail({
      scope,
      additions: selection.items,
      totalAdditions: selection.total,
      cadence: cadenceLabel(leased.frequenz),
      today: zurichDate(buildInstant),
      brand: deps.mailBrand,
      viewUrl: aboListViewUrl(deps.publicOrigin, deps.base, leased.filterPath),
      manageUrl: aboAbsoluteUrl(
        deps.publicOrigin,
        deps.base,
        `/de/abo/verwalten/?token=${encodeURIComponent(manageToken)}`,
      ),
      unsubscribeUrl: aboAbsoluteUrl(
        deps.publicOrigin,
        deps.base,
        `/de/abo/beenden/?token=${encodeURIComponent(unsubscribeToken)}`,
      ),
    });

    let renewed: { renewed: boolean };
    try {
      renewed = await deps.pb.renewLease(leased.id, workerToken);
    } catch {
      pushAboError(summary, { aboId: leased.id, class: "LeaseError" });
      return;
    }
    if (!renewed.renewed) {
      ownsLease = false;
      summary.skippedLease += 1;
      return;
    }

    try {
      await deps.mail.send({
        from: deps.smtpFrom,
        to: leased.email,
        subject: rendered.subject,
        text: rendered.text,
        html: rendered.html,
        attachments: rendered.attachments,
        messageId: digestMessageId(
          leased.id,
          after,
          domainFromEmailAddress(deps.smtpFrom) ?? deps.bounce.domain,
        ),
        envelopeFrom,
      });
    } catch (error) {
      primaryError = {
        aboId: leased.id,
        class: "SmtpError",
        detail: formatSmtpTransportError(error, deps.smtpRedactSecrets ?? []),
      };
      pushAboError(summary, primaryError);
      return;
    }

    // Post-SMTP / pre-state-patch window: a crash here retries the same Message-ID
    // on the next build and may deliver duplicate digests; uncorrelated DSNs stay
    // harmless because bounce tags bind to the compact delivery key for this send.
    try {
      await deps.pb.patch(leased.id, {
        letztePruefungAm: buildInstantIso,
        letzterVersandAm: now.toISOString(),
        letzterVersandSchluessel: deliveryKey,
        naechsterLaufAm: nextDue,
      });
      summary.sent += 1;
    } catch {
      primaryError = { aboId: record.id, class: "PersistenceError" };
      summary.atLeastOnceRisk += 1;
      pushAboError(summary, primaryError);
    }
  } catch {
    if (primaryError === null) {
      pushAboError(summary, { aboId: record.id, class: "InvalidRecordError" });
    }
  } finally {
    if (ownsLease) {
      try {
        const released = await releaseOwnedLease(
          deps.pb,
          record.id,
          workerToken,
        );
        if (!released) {
          summary.errors.push({
            aboId: record.id,
            class: "ReleaseError",
          });
          summary.ok = false;
        }
      } catch {
        summary.errors.push({
          aboId: record.id,
          class: "ReleaseError",
        });
        summary.ok = false;
      }
    }
  }
}

export async function runAboBatch(deps: BatchDeps): Promise<BatchSummary> {
  const now = deps.now();
  const buildInstant = deps.buildInstant;
  assertBatchClock(buildInstant, now);
  const buildStale = isBuildStale(buildInstant, now);

  try {
    validateDeploymentPaths(deps.publicOrigin, deps.base, {
      isProd: deps.isProd ?? false,
    });
  } catch {
    throw new BatchGlobalError("deployment_paths_invalid");
  }

  const summary: BatchSummary = {
    ok: true,
    buildInstant: buildInstant.toISOString(),
    now: now.toISOString(),
    buildStale,
    pendingDeleted: 0,
    bounces: {
      fetched: 0,
      deleted: 0,
      quarantined: 0,
      errors: 0,
      truncated: 0,
    },
    dueScanned: 0,
    noHitAdvanced: 0,
    sent: 0,
    skippedLease: 0,
    atLeastOnceRisk: 0,
    errors: [],
  };

  const pendingCutoff = new Date(now.getTime() - PENDING_RETENTION_MS);
  let pending: AboRecord[] = [];
  try {
    pending = await deps.pb.listPendingBefore(pendingCutoff);
  } catch {
    summary.errors.push({ class: "PendingDeleteError", aboId: "scan" });
    summary.ok = false;
    pending = [];
  }

  for (const record of pending) {
    if (!shouldDeletePending(record, pendingCutoff)) {
      continue;
    }
    try {
      await deps.pb.delete(record.id);
      summary.pendingDeleted += 1;
    } catch {
      summary.errors.push({ class: "PendingDeleteError", aboId: record.id });
      summary.ok = false;
    }
  }

  try {
    summary.bounces = await deps.pollBounces();
  } catch {
    summary.errors.push({ class: "BouncePollError" });
    summary.ok = false;
  }

  if (buildStale) {
    summary.ok = false;
    return summary;
  }

  let entities: JoinedEntity[];
  let filterConfig: ReturnType<BatchDeps["loadFilterConfig"]>;
  try {
    entities = deps.loadEntities();
    filterConfig = deps.loadFilterConfig();
  } catch {
    summary.ok = false;
    summary.globalError = "dataset_load_failed";
    return summary;
  }

  const byId = indexById(entities);

  let due: AboRecord[] = [];
  try {
    due = await deps.pb.listDue(now);
  } catch {
    summary.errors.push({ aboId: "scan", class: "InvalidRecordError" });
    summary.ok = false;
    due = [];
  }
  summary.dueScanned = due.length;

  for (const record of due) {
    if (hasMissingNextDue(record)) {
      pushAboError(summary, {
        aboId: record.id,
        class: "InvalidRecordError",
      });
      continue;
    }
    if (!isConfirmedDue(record, now)) {
      continue;
    }
    await processDueAbo(
      record,
      deps,
      summary,
      entities,
      byId,
      filterConfig,
      now,
      buildInstant,
    );
  }

  return summary;
}

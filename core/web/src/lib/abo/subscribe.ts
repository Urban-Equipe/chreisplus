import { isHoneypotFilled } from "../meldung/honeypot";
import { hashIp, type RateLimitStore } from "../meldung/rate-limit";

import {
  type AboMailSender,
  renderConfirmationMail,
  renderManagementMail,
} from "./mail";
import type { MailBrand } from "./mail-brand";
import { aboAbsoluteUrl } from "./paths";
import { nextDueAfter } from "./schedule";
import {
  ABO_CONFIRM_TTL_MS,
  type AboKeyRing,
  signAboToken,
  verifyAboToken,
} from "./token";
import type { AboClient, AboFrequenz, AboRecord } from "./types";
import {
  type SubscribeInput,
  type SubscribeValidationConfig,
  validateSubscribeForm,
} from "./validate";

export type GenericSubmitResult = { kind: "generic-success" };

export type ConfirmInspectionResult =
  | { kind: "valid"; scope: string; cadence: string; token: string }
  | { kind: "invalid" };

export type ConfirmResult =
  | { kind: "confirmed"; scope: string; cadence: string }
  | { kind: "already-confirmed"; scope: string; cadence: string }
  | { kind: "invalid" };

export type SubscribeDeps = {
  pb: AboClient;
  mail: AboMailSender;
  keys: AboKeyRing;
  rateLimit: RateLimitStore;
  rateLimitSalt: string;
  now: () => Date;
  publicOrigin: string;
  base: string;
  smtpFrom: string;
  validationConfig: SubscribeValidationConfig;
  resolveScope: (filterPath: string) => string;
  mailBrand?: MailBrand;
};

export type ConfirmDeps = {
  pb: AboClient;
  keys: AboKeyRing;
  now: () => Date;
  resolveScope: (filterPath: string) => string;
  cadenceLabel: (frequenz: AboFrequenz) => string;
};

const GENERIC_SUCCESS: GenericSubmitResult = { kind: "generic-success" };

function confirmExpiry(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + ABO_CONFIRM_TTL_MS);
}

export function cadenceLabel(frequenz: AboFrequenz): string {
  return frequenz === "woechentlich" ? "wöchentlich" : "monatlich";
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /PocketBase request failed with status 400/.test(error.message)
  );
}

function isMissingRecordError(error: unknown): boolean {
  return (
    error instanceof Error &&
    /PocketBase request failed with status 404/.test(error.message)
  );
}

function buildConfirmUrl(deps: SubscribeDeps, token: string): string {
  return aboAbsoluteUrl(
    deps.publicOrigin,
    deps.base,
    `/de/abo/bestaetigen/?token=${encodeURIComponent(token)}`,
  );
}

function buildManageUrl(deps: SubscribeDeps, token: string): string {
  return aboAbsoluteUrl(
    deps.publicOrigin,
    deps.base,
    `/de/abo/verwalten/?token=${encodeURIComponent(token)}`,
  );
}

function confirmationMessageId(aboId: string): string {
  return `<abo-confirm-${aboId}@chreisplus.local>`;
}

function managementMessageId(aboId: string): string {
  return `<abo-manage-${aboId}@chreisplus.local>`;
}

async function sendConfirmationMail(
  deps: SubscribeDeps,
  record: AboRecord,
): Promise<void> {
  const issuedAt = deps.now();
  const token = signAboToken(
    {
      aboId: record.id,
      purpose: "confirm",
      issuedAt,
      expiresAt: confirmExpiry(issuedAt),
    },
    deps.keys,
  );
  const rendered = renderConfirmationMail({
    scope: deps.resolveScope(record.filterPath),
    cadence: cadenceLabel(record.frequenz),
    confirmUrl: buildConfirmUrl(deps, token),
    brand: deps.mailBrand,
  });
  await deps.mail.send({
    from: deps.smtpFrom,
    to: record.email,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    attachments: rendered.attachments,
    messageId: confirmationMessageId(record.id),
  });
}

async function sendManagementMail(
  deps: SubscribeDeps,
  record: AboRecord,
): Promise<void> {
  const issuedAt = deps.now();
  const token = signAboToken(
    {
      aboId: record.id,
      purpose: "manage",
      issuedAt,
    },
    deps.keys,
  );
  const rendered = renderManagementMail({
    scope: deps.resolveScope(record.filterPath),
    manageUrl: buildManageUrl(deps, token),
    brand: deps.mailBrand,
  });
  await deps.mail.send({
    from: deps.smtpFrom,
    to: record.email,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    attachments: rendered.attachments,
    messageId: managementMessageId(record.id),
  });
}

async function resendForExisting(
  deps: SubscribeDeps,
  record: AboRecord,
): Promise<void> {
  if (record.bestaetigtAm === null) {
    await sendConfirmationMail(deps, record);
  } else {
    await sendManagementMail(deps, record);
  }
}

async function createPending(
  deps: SubscribeDeps,
  input: SubscribeInput,
): Promise<AboRecord> {
  return deps.pb.create({
    email: input.email,
    filterPath: input.filterPath,
    filterVersion: input.filterVersion,
    frequenz: input.frequenz,
    bestaetigtAm: null,
  });
}

async function resolveExactAfterRace(
  deps: SubscribeDeps,
  input: SubscribeInput,
): Promise<AboRecord | null> {
  return deps.pb.findExact({
    email: input.email,
    filterVersion: input.filterVersion,
    filterPath: input.filterPath,
    frequenz: input.frequenz,
  });
}

export async function handleSubscribe(
  input: { fields: Record<string, string>; ip: string },
  deps: SubscribeDeps,
): Promise<GenericSubmitResult> {
  if (isHoneypotFilled(input.fields)) {
    return GENERIC_SUCCESS;
  }

  const nowMs = deps.now().getTime();
  const rateLimitKey = hashIp(input.ip, deps.rateLimitSalt);
  if (!deps.rateLimit.hit(rateLimitKey, nowMs)) {
    return GENERIC_SUCCESS;
  }

  const validated = validateSubscribeForm(input.fields, deps.validationConfig);
  if (!validated.ok) {
    return GENERIC_SUCCESS;
  }

  const subscribeInput = validated.value;
  let record =
    (await deps.pb.findExact({
      email: subscribeInput.email,
      filterVersion: subscribeInput.filterVersion,
      filterPath: subscribeInput.filterPath,
      frequenz: subscribeInput.frequenz,
    })) ?? null;

  if (record === null) {
    try {
      record = await createPending(deps, subscribeInput);
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
      record = await resolveExactAfterRace(deps, subscribeInput);
      if (record === null) {
        throw error;
      }
    }
  }

  try {
    await resendForExisting(deps, record);
  } catch {
    // Confirmation-mail failure retains pending state; browser stays generic.
  }

  return GENERIC_SUCCESS;
}

async function loadConfirmedRecord(
  deps: ConfirmDeps,
  aboId: string,
): Promise<AboRecord | null> {
  try {
    return await deps.pb.get(aboId);
  } catch (error) {
    if (isMissingRecordError(error)) {
      return null;
    }
    throw error;
  }
}

function resultForRecord(
  deps: ConfirmDeps,
  record: AboRecord,
  kind: "confirmed" | "already-confirmed",
): ConfirmResult {
  return {
    kind,
    scope: deps.resolveScope(record.filterPath),
    cadence: deps.cadenceLabel(record.frequenz),
  };
}

async function deleteReplacedAbo(
  deps: ConfirmDeps,
  oldAboId: string | null,
): Promise<void> {
  if (oldAboId === null || oldAboId === "") {
    return;
  }
  try {
    await deps.pb.delete(oldAboId);
  } catch (error) {
    if (!isMissingRecordError(error)) {
      throw error;
    }
  }
}

export async function inspectConfirmation(
  token: string,
  deps: ConfirmDeps,
): Promise<ConfirmInspectionResult> {
  const now = deps.now();
  const verified = verifyAboToken(token, "confirm", deps.keys, now);
  if (!verified.ok) {
    return { kind: "invalid" };
  }

  const record = await loadConfirmedRecord(deps, verified.payload.aboId);
  if (record === null) {
    return { kind: "invalid" };
  }

  return {
    kind: "valid",
    scope: deps.resolveScope(record.filterPath),
    cadence: deps.cadenceLabel(record.frequenz),
    token,
  };
}

export async function confirmAbo(
  token: string,
  deps: ConfirmDeps,
): Promise<ConfirmResult> {
  const now = deps.now();
  const verified = verifyAboToken(token, "confirm", deps.keys, now);
  if (!verified.ok) {
    return { kind: "invalid" };
  }

  const record = await loadConfirmedRecord(deps, verified.payload.aboId);
  if (record === null) {
    return { kind: "invalid" };
  }

  const nowIso = now.toISOString();
  const activation = await deps.pb.confirm(record.id, {
    bestaetigtAm: nowIso,
    letztePruefungAm: nowIso,
    naechsterLaufAm: nextDueAfter(now, record.frequenz).toISOString(),
  });

  await deleteReplacedAbo(deps, activation.ersetztAboId);

  return resultForRecord(
    deps,
    record,
    activation.activated ? "confirmed" : "already-confirmed",
  );
}

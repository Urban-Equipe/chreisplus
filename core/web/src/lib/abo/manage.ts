import {
  type AboMailSender,
  renderConfirmationMail,
  renderManagementMail,
} from "./mail";
import { aboAbsoluteUrl } from "./paths";
import { nextDueAfter } from "./schedule";
import {
  ABO_CONFIRM_TTL_MS,
  type AboKeyRing,
  signAboToken,
  verifyAboToken,
} from "./token";
import type { AboClient, AboFrequenz, AboRecord } from "./types";
import { MAX_SUBSCRIBE_EMAIL_LENGTH } from "./validate";

export type ManageDeps = {
  pb: AboClient;
  mail: AboMailSender;
  keys: AboKeyRing;
  now: () => Date;
  publicOrigin: string;
  base: string;
  smtpFrom: string;
  resolveScope: (filterPath: string) => string;
  cadenceLabel: (frequenz: AboFrequenz) => string;
};

export type ManageInspectionResult =
  | {
      kind: "valid";
      scope: string;
      cadence: string;
      email: string;
      token: string;
      unsubscribeToken: string;
    }
  | { kind: "invalid" };

export type ChangeFrequencyResult =
  | { kind: "updated"; scope: string; cadence: string; email: string }
  | { kind: "collision" }
  | { kind: "invalid" };

export type EmailReplacementResult =
  | { kind: "started"; scope: string; cadence: string; email: string }
  | { kind: "duplicate-resent"; scope: string; cadence: string; email: string }
  | { kind: "invalid" };

export type UnsubscribeInspectionResult =
  | { kind: "valid"; scope: string; cadence: string; token: string }
  | { kind: "invalid" };

export type DeleteAboResult = { kind: "deleted" } | { kind: "invalid" };

const FREQUENZEN = new Set<AboFrequenz>(["woechentlich", "monatlich"]);

function confirmExpiry(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + ABO_CONFIRM_TTL_MS);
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

function buildConfirmUrl(deps: ManageDeps, token: string): string {
  return aboAbsoluteUrl(
    deps.publicOrigin,
    deps.base,
    `/de/abo/bestaetigen/?token=${encodeURIComponent(token)}`,
  );
}

function buildManageUrl(deps: ManageDeps, token: string): string {
  return aboAbsoluteUrl(
    deps.publicOrigin,
    deps.base,
    `/de/abo/verwalten/?token=${encodeURIComponent(token)}`,
  );
}

function buildUnsubscribeUrl(
  deps: Pick<ManageDeps, "publicOrigin" | "base">,
  token: string,
): string {
  return aboAbsoluteUrl(
    deps.publicOrigin,
    deps.base,
    `/de/abo/beenden/?token=${encodeURIComponent(token)}`,
  );
}

function confirmationMessageId(aboId: string): string {
  return `<abo-confirm-${aboId}@chreisplus.local>`;
}

function managementMessageId(aboId: string): string {
  return `<abo-manage-${aboId}@chreisplus.local>`;
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function normalizeEmail(email: string): string | null {
  const normalized = email.trim().toLowerCase();
  if (
    normalized === "" ||
    normalized.length > MAX_SUBSCRIBE_EMAIL_LENGTH ||
    !isEmail(normalized)
  ) {
    return null;
  }
  return normalized;
}

function manageViewForRecord(
  deps: ManageDeps,
  record: AboRecord,
  token: string,
): ManageInspectionResult {
  const issuedAt = deps.now();
  const unsubscribeToken = signAboToken(
    { aboId: record.id, purpose: "unsubscribe", issuedAt },
    deps.keys,
  );
  return {
    kind: "valid",
    scope: deps.resolveScope(record.filterPath),
    cadence: deps.cadenceLabel(record.frequenz),
    email: record.email,
    token,
    unsubscribeToken,
  };
}

function unsubscribeViewForRecord(
  deps: ManageDeps,
  record: AboRecord,
  token: string,
): UnsubscribeInspectionResult {
  return {
    kind: "valid",
    scope: deps.resolveScope(record.filterPath),
    cadence: deps.cadenceLabel(record.frequenz),
    token,
  };
}

function updatedViewForRecord(
  deps: ManageDeps,
  record: AboRecord,
): { scope: string; cadence: string; email: string } {
  return {
    scope: deps.resolveScope(record.filterPath),
    cadence: deps.cadenceLabel(record.frequenz),
    email: record.email,
  };
}

async function loadRecord(
  deps: ManageDeps,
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

async function sendConfirmationMail(
  deps: ManageDeps,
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
    cadence: deps.cadenceLabel(record.frequenz),
    confirmUrl: buildConfirmUrl(deps, token),
  });
  await deps.mail.send({
    from: deps.smtpFrom,
    to: record.email,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    messageId: confirmationMessageId(record.id),
  });
}

async function sendManagementMail(
  deps: ManageDeps,
  record: AboRecord,
): Promise<void> {
  const issuedAt = deps.now();
  const token = signAboToken(
    { aboId: record.id, purpose: "manage", issuedAt },
    deps.keys,
  );
  const rendered = renderManagementMail({
    scope: deps.resolveScope(record.filterPath),
    manageUrl: buildManageUrl(deps, token),
  });
  await deps.mail.send({
    from: deps.smtpFrom,
    to: record.email,
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
    messageId: managementMessageId(record.id),
  });
}

async function resendForExactDuplicate(
  deps: ManageDeps,
  record: AboRecord,
): Promise<void> {
  if (record.bestaetigtAm === null) {
    await sendConfirmationMail(deps, record);
  } else {
    await sendManagementMail(deps, record);
  }
}

export async function inspectManagedAbo(
  token: string,
  deps: ManageDeps,
): Promise<ManageInspectionResult> {
  const verified = verifyAboToken(token, "manage", deps.keys, deps.now());
  if (!verified.ok) {
    return { kind: "invalid" };
  }

  const record = await loadRecord(deps, verified.payload.aboId);
  if (record === null) {
    return { kind: "invalid" };
  }

  return manageViewForRecord(deps, record, token);
}

export async function changeFrequency(
  token: string,
  frequency: string,
  deps: ManageDeps,
): Promise<ChangeFrequencyResult> {
  if (!FREQUENZEN.has(frequency as AboFrequenz)) {
    return { kind: "invalid" };
  }
  const frequenz = frequency as AboFrequenz;

  const verified = verifyAboToken(token, "manage", deps.keys, deps.now());
  if (!verified.ok) {
    return { kind: "invalid" };
  }

  const record = await loadRecord(deps, verified.payload.aboId);
  if (record === null) {
    return { kind: "invalid" };
  }

  if (record.frequenz === frequenz) {
    return {
      kind: "updated",
      ...updatedViewForRecord(deps, record),
    };
  }

  const collision = await deps.pb.findExact({
    email: record.email,
    filterVersion: record.filterVersion,
    filterPath: record.filterPath,
    frequenz,
  });
  if (collision !== null && collision.id !== record.id) {
    return { kind: "collision" };
  }

  try {
    const updated = await deps.pb.patch(record.id, {
      frequenz,
      naechsterLaufAm: nextDueAfter(deps.now(), frequenz).toISOString(),
    });
    return {
      kind: "updated",
      ...updatedViewForRecord(deps, updated),
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const occupied = await deps.pb.findExact({
        email: record.email,
        filterVersion: record.filterVersion,
        filterPath: record.filterPath,
        frequenz,
      });
      if (occupied !== null && occupied.id !== record.id) {
        return { kind: "collision" };
      }
    }
    throw error;
  }
}

export async function startEmailReplacement(
  token: string,
  email: string,
  deps: ManageDeps,
): Promise<EmailReplacementResult> {
  const normalizedEmail = normalizeEmail(email);
  if (normalizedEmail === null) {
    return { kind: "invalid" };
  }

  const verified = verifyAboToken(token, "manage", deps.keys, deps.now());
  if (!verified.ok) {
    return { kind: "invalid" };
  }

  const record = await loadRecord(deps, verified.payload.aboId);
  if (record === null) {
    return { kind: "invalid" };
  }

  const exactKey = {
    email: normalizedEmail,
    filterVersion: record.filterVersion,
    filterPath: record.filterPath,
    frequenz: record.frequenz,
  };

  let duplicate = await deps.pb.findExact(exactKey);
  if (duplicate !== null && duplicate.id !== record.id) {
    try {
      await resendForExactDuplicate(deps, duplicate);
    } catch {
      // Mail failure leaves existing state unchanged.
    }
    return {
      kind: "duplicate-resent",
      scope: deps.resolveScope(record.filterPath),
      cadence: deps.cadenceLabel(record.frequenz),
      email: normalizedEmail,
    };
  }

  try {
    duplicate = await deps.pb.create({
      email: normalizedEmail,
      filterPath: record.filterPath,
      filterVersion: record.filterVersion,
      frequenz: record.frequenz,
      bestaetigtAm: null,
      ersetztAboId: record.id,
    });
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
    duplicate = await deps.pb.findExact(exactKey);
    if (duplicate === null) {
      throw error;
    }
    try {
      await resendForExactDuplicate(deps, duplicate);
    } catch {
      // Mail failure leaves existing state unchanged.
    }
    return {
      kind: "duplicate-resent",
      scope: deps.resolveScope(record.filterPath),
      cadence: deps.cadenceLabel(record.frequenz),
      email: normalizedEmail,
    };
  }

  try {
    await sendConfirmationMail(deps, duplicate);
  } catch {
    // Confirmation-mail failure retains pending replacement row.
  }

  return {
    kind: "started",
    scope: deps.resolveScope(record.filterPath),
    cadence: deps.cadenceLabel(record.frequenz),
    email: normalizedEmail,
  };
}

export async function inspectUnsubscribe(
  token: string,
  deps: ManageDeps,
): Promise<UnsubscribeInspectionResult> {
  const verified = verifyAboToken(token, "unsubscribe", deps.keys, deps.now());
  if (!verified.ok) {
    return { kind: "invalid" };
  }

  const record = await loadRecord(deps, verified.payload.aboId);
  if (record === null) {
    return { kind: "invalid" };
  }

  return unsubscribeViewForRecord(deps, record, token);
}

export async function deleteAbo(
  token: string,
  deps: ManageDeps,
): Promise<DeleteAboResult> {
  const verified = verifyAboToken(token, "unsubscribe", deps.keys, deps.now());
  if (!verified.ok) {
    return { kind: "invalid" };
  }

  try {
    await deps.pb.delete(verified.payload.aboId);
  } catch (error) {
    if (isMissingRecordError(error)) {
      return { kind: "deleted" };
    }
    throw error;
  }

  return { kind: "deleted" };
}

export function buildSignedUnsubscribeUrl(
  deps: Pick<ManageDeps, "keys" | "now" | "publicOrigin" | "base">,
  aboId: string,
): string {
  const token = signAboToken(
    { aboId, purpose: "unsubscribe", issuedAt: deps.now() },
    deps.keys,
  );
  return buildUnsubscribeUrl(deps, token);
}

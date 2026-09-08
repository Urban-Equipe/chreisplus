import { type ParsedMail, simpleParser } from "mailparser";

import type { AboBounceConfig } from "./env";
import type { AboKeyRing } from "./token";
import { verifyAboToken } from "./token";
import type { AboBounceApplyResult, AboBounceResetResult } from "./types";

async function parseMail(raw: Buffer): Promise<ParsedMail> {
  return (
    simpleParser as (input: Buffer, options?: object) => Promise<ParsedMail>
  )(raw, { keepDeliveryStatus: true });
}

export const BOUNCE_GRACE_MS = 4 * 24 * 60 * 60 * 1000;

export type DsnClassification =
  | { kind: "hard"; status: string }
  | { kind: "ignore" }
  | { kind: "quarantine" };

export type BounceMessage = {
  raw: Buffer;
};

export type ProcessBounceDeps = {
  bounce: AboBounceConfig;
  keys: AboKeyRing;
  now: () => Date;
  pb: {
    applyHardBounce(
      id: string,
      deliveryKey: string,
    ): Promise<AboBounceApplyResult>;
    resetGraceStreak(id: string, nowIso: string): Promise<AboBounceResetResult>;
  };
};

export type BounceResult = {
  outcome: "ignored" | "quarantined" | "processed";
  disposition: "delete" | "quarantine";
  action?: "incremented" | "duplicate" | "deleted_abo" | "rejected";
};

export type EnvelopeTokenResult = string | null | { kind: "conflict" };

const HARD_STATUS = /^5\.\d+\.\d+$/;
const SOFT_STATUS = /^4\.\d+\.\d+$/;
const SUCCESS_STATUS = /^2\.\d+\.\d+$/;

const RECIPIENT_RESULT_FIELDS = new Set([
  "final-recipient",
  "original-recipient",
  "action",
  "status",
  "diagnostic-code",
  "remote-mta",
  "last-attempt-date",
  "will-retry-until",
  "final-log-id",
]);

const PER_RECIPIENT_OPTIONAL = new Set([
  "original-recipient",
  "remote-mta",
  "diagnostic-code",
  "last-attempt-date",
  "will-retry-until",
  "final-log-id",
]);

const KNOWN_ACTIONS = new Set([
  "failed",
  "delayed",
  "delivered",
  "expanded",
  "relayed",
]);

const HEADER_NAME = /^[\x21-\x39\x3b-\x7e]+$/;

type ParsedHeaderBlock = Map<string, string[]>;

function isValidHeaderName(name: string): boolean {
  return name.length > 0 && HEADER_NAME.test(name);
}

function isValidTypeValue(raw: string): boolean {
  const match = /^(\S+)\s*;\s*(.+)$/.exec(raw.trim());
  if (match === null) {
    return false;
  }
  const type = match[1].trim();
  const value = match[2].trim();
  return type.length > 0 && value.length > 0;
}

function parseExactStatus(raw: string): string | null {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (HARD_STATUS.test(lower)) {
    return lower;
  }
  if (SOFT_STATUS.test(lower)) {
    return lower;
  }
  if (SUCCESS_STATUS.test(lower)) {
    return lower;
  }
  return null;
}

function parseExactAction(raw: string): string | null {
  const action = raw.trim().toLowerCase();
  return KNOWN_ACTIONS.has(action) ? action : null;
}

function validatePerMessageBlock(fields: ParsedHeaderBlock): boolean {
  if (!fields.has("reporting-mta")) {
    return false;
  }

  for (const [name, values] of fields.entries()) {
    if (values.length !== 1) {
      return false;
    }
    if (name === "reporting-mta") {
      if (!isValidTypeValue(values[0])) {
        return false;
      }
      continue;
    }
    if (RECIPIENT_RESULT_FIELDS.has(name)) {
      return false;
    }
    if (!isValidHeaderName(name)) {
      return false;
    }
  }

  return true;
}

function validatePerRecipientBlock(fields: ParsedHeaderBlock): boolean {
  for (const required of ["final-recipient", "action", "status"] as const) {
    if (!fields.has(required) || fields.get(required)?.length !== 1) {
      return false;
    }
  }

  for (const [name, values] of fields.entries()) {
    if (values.length !== 1) {
      return false;
    }

    if (name === "reporting-mta") {
      return false;
    }

    if (
      !PER_RECIPIENT_OPTIONAL.has(name) &&
      name !== "final-recipient" &&
      name !== "action" &&
      name !== "status" &&
      !isValidHeaderName(name)
    ) {
      return false;
    }
  }

  const finalRecipient = fields.get("final-recipient")?.[0] ?? "";
  if (!isValidTypeValue(finalRecipient)) {
    return false;
  }

  const action = parseExactAction(fields.get("action")?.[0] ?? "");
  if (action === null) {
    return false;
  }

  const status = parseExactStatus(fields.get("status")?.[0] ?? "");
  if (status === null) {
    return false;
  }

  if (fields.has("remote-mta")) {
    const remoteMta = fields.get("remote-mta")?.[0] ?? "";
    if (!isValidTypeValue(remoteMta)) {
      return false;
    }
  }

  if (fields.has("original-recipient")) {
    const original = fields.get("original-recipient")?.[0] ?? "";
    if (!isValidTypeValue(original)) {
      return false;
    }
  }

  return true;
}

function unfoldHeaderBlock(body: string): string {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const unfolded: string[] = [];

  for (const line of lines) {
    if (
      (line.startsWith(" ") || line.startsWith("\t")) &&
      unfolded.length > 0
    ) {
      unfolded[unfolded.length - 1] =
        `${unfolded[unfolded.length - 1] ?? ""} ${line.trim()}`;
      continue;
    }
    unfolded.push(line);
  }

  return unfolded.join("\n");
}

function parseHeaderBlock(block: string): ParsedHeaderBlock | null {
  const fields = new Map<string, string[]>();

  for (const line of block.split("\n")) {
    if (line.trim() === "") {
      continue;
    }
    const match = /^([^:]+):\s*(.*)$/.exec(line);
    if (!match) {
      return null;
    }
    const name = match[1].trim().toLowerCase();
    const value = match[2].trim();
    const existing = fields.get(name) ?? [];
    existing.push(value);
    fields.set(name, existing);
  }

  return fields;
}

function hasRecipientResultFields(fields: ParsedHeaderBlock): boolean {
  for (const name of fields.keys()) {
    if (RECIPIENT_RESULT_FIELDS.has(name)) {
      return true;
    }
  }
  return false;
}

function readContentType(
  parsed: ParsedMail,
): { mime: string; params: Record<string, string> } | null {
  const header = parsed.headers.get("content-type");
  if (typeof header === "string") {
    const [mime, ...rest] = header.split(";");
    const params: Record<string, string> = {};
    for (const part of rest) {
      const [key, value] = part.split("=");
      if (key && value) {
        params[key.trim().toLowerCase()] = value.trim().replace(/^"|"$/g, "");
      }
    }
    return { mime: mime.trim().toLowerCase(), params };
  }

  if (
    typeof header === "object" &&
    header !== null &&
    "value" in header &&
    typeof (header as { value?: unknown }).value === "string"
  ) {
    const typed = header as {
      value: string;
      params?: Record<string, string>;
    };
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(typed.params ?? {})) {
      params[key.toLowerCase()] = String(value).replace(/^"|"$/g, "");
    }
    return { mime: typed.value.trim().toLowerCase(), params };
  }

  return null;
}

function isValidReportContainer(parsed: ParsedMail): boolean {
  const contentType = readContentType(parsed);
  if (contentType === null) {
    return false;
  }
  if (contentType.mime !== "multipart/report") {
    return false;
  }
  return contentType.params["report-type"]?.toLowerCase() === "delivery-status";
}

function findDeliveryStatusParts(
  attachments: Array<{ contentType?: string; content?: Buffer | false }>,
): Buffer[] {
  const parts: Buffer[] = [];
  for (const attachment of attachments) {
    const contentType = attachment.contentType?.toLowerCase() ?? "";
    if (
      contentType.startsWith("message/delivery-status") &&
      attachment.content
    ) {
      parts.push(
        Buffer.isBuffer(attachment.content)
          ? attachment.content
          : Buffer.from(attachment.content),
      );
    }
  }
  return parts;
}

function parseStrictDeliveryStatus(body: Buffer): DsnClassification {
  const unfolded = unfoldHeaderBlock(body.toString("ascii"));
  const blocks = unfolded
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0);

  let perMessageCount = 0;
  let perRecipientCount = 0;
  let recipientFields: ParsedHeaderBlock | null = null;

  for (const block of blocks) {
    const fields = parseHeaderBlock(block);
    if (fields === null) {
      return { kind: "quarantine" };
    }

    const hasReportingMta = fields.has("reporting-mta");
    const hasRecipientFields = hasRecipientResultFields(fields);

    if (hasReportingMta && !hasRecipientFields) {
      if (!validatePerMessageBlock(fields)) {
        return { kind: "quarantine" };
      }
      perMessageCount += 1;
      continue;
    }

    if (hasRecipientFields) {
      if (!validatePerRecipientBlock(fields)) {
        return { kind: "quarantine" };
      }
      perRecipientCount += 1;
      recipientFields = fields;
    }
  }

  if (
    perMessageCount !== 1 ||
    perRecipientCount !== 1 ||
    recipientFields === null
  ) {
    return { kind: "quarantine" };
  }

  const action = parseExactAction(recipientFields.get("action")?.[0] ?? "");
  const status = parseExactStatus(recipientFields.get("status")?.[0] ?? "");
  if (action === null || status === null) {
    return { kind: "quarantine" };
  }

  if (action === "failed" && HARD_STATUS.test(status)) {
    return { kind: "hard", status };
  }

  if (
    action === "delayed" ||
    SOFT_STATUS.test(status) ||
    SUCCESS_STATUS.test(status) ||
    action === "delivered" ||
    action === "expanded" ||
    action === "relayed"
  ) {
    return { kind: "ignore" };
  }

  return { kind: "quarantine" };
}

export async function classifyDeliveryStatus(
  raw: Buffer,
): Promise<DsnClassification> {
  const parsed = await parseMail(raw);
  if (!isValidReportContainer(parsed)) {
    return { kind: "quarantine" };
  }

  const deliveryStatusParts = findDeliveryStatusParts(parsed.attachments ?? []);
  if (deliveryStatusParts.length !== 1) {
    return { kind: "quarantine" };
  }

  return parseStrictDeliveryStatus(deliveryStatusParts[0]);
}

export function extractBounceToken(
  address: string,
  bounce: AboBounceConfig,
): string | null {
  const at = address.lastIndexOf("@");
  if (at <= 0) {
    return null;
  }

  const local = address.slice(0, at);
  const domain = address.slice(at + 1).toLowerCase();
  if (domain !== bounce.domain) {
    return null;
  }

  const prefix = `${bounce.local}+`;
  if (!local.startsWith(prefix) || local.length <= prefix.length) {
    return null;
  }

  return local.slice(prefix.length);
}

function collectHeaderAddresses(value: unknown): string[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (typeof value === "string") {
    return [value];
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry) => collectHeaderAddresses(entry));
  }

  if (typeof value === "object") {
    if (
      "address" in value &&
      typeof (value as { address?: unknown }).address === "string"
    ) {
      return [(value as { address: string }).address];
    }

    if (
      "value" in value &&
      Array.isArray((value as { value?: unknown }).value)
    ) {
      return collectHeaderAddresses((value as { value: unknown[] }).value);
    }
  }

  return [];
}

function collectEnvelopeAddresses(parsed: ParsedMail): string[] {
  return [
    ...collectHeaderAddresses(parsed.headers.get("delivered-to")),
    ...collectHeaderAddresses(parsed.headers.get("x-original-to")),
    ...collectHeaderAddresses(parsed.headers.get("envelope-to")),
  ];
}

export async function extractEnvelopeBounceToken(
  raw: Buffer,
  bounce: AboBounceConfig,
): Promise<EnvelopeTokenResult> {
  const parsed = await parseMail(raw);
  const tokens = new Set<string>();

  for (const address of collectEnvelopeAddresses(parsed)) {
    const token = extractBounceToken(address, bounce);
    if (token !== null) {
      tokens.add(token);
    }
  }

  if (tokens.size === 0) {
    return null;
  }
  if (tokens.size > 1) {
    return { kind: "conflict" };
  }
  return [...tokens][0];
}

export async function resetBounceStreakIfGraceElapsed(
  aboId: string,
  now: Date,
  deps: Pick<ProcessBounceDeps, "pb">,
): Promise<AboBounceResetResult> {
  return deps.pb.resetGraceStreak(aboId, now.toISOString());
}

export async function processBounceMessage(
  message: BounceMessage,
  deps: ProcessBounceDeps,
): Promise<BounceResult> {
  const classification = await classifyDeliveryStatus(message.raw);

  if (classification.kind === "ignore") {
    return { outcome: "ignored", disposition: "delete" };
  }

  if (classification.kind === "quarantine") {
    return { outcome: "quarantined", disposition: "quarantine" };
  }

  const tokenResult = await extractEnvelopeBounceToken(
    message.raw,
    deps.bounce,
  );
  if (
    tokenResult === null ||
    (typeof tokenResult === "object" && tokenResult.kind === "conflict")
  ) {
    return {
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    };
  }

  const verified = verifyAboToken(tokenResult, "bounce", deps.keys, deps.now());
  if (!verified.ok) {
    return {
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    };
  }

  const deliveryKey = verified.payload.deliveryKey;
  if (deliveryKey === null) {
    return {
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    };
  }

  const applied = await deps.pb.applyHardBounce(
    verified.payload.aboId,
    deliveryKey,
  );

  if (applied.action === "rejected") {
    return {
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    };
  }

  return {
    outcome: "processed",
    disposition: "delete",
    action: applied.action,
  };
}

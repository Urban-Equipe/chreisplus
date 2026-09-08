import { type ParsedMail, simpleParser } from "mailparser";

import type { AboBounceConfig } from "./env";
import type { AboKeyRing } from "./token";
import { verifyAboToken } from "./token";
import type { AboPatch, AboRecord } from "./types";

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
    get(id: string): Promise<AboRecord | null>;
    patch(id: string, patch: AboPatch): Promise<void>;
    delete(id: string): Promise<void>;
  };
};

export type BounceResult = {
  outcome: "ignored" | "quarantined" | "processed";
  disposition: "delete" | "quarantine";
  action?: "incremented" | "duplicate" | "deleted_abo" | "rejected";
};

type RecipientBlock = {
  action: string | null;
  status: string | null;
};

const HARD_STATUS = /^5\.\d+\.\d+$/;

function unfoldDeliveryStatus(body: string): string {
  const lines = body.replace(/\r\n/g, "\n").split("\n");
  const unfolded: string[] = [];

  for (const line of lines) {
    if (
      (line.startsWith(" ") || line.startsWith("\t")) &&
      unfolded.length > 0
    ) {
      unfolded[unfolded.length - 1] += line.slice(1);
      continue;
    }
    unfolded.push(line);
  }

  return unfolded.join("\n");
}

function parseRecipientBlocks(body: string): RecipientBlock[] {
  const normalized = unfoldDeliveryStatus(body);
  const blocks = normalized
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0);

  return blocks.map((block) => {
    let action: string | null = null;
    let status: string | null = null;

    for (const line of block.split("\n")) {
      const match = /^([^:]+):\s*(.+)$/.exec(line);
      if (!match) {
        continue;
      }
      const name = match[1].trim().toLowerCase();
      const value = match[2].trim();
      if (name === "action") {
        action = value.toLowerCase();
      }
      if (name === "status") {
        status = value.split(/\s+/)[0]?.toLowerCase() ?? null;
      }
    }

    return { action, status };
  });
}

function classifyRecipientBlocks(blocks: RecipientBlock[]): DsnClassification {
  if (blocks.length === 0) {
    return { kind: "quarantine" };
  }

  const hardBlocks = blocks.filter(
    (block) =>
      block.action === "failed" &&
      block.status !== null &&
      HARD_STATUS.test(block.status),
  );
  const ignoreBlocks = blocks.filter((block) => {
    if (block.action === "delayed") {
      return true;
    }
    if (block.status === null) {
      return false;
    }
    if (/^2\.\d+\.\d+$/.test(block.status)) {
      return true;
    }
    if (/^4\.\d+\.\d+$/.test(block.status)) {
      return true;
    }
    return false;
  });
  const ambiguousBlocks = blocks.filter((block) => {
    if (hardBlocks.includes(block) || ignoreBlocks.includes(block)) {
      return false;
    }
    if (block.action === "failed") {
      return true;
    }
    return block.action !== null || block.status !== null;
  });

  if (hardBlocks.length === 1 && ambiguousBlocks.length === 0) {
    return { kind: "hard", status: hardBlocks[0].status as string };
  }

  if (hardBlocks.length > 1) {
    return { kind: "quarantine" };
  }

  if (ambiguousBlocks.length > 0) {
    return { kind: "quarantine" };
  }

  if (ignoreBlocks.length > 0 && hardBlocks.length === 0) {
    return { kind: "ignore" };
  }

  return { kind: "quarantine" };
}

function findDeliveryStatusPart(
  attachments: Array<{ contentType?: string; content?: Buffer | false }>,
): Buffer | null {
  for (const attachment of attachments) {
    const contentType = attachment.contentType?.toLowerCase() ?? "";
    if (
      contentType.startsWith("message/delivery-status") &&
      attachment.content
    ) {
      return Buffer.isBuffer(attachment.content)
        ? attachment.content
        : Buffer.from(attachment.content);
    }
  }
  return null;
}

export async function classifyDeliveryStatus(
  raw: Buffer,
): Promise<DsnClassification> {
  const parsed = await parseMail(raw);
  const deliveryStatus = findDeliveryStatusPart(parsed.attachments ?? []);

  if (deliveryStatus === null) {
    return { kind: "quarantine" };
  }

  const blocks = parseRecipientBlocks(deliveryStatus.toString("ascii"));
  return classifyRecipientBlocks(blocks);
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

function collectAddresses(value: unknown): string[] {
  if (value === undefined || value === null) {
    return [];
  }

  if (Array.isArray(value)) {
    return value.flatMap((entry) => collectAddresses(entry));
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
      return collectAddresses((value as { value: unknown[] }).value);
    }
  }

  return [];
}

async function extractTokenFromMessage(
  raw: Buffer,
  bounce: AboBounceConfig,
): Promise<string | null> {
  const parsed = await parseMail(raw);
  const candidates = [
    ...collectAddresses(parsed.to),
    ...collectAddresses(parsed.headers.get("delivered-to")),
    ...collectAddresses(parsed.headers.get("envelope-to")),
    ...collectAddresses(parsed.headers.get("x-original-to")),
  ];

  for (const address of candidates) {
    const token = extractBounceToken(address, bounce);
    if (token !== null) {
      return token;
    }
  }

  return null;
}

export function resetBounceStreakIfGraceElapsed(
  record: AboRecord,
  now: Date,
): AboPatch | null {
  if (record.hardBounces === 0 || record.letzterVersandAm === null) {
    return null;
  }

  const sendAge = now.getTime() - new Date(record.letzterVersandAm).getTime();
  if (sendAge < BOUNCE_GRACE_MS) {
    return null;
  }

  if (record.letzterVersandSchluessel === record.letzterHardBounceSchluessel) {
    return null;
  }

  return { hardBounces: 0 };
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

  const token = await extractTokenFromMessage(message.raw, deps.bounce);
  if (token === null) {
    return {
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    };
  }

  const verified = verifyAboToken(token, "bounce", deps.keys, deps.now());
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

  const record = await deps.pb.get(verified.payload.aboId);
  if (record === null) {
    return {
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    };
  }

  if (deliveryKey !== record.letzterVersandSchluessel) {
    return {
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    };
  }

  if (deliveryKey === record.letzterHardBounceSchluessel) {
    return {
      outcome: "processed",
      disposition: "delete",
      action: "duplicate",
    };
  }

  const nextCount = record.hardBounces + 1;
  if (nextCount >= 3) {
    await deps.pb.delete(record.id);
    return {
      outcome: "processed",
      disposition: "delete",
      action: "deleted_abo",
    };
  }

  await deps.pb.patch(record.id, {
    hardBounces: nextCount,
    letzterHardBounceSchluessel: deliveryKey,
  });

  return {
    outcome: "processed",
    disposition: "delete",
    action: "incremented",
  };
}

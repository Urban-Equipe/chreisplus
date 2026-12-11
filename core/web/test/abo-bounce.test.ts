import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  BOUNCE_GRACE_MS,
  classifyDeliveryStatus,
  extractReturnedBounceToken,
  processBounceMessage,
  resetBounceStreakIfGraceElapsed,
} from "../src/lib/abo/bounce";
import { compactDeliveryKey, signBounceTag } from "../src/lib/abo/bounce-tag";
import {
  type ImapClient,
  type ImapMessage,
  ImapUidPlusRequiredError,
  pollBounceMailbox,
} from "../src/lib/abo/imap";
import { ABO_BOUNCE_TTL_MS, signAboToken } from "../src/lib/abo/token";
import type { AboBounceApplyResult } from "../src/lib/abo/types";

const FIXTURES = join(import.meta.dirname, "fixtures", "dsn");
const NOW = new Date("2026-09-08T10:00:00.000Z");
const KEYS = {
  current: { id: "k2", secret: "b".repeat(64) },
  previous: { id: "k1", secret: "a".repeat(64) },
};
const ABO_ID = "abcdefghijklmno";
const DELIVERY_KEY = compactDeliveryKey(
  ABO_ID,
  new Date("2026-09-01T10:00:00.000Z"),
  new Date("2026-09-08T07:00:00.000Z"),
);
const ABO_ID_B = "abcdefghijklmnp";
const OLD_DELIVERY_KEY = compactDeliveryKey(
  ABO_ID,
  new Date("2026-08-01T10:00:00.000Z"),
  new Date("2026-09-08T07:00:00.000Z"),
);

function readFixture(name: string): Buffer {
  return readFileSync(join(FIXTURES, name));
}

function bounceExpiry(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + ABO_BOUNCE_TTL_MS);
}

function signBounceToken(
  aboId: string,
  deliveryKey: string,
  issuedAt = NOW,
): string {
  return signBounceTag(
    {
      aboId,
      issuedAt,
      expiresAt: bounceExpiry(issuedAt),
      deliveryKey,
    },
    KEYS,
  );
}

function tokenizedFixture(
  token: string,
  returnedType = "message/rfc822",
): Buffer {
  const source = readFixture("final-with-token.eml")
    .toString("utf8")
    .replaceAll("{{BOUNCE_TAG}}", token)
    .replaceAll("{{RETURNED_TYPE}}", returnedType);
  return Buffer.from(source);
}

function makeDeps(
  overrides: {
    applyHardBounce?: (
      id: string,
      deliveryKey: string,
    ) => Promise<AboBounceApplyResult>;
    resetGraceStreak?: (
      id: string,
      nowIso: string,
    ) => Promise<{ reset: boolean }>;
    now?: Date;
  } = {},
) {
  return {
    keys: KEYS,
    now: () => overrides.now ?? NOW,
    pb: {
      applyHardBounce:
        overrides.applyHardBounce ??
        vi.fn().mockResolvedValue({ action: "incremented" as const }),
      resetGraceStreak:
        overrides.resetGraceStreak ??
        vi.fn().mockResolvedValue({ reset: true }),
    },
  };
}

describe("classifyDeliveryStatus", () => {
  it("classifies a strict RFC3464 hard failure", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("final-hard.eml")),
    ).resolves.toEqual({
      kind: "hard",
      status: "5.1.1",
    });
  });

  it("ignores soft temporary 4.x.x failures", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("soft-temporary.eml")),
    ).resolves.toEqual({ kind: "ignore" });
  });

  it("ignores delayed temporary reports", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("delayed.eml")),
    ).resolves.toEqual({ kind: "ignore" });
  });

  it("accepts mixed-case delivery-status headers", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("mixed-case.eml")),
    ).resolves.toEqual({
      kind: "hard",
      status: "5.2.2",
    });
  });

  it("accepts valid RFC header folding", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("valid-folding.eml")),
    ).resolves.toEqual({
      kind: "hard",
      status: "5.1.1",
    });
  });

  it("accepts optional recipient fields on a hard bounce", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("hard-with-optional-fields.eml")),
    ).resolves.toEqual({
      kind: "hard",
      status: "5.1.1",
    });
  });

  it("accepts mixed-case multipart/report and report-type parameters", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("mixed-case-report-type.eml")),
    ).resolves.toEqual({
      kind: "hard",
      status: "5.1.1",
    });
  });

  it("accepts syntactically valid extension fields", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("extension-fields.eml")),
    ).resolves.toEqual({
      kind: "hard",
      status: "5.1.1",
    });
  });

  it("quarantines empty Reporting-MTA type; value pairs", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("empty-reporting-mta.eml")),
    ).resolves.toEqual({ kind: "quarantine" });
  });

  it("quarantines malformed Final-Recipient values", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("malformed-final-recipient.eml")),
    ).resolves.toEqual({ kind: "quarantine" });
  });

  it("quarantines status values with trailing bytes", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("trailing-status.eml")),
    ).resolves.toEqual({ kind: "quarantine" });
  });

  it("quarantines non multipart/report containers", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("malformed-container.eml")),
    ).resolves.toEqual({ kind: "quarantine" });
  });

  it("quarantines duplicate recipient fields", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("duplicate-fields.eml")),
    ).resolves.toEqual({ kind: "quarantine" });
  });

  it("quarantines fold-spliced status values", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("fold-spliced-status.eml")),
    ).resolves.toEqual({ kind: "quarantine" });
  });

  it("quarantines multi-recipient reports", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("multi-recipient.eml")),
    ).resolves.toEqual({ kind: "quarantine" });
  });

  it("quarantines missing Final-Recipient blocks", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("missing-final-recipient.eml")),
    ).resolves.toEqual({ kind: "quarantine" });
  });

  it("never classifies from subject text alone", async () => {
    const subjectOnly = Buffer.from(
      [
        "From: daemon@example.org",
        "To: bounce@bounce.example.org",
        "Subject: Permanent Failure: 5.1.1 User unknown",
        "MIME-Version: 1.0",
        "Content-Type: text/plain",
        "",
        "No delivery-status part present.",
      ].join("\r\n"),
    );
    await expect(classifyDeliveryStatus(subjectOnly)).resolves.toEqual({
      kind: "quarantine",
    });
  });
});

describe("extractReturnedBounceToken", () => {
  it("extracts the tag from the returned message/rfc822 headers", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    await expect(
      extractReturnedBounceToken(tokenizedFixture(token)),
    ).resolves.toBe(token);
  });

  it("extracts the tag from returned text/rfc822-headers", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    await expect(
      extractReturnedBounceToken(
        tokenizedFixture(token, "text/rfc822-headers"),
      ),
    ).resolves.toBe(token);
  });

  it("reads a folded tag header", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    const folded = Buffer.from(
      tokenizedFixture(token)
        .toString("utf8")
        .replace(
          `X-Chreisplus-Bounce-Tag: ${token}`,
          `x-chreisplus-bounce-tag:\r\n ${token}`,
        ),
    );
    await expect(extractReturnedBounceToken(folded)).resolves.toBe(token);
  });

  it("ignores a tag outside the returned original headers", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    const outerOnly = Buffer.from(
      `X-Chreisplus-Bounce-Tag: ${token}\r\n${tokenizedFixture(token)
        .toString("utf8")
        .replace(/^X-Chreisplus-Bounce-Tag:.*\r?\n/m, "")}`,
    );
    await expect(extractReturnedBounceToken(outerOnly)).resolves.toBeNull();
  });

  it("ignores a tag that only appears in the returned body", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    const bodyOnly = Buffer.from(
      tokenizedFixture(token)
        .toString("utf8")
        .replace(/^X-Chreisplus-Bounce-Tag:.*\r?\n/m, "")
        .replace("Digest body omitted.", `X-Chreisplus-Bounce-Tag: ${token}`),
    );
    await expect(extractReturnedBounceToken(bodyOnly)).resolves.toBeNull();
  });

  it("quarantines conflicting returned tags", async () => {
    const tokenA = signBounceToken(ABO_ID, DELIVERY_KEY);
    const tokenB = signBounceToken(ABO_ID_B, DELIVERY_KEY);
    const conflicting = Buffer.from(
      tokenizedFixture(tokenA)
        .toString("utf8")
        .replace(
          `X-Chreisplus-Bounce-Tag: ${tokenA}`,
          `X-Chreisplus-Bounce-Tag: ${tokenA}\r\nX-Chreisplus-Bounce-Tag: ${tokenB}`,
        ),
    );
    await expect(extractReturnedBounceToken(conflicting)).resolves.toEqual({
      kind: "conflict",
    });
  });
});

describe("processBounceMessage", () => {
  it("applies a valid hard bounce through the atomic endpoint", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    const applyHardBounce = vi
      .fn()
      .mockResolvedValue({ action: "incremented" as const });
    const deps = makeDeps({ applyHardBounce });

    const result = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(result).toEqual({
      outcome: "processed",
      disposition: "delete",
      action: "incremented",
    });
    expect(applyHardBounce).toHaveBeenCalledWith(ABO_ID, DELIVERY_KEY);
  });

  it("does not call persistence for an expired bounce token", async () => {
    const issuedAt = new Date("2026-08-20T10:00:00.000Z");
    const token = signBounceToken(ABO_ID, DELIVERY_KEY, issuedAt);
    const applyHardBounce = vi.fn();
    const deps = makeDeps({ applyHardBounce, now: NOW });

    const result = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(result).toEqual({
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    });
    expect(applyHardBounce).not.toHaveBeenCalled();
  });

  it("does not call persistence for a wrong-purpose token", async () => {
    const manageToken = signAboToken(
      { aboId: ABO_ID, purpose: "manage", issuedAt: NOW },
      KEYS,
    );
    const applyHardBounce = vi.fn();
    const deps = makeDeps({ applyHardBounce });

    const result = await processBounceMessage(
      { raw: tokenizedFixture(manageToken) },
      deps,
    );

    expect(result).toEqual({
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    });
    expect(applyHardBounce).not.toHaveBeenCalled();
  });

  it("quarantines stale delivery keys rejected by the atomic endpoint", async () => {
    const token = signBounceToken(ABO_ID, OLD_DELIVERY_KEY);
    const applyHardBounce = vi
      .fn()
      .mockResolvedValue({ action: "rejected" as const });
    const deps = makeDeps({ applyHardBounce });

    const result = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(result).toEqual({
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    });
    expect(applyHardBounce).toHaveBeenCalledWith(ABO_ID, OLD_DELIVERY_KEY);
  });

  it("deletes handled duplicate DSN without mutating state again", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    const applyHardBounce = vi
      .fn()
      .mockResolvedValue({ action: "duplicate" as const });
    const deps = makeDeps({ applyHardBounce });

    const result = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(result).toEqual({
      outcome: "processed",
      disposition: "delete",
      action: "duplicate",
    });
  });

  it("physically deletes the Abo when the atomic endpoint reports deletion", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    const applyHardBounce = vi
      .fn()
      .mockResolvedValue({ action: "deleted_abo" as const });
    const deps = makeDeps({ applyHardBounce });

    const result = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(result).toEqual({
      outcome: "processed",
      disposition: "delete",
      action: "deleted_abo",
    });
  });

  it("ignores delayed DSN without touching persistence", async () => {
    const applyHardBounce = vi.fn();
    const deps = makeDeps({ applyHardBounce });

    const result = await processBounceMessage(
      { raw: readFixture("delayed.eml") },
      deps,
    );

    expect(result).toEqual({
      outcome: "ignored",
      disposition: "delete",
    });
    expect(applyHardBounce).not.toHaveBeenCalled();
  });

  it("quarantines malformed DSN without persistence changes", async () => {
    const applyHardBounce = vi.fn();
    const deps = makeDeps({ applyHardBounce });

    const result = await processBounceMessage(
      { raw: readFixture("duplicate-fields.eml") },
      deps,
    );

    expect(result).toEqual({
      outcome: "quarantined",
      disposition: "quarantine",
    });
    expect(applyHardBounce).not.toHaveBeenCalled();
  });

  it("handles concurrent atomic transitions via endpoint outcomes", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    const applyHardBounce = vi
      .fn()
      .mockResolvedValueOnce({ action: "incremented" as const })
      .mockResolvedValueOnce({ action: "duplicate" as const });
    const deps = makeDeps({ applyHardBounce });

    await processBounceMessage({ raw: tokenizedFixture(token) }, deps);
    const second = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(second.action).toBe("duplicate");
    expect(applyHardBounce).toHaveBeenCalledTimes(2);
  });
});

describe("resetBounceStreakIfGraceElapsed", () => {
  it("delegates grace reset to the atomic endpoint after four days", async () => {
    const resetGraceStreak = vi.fn().mockResolvedValue({ reset: true });
    const deps = makeDeps({ resetGraceStreak });
    const now = new Date("2026-09-08T10:00:00.000Z");

    await expect(
      resetBounceStreakIfGraceElapsed(ABO_ID, now, deps),
    ).resolves.toEqual({ reset: true });
    expect(resetGraceStreak).toHaveBeenCalledWith(ABO_ID, now.toISOString());
  });

  it("returns false when the atomic endpoint declines reset", async () => {
    const resetGraceStreak = vi.fn().mockResolvedValue({ reset: false });
    const deps = makeDeps({ resetGraceStreak });
    const sendAt = new Date("2026-09-06T10:00:00.000Z");
    const now = new Date(sendAt.getTime() + BOUNCE_GRACE_MS - 1);

    await expect(
      resetBounceStreakIfGraceElapsed(ABO_ID, now, deps),
    ).resolves.toEqual({ reset: false });
  });
});

describe("pollBounceMailbox", () => {
  it("requires UIDPLUS before any mailbox mutation and deletes with one call", async () => {
    const delayed = readFixture("delayed.eml");
    const malformed = readFixture("duplicate-fields.eml");
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    const handled = tokenizedFixture(token);

    const messages: ImapMessage[] = [
      { uid: 11, raw: delayed },
      { uid: 12, raw: malformed },
      { uid: 13, raw: handled },
    ];

    const deleteMessages = vi.fn().mockResolvedValue(undefined);
    const client: ImapClient = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
      supportsUidPlus: vi.fn().mockResolvedValue(true),
      fetchUnseen: vi.fn(async (_mailbox, limit) => ({
        messages: messages.slice(0, limit),
        totalUnseen: messages.length,
      })),
      moveToQuarantine: vi.fn().mockResolvedValue(undefined),
      deleteMessages,
    };

    const handler = vi.fn(async (message: ImapMessage) => {
      return processBounceMessage({ raw: message.raw }, makeDeps());
    });

    const summary = await pollBounceMailbox(
      {
        mailbox: "INBOX",
        quarantineMailbox: "Quarantine",
      },
      handler,
      { client },
    );

    expect(summary).toEqual({
      fetched: 3,
      deleted: 2,
      quarantined: 1,
      errors: 0,
      truncated: 0,
    });
    expect(client.supportsUidPlus).toHaveBeenCalledOnce();
    expect(client.moveToQuarantine).toHaveBeenCalledWith(
      "INBOX",
      [12],
      "Quarantine",
    );
    expect(deleteMessages).toHaveBeenCalledOnce();
    expect(deleteMessages).toHaveBeenCalledWith("INBOX", [11, 13]);
  });

  it("fails before mailbox mutation when UIDPLUS is unavailable", async () => {
    const client: ImapClient = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
      supportsUidPlus: vi.fn().mockResolvedValue(false),
      fetchUnseen: vi.fn(),
      moveToQuarantine: vi.fn(),
      deleteMessages: vi.fn(),
    };

    await expect(
      pollBounceMailbox(
        { mailbox: "INBOX", quarantineMailbox: "Quarantine" },
        vi.fn(),
        { client },
      ),
    ).rejects.toBeInstanceOf(ImapUidPlusRequiredError);

    expect(client.fetchUnseen).not.toHaveBeenCalled();
    expect(client.moveToQuarantine).not.toHaveBeenCalled();
    expect(client.deleteMessages).not.toHaveBeenCalled();
  });

  it("caps unseen fetches while still deleting handled UIDs safely", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    const handled = tokenizedFixture(token);
    const messages: ImapMessage[] = Array.from({ length: 5 }, (_, index) => ({
      uid: index + 1,
      raw: handled,
    }));

    const deleteMessages = vi.fn().mockResolvedValue(undefined);
    const client: ImapClient = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
      supportsUidPlus: vi.fn().mockResolvedValue(true),
      fetchUnseen: vi.fn(async (_mailbox, limit) => ({
        messages: messages.slice(0, limit),
        totalUnseen: messages.length,
      })),
      moveToQuarantine: vi.fn().mockResolvedValue(undefined),
      deleteMessages,
    };

    const handler = vi.fn(async (message: ImapMessage) =>
      processBounceMessage({ raw: message.raw }, makeDeps()),
    );

    const summary = await pollBounceMailbox(
      { mailbox: "INBOX", quarantineMailbox: "Quarantine" },
      handler,
      { client, maxMessages: 2 },
    );

    expect(summary).toEqual({
      fetched: 2,
      deleted: 2,
      quarantined: 0,
      errors: 0,
      truncated: 3,
    });
    expect(handler).toHaveBeenCalledTimes(2);
    expect(deleteMessages).toHaveBeenCalledWith("INBOX", [1, 2]);
  });

  it("poll bookkeeping truncates when mock client reports more unseen than cap", async () => {
    const token = signBounceToken(ABO_ID, DELIVERY_KEY);
    const handled = tokenizedFixture(token);
    const totalUnseen = 50_000;
    const cap = 100;
    let fetchedBodyCount = 0;

    const deleteMessages = vi.fn().mockResolvedValue(undefined);
    const client: ImapClient = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
      supportsUidPlus: vi.fn().mockResolvedValue(true),
      fetchUnseen: vi.fn(async (_mailbox, limit) => {
        const selected = Array.from(
          { length: Math.min(limit, totalUnseen) },
          (_, index) => ({
            uid: index + 1,
            raw: handled,
          }),
        );
        fetchedBodyCount = selected.length;
        return { messages: selected, totalUnseen };
      }),
      moveToQuarantine: vi.fn().mockResolvedValue(undefined),
      deleteMessages,
    };

    const handler = vi.fn(async (message: ImapMessage) =>
      processBounceMessage({ raw: message.raw }, makeDeps()),
    );

    const summary = await pollBounceMailbox(
      { mailbox: "INBOX", quarantineMailbox: "Quarantine" },
      handler,
      { client, maxMessages: cap },
    );

    expect(summary).toEqual({
      fetched: cap,
      deleted: cap,
      quarantined: 0,
      errors: 0,
      truncated: totalUnseen - cap,
    });
    expect(fetchedBodyCount).toBe(cap);
    expect(handler).toHaveBeenCalledTimes(cap);
    expect(deleteMessages).toHaveBeenCalledOnce();
    expect(deleteMessages).toHaveBeenCalledWith(
      "INBOX",
      Array.from({ length: cap }, (_, index) => index + 1),
    );
    expect(client.moveToQuarantine).not.toHaveBeenCalled();
  });
});

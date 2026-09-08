import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  BOUNCE_GRACE_MS,
  classifyDeliveryStatus,
  extractBounceToken,
  processBounceMessage,
  resetBounceStreakIfGraceElapsed,
} from "../src/lib/abo/bounce";
import {
  type ImapClient,
  type ImapMessage,
  pollBounceMailbox,
} from "../src/lib/abo/imap";
import { ABO_BOUNCE_TTL_MS, signAboToken } from "../src/lib/abo/token";
import type { AboRecord } from "../src/lib/abo/types";

const FIXTURES = join(import.meta.dirname, "fixtures", "dsn");
const NOW = new Date("2026-09-08T10:00:00.000Z");
const KEYS = {
  current: { id: "k2", secret: "b".repeat(64) },
  previous: { id: "k1", secret: "a".repeat(64) },
};
const BOUNCE = {
  local: "bounce",
  domain: "bounce.example.org",
  address: "bounce@bounce.example.org",
};
const DELIVERY_KEY = "2026-09-08T10:00:00.000Z";
const OLD_DELIVERY_KEY = "2026-09-01T10:00:00.000Z";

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
  return signAboToken(
    {
      aboId,
      purpose: "bounce",
      issuedAt,
      expiresAt: bounceExpiry(issuedAt),
      deliveryKey,
    },
    KEYS,
  );
}

function bounceAddress(token: string): string {
  return `${BOUNCE.local}+${token}@${BOUNCE.domain}`;
}

function tokenizedFixture(token: string): Buffer {
  const address = bounceAddress(token);
  return Buffer.from(
    readFixture("final-with-token.eml")
      .toString("utf8")
      .replaceAll("{{BOUNCE_ADDRESS}}", address),
  );
}

function activeRecord(overrides: Partial<AboRecord> = {}): AboRecord {
  return {
    id: "abo1",
    email: "person@example.org",
    filterPath: "/aktivitaet/kategorie/food/",
    filterVersion: 1,
    frequenz: "woechentlich",
    bestaetigtAm: "2026-08-01T10:00:00.000Z",
    letztePruefungAm: "2026-09-07T10:00:00.000Z",
    letzterVersandAm: "2026-09-08T09:00:00.000Z",
    naechsterLaufAm: "2026-09-14T05:00:00.000Z",
    hardBounces: 0,
    letzterVersandSchluessel: DELIVERY_KEY,
    letzterHardBounceSchluessel: null,
    versandLeaseToken: null,
    versandLeaseBis: null,
    ersetztAboId: null,
    created: "2026-08-01T10:00:00.000Z",
    updated: "2026-09-08T09:00:00.000Z",
    ...overrides,
  };
}

function makeDeps(overrides: { record?: AboRecord | null; now?: Date } = {}) {
  const record = overrides.record ?? activeRecord();
  return {
    bounce: BOUNCE,
    keys: KEYS,
    now: () => overrides.now ?? NOW,
    pb: {
      get: vi.fn().mockResolvedValue(record),
      patch: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
    },
  };
}

describe("classifyDeliveryStatus", () => {
  it("classifies a final 5.x.x failure from delivery-status blocks", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("final-hard.eml")),
    ).resolves.toEqual({
      kind: "hard",
      status: "5.1.1",
    });
  });

  it("ignores delayed temporary reports", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("delayed.eml")),
    ).resolves.toEqual({
      kind: "ignore",
    });
  });

  it("quarantines malformed delivery-status reports", async () => {
    await expect(
      classifyDeliveryStatus(readFixture("malformed.eml")),
    ).resolves.toEqual({
      kind: "quarantine",
    });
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

describe("extractBounceToken", () => {
  it("extracts a signed bounce token from the configured plus address", () => {
    const token = signBounceToken("abo1", DELIVERY_KEY);
    expect(extractBounceToken(bounceAddress(token), BOUNCE)).toBe(token);
  });

  it("rejects addresses outside the configured bounce domain", () => {
    const token = signBounceToken("abo1", DELIVERY_KEY);
    expect(
      extractBounceToken(`bounce+${token}@other.example.org`, BOUNCE),
    ).toBeNull();
  });
});

describe("processBounceMessage", () => {
  it("increments hard bounces for a valid current-delivery hard DSN", async () => {
    const token = signBounceToken("abo1", DELIVERY_KEY);
    const deps = makeDeps();

    const result = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(result).toEqual({
      outcome: "processed",
      disposition: "delete",
      action: "incremented",
    });
    expect(deps.pb.patch).toHaveBeenCalledWith("abo1", {
      hardBounces: 1,
      letzterHardBounceSchluessel: DELIVERY_KEY,
    });
    expect(deps.pb.delete).not.toHaveBeenCalled();
  });

  it("does not increment for an expired bounce token", async () => {
    const issuedAt = new Date("2026-08-20T10:00:00.000Z");
    const token = signBounceToken("abo1", DELIVERY_KEY, issuedAt);
    const deps = makeDeps({ now: NOW });

    const result = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(result).toEqual({
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    });
    expect(deps.pb.patch).not.toHaveBeenCalled();
    expect(deps.pb.delete).not.toHaveBeenCalled();
  });

  it("does not increment for a wrong-purpose token", async () => {
    const manageToken = signAboToken(
      { aboId: "abo1", purpose: "manage", issuedAt: NOW },
      KEYS,
    );
    const deps = makeDeps();

    const result = await processBounceMessage(
      { raw: tokenizedFixture(manageToken) },
      deps,
    );

    expect(result).toEqual({
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    });
    expect(deps.pb.patch).not.toHaveBeenCalled();
  });

  it("does not increment for an old delivery key", async () => {
    const token = signBounceToken("abo1", OLD_DELIVERY_KEY);
    const deps = makeDeps();

    const result = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(result).toEqual({
      outcome: "quarantined",
      disposition: "quarantine",
      action: "rejected",
    });
    expect(deps.pb.patch).not.toHaveBeenCalled();
  });

  it("does not increment duplicate DSN for the same delivery", async () => {
    const token = signBounceToken("abo1", DELIVERY_KEY);
    const deps = makeDeps({
      record: activeRecord({
        hardBounces: 1,
        letzterHardBounceSchluessel: DELIVERY_KEY,
      }),
    });

    const result = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(result).toEqual({
      outcome: "processed",
      disposition: "delete",
      action: "duplicate",
    });
    expect(deps.pb.patch).not.toHaveBeenCalled();
    expect(deps.pb.delete).not.toHaveBeenCalled();
  });

  it("deletes the Abo on the third distinct current-delivery hard bounce", async () => {
    const token = signBounceToken("abo1", DELIVERY_KEY);
    const deps = makeDeps({
      record: activeRecord({
        hardBounces: 2,
        letzterHardBounceSchluessel: OLD_DELIVERY_KEY,
      }),
    });

    const result = await processBounceMessage(
      { raw: tokenizedFixture(token) },
      deps,
    );

    expect(result).toEqual({
      outcome: "processed",
      disposition: "delete",
      action: "deleted_abo",
    });
    expect(deps.pb.delete).toHaveBeenCalledWith("abo1");
    expect(deps.pb.patch).not.toHaveBeenCalled();
  });

  it("ignores delayed DSN without touching persistence", async () => {
    const deps = makeDeps();

    const result = await processBounceMessage(
      { raw: readFixture("delayed.eml") },
      deps,
    );

    expect(result).toEqual({
      outcome: "ignored",
      disposition: "delete",
    });
    expect(deps.pb.get).not.toHaveBeenCalled();
    expect(deps.pb.patch).not.toHaveBeenCalled();
    expect(deps.pb.delete).not.toHaveBeenCalled();
  });

  it("quarantines malformed DSN without persistence changes", async () => {
    const deps = makeDeps();

    const result = await processBounceMessage(
      { raw: readFixture("malformed.eml") },
      deps,
    );

    expect(result).toEqual({
      outcome: "quarantined",
      disposition: "quarantine",
    });
    expect(deps.pb.get).not.toHaveBeenCalled();
  });
});

describe("resetBounceStreakIfGraceElapsed", () => {
  it("resets a prior streak after four days without a matching final DSN", () => {
    const record = activeRecord({
      hardBounces: 2,
      letzterVersandAm: "2026-09-03T10:00:00.000Z",
      letzterVersandSchluessel: DELIVERY_KEY,
      letzterHardBounceSchluessel: OLD_DELIVERY_KEY,
    });
    const now = new Date(
      new Date(record.letzterVersandAm as string).getTime() + BOUNCE_GRACE_MS,
    );

    expect(resetBounceStreakIfGraceElapsed(record, now)).toEqual({
      hardBounces: 0,
    });
  });

  it("does not reset when the latest delivery already hard-bounced", () => {
    const record = activeRecord({
      hardBounces: 2,
      letzterVersandAm: "2026-09-03T10:00:00.000Z",
      letzterVersandSchluessel: DELIVERY_KEY,
      letzterHardBounceSchluessel: DELIVERY_KEY,
    });
    const now = new Date(
      new Date(record.letzterVersandAm as string).getTime() + BOUNCE_GRACE_MS,
    );

    expect(resetBounceStreakIfGraceElapsed(record, now)).toBeNull();
  });

  it("does not reset before the four-day grace window", () => {
    const record = activeRecord({
      hardBounces: 1,
      letzterVersandAm: "2026-09-06T10:00:00.000Z",
      letzterVersandSchluessel: DELIVERY_KEY,
      letzterHardBounceSchluessel: OLD_DELIVERY_KEY,
    });

    expect(resetBounceStreakIfGraceElapsed(record, NOW)).toBeNull();
  });
});

describe("pollBounceMailbox", () => {
  it("deletes handled and ignored messages, quarantines rejected ones, and expunges only deleted UIDs", async () => {
    const delayed = readFixture("delayed.eml");
    const malformed = readFixture("malformed.eml");
    const token = signBounceToken("abo1", DELIVERY_KEY);
    const handled = tokenizedFixture(token);

    const messages: ImapMessage[] = [
      { uid: 11, raw: delayed },
      { uid: 12, raw: malformed },
      { uid: 13, raw: handled },
    ];

    const client: ImapClient = {
      connect: vi.fn().mockResolvedValue(undefined),
      disconnect: vi.fn().mockResolvedValue(undefined),
      fetchUnseen: vi.fn().mockResolvedValue(messages),
      moveToQuarantine: vi.fn().mockResolvedValue(undefined),
      markDeleted: vi.fn().mockResolvedValue(undefined),
      expunge: vi.fn().mockResolvedValue(undefined),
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
    });
    expect(client.moveToQuarantine).toHaveBeenCalledWith(
      "INBOX",
      [12],
      "Quarantine",
    );
    expect(client.markDeleted).toHaveBeenCalledWith("INBOX", [11, 13]);
    expect(client.expunge).toHaveBeenCalledWith("INBOX", [11, 13]);
    expect(client.expunge).not.toHaveBeenCalledWith("INBOX", [12]);
  });
});

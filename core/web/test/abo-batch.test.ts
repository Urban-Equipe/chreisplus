import { describe, expect, it, vi } from "vitest";

import {
  ABO_SMTP_TIMEOUT_MS,
  type BatchDeps,
  computeDeliveryKey,
  digestMessageId,
  LEASE_TTL_MS,
  MAX_BUILD_AGE_MS,
  runAboBatch,
} from "../src/lib/abo/batch";
import { verifyBounceTag } from "../src/lib/abo/bounce-tag";
import type { AboMailMessage, AboMailSender } from "../src/lib/abo/mail";
import { nextDueAfter } from "../src/lib/abo/schedule";
import { verifyAboToken } from "../src/lib/abo/token";
import type { AboClient, AboRecord } from "../src/lib/abo/types";
import type { JoinedEntity } from "../src/lib/types";

const NOW = new Date("2026-09-08T10:00:00.000Z");
const BUILD_INSTANT = new Date("2026-09-08T07:00:00.000Z");
const KEYS = {
  current: { id: "k2", secret: "b".repeat(64) },
  previous: { id: "k1", secret: "a".repeat(64) },
};
const BOUNCE = {
  local: "bounce",
  domain: "bounce.example.org",
  address: "bounce@bounce.example.org",
};
const PUBLIC_ORIGIN = "https://chreisplus.test";
const BASE = "/";
const FILTER_CONFIG = {
  allowedKeys: new Set(["food"]),
  quartierSlugs: new Set(["wipkingen"]),
  labels: new Map([["food", "Essen"]]),
  quartiers: new Map([["wipkingen", "Wipkingen"]]),
  allowedKreis: new Set<number>(),
  quartiere: [] as { name: string; slug: string; kreis: number | null }[],
};

const PRIMARY_ABO_ID = "abcdefghijklmno";
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

function padAboId(label: string): string {
  const clean = label.replace(/[^a-z0-9]/gi, "").toLowerCase();
  return clean.padEnd(15, "0").slice(0, 15);
}

const ABO_OK = padAboId("ok");
const ABO_FAIL = padAboId("fail");
const ABO_SLOW = padAboId("slow");
const ABO_BUSY = padAboId("busy");
const ABO_GOOD = padAboId("good");
const ABO_BAD_FILTER = padAboId("badfilter");
const ABO_BAD_ENTITY = padAboId("badentity");
const ABO_BOUNDARY = padAboId("boundary");
const ABO_FAIL_LEASE = padAboId("faillease");
const ABO_FAIL_GET = padAboId("failget");
const ABO_FAIL_GRACE = padAboId("failgrace");
const ABO_FAIL_PATCH = padAboId("failpatch");
const ABO_RELEASE_FAIL = padAboId("releasefail");
const ABO_MALFORMED_DUE = padAboId("malformed");

function entity(over: Partial<JoinedEntity> = {}): JoinedEntity {
  return {
    id: "ak_hit",
    external_id: "src-a:hit",
    source: "src-a",
    last_seen: "2026-09-15T12:00:00+02:00",
    first_seen: "2026-09-07T12:00:00+02:00",
    entitaet: "aktivitaet",
    slug: "hit",
    titel: { de: "Neu dazu" },
    kategorien: ["food"],
    source_url: "https://example.org/hit",
    ...over,
  };
}

function confirmedRecord(overrides: Partial<AboRecord> = {}): AboRecord {
  return {
    id: PRIMARY_ABO_ID,
    email: "person@example.org",
    filterPath: "/aktivitaet/kategorie/food/",
    filterVersion: 1,
    frequenz: "woechentlich",
    bestaetigtAm: "2026-09-01 10:00:00.000Z",
    letztePruefungAm: "2026-09-01 10:00:00.000Z",
    letzterVersandAm: null,
    naechsterLaufAm: "2026-09-08 07:00:00.000Z",
    hardBounces: 0,
    letzterVersandSchluessel: null,
    letzterHardBounceSchluessel: null,
    versandLeaseToken: null,
    versandLeaseBis: null,
    ersetztAboId: null,
    created: "2026-09-01 09:00:00.000Z",
    updated: "2026-09-01 09:00:00.000Z",
    ...overrides,
  };
}

type Store = {
  records: Map<string, AboRecord>;
  pending: AboRecord[];
  due: AboRecord[];
};

function makeStore(initial: AboRecord[] = []): Store {
  const records = new Map(initial.map((record) => [record.id, { ...record }]));
  return {
    records,
    pending: [],
    due: [],
  };
}

function parsePbInstant(value: string): number {
  return new Date(value.replace(" ", "T")).getTime();
}

function makePb(store: Store): AboClient {
  return {
    create: vi.fn(),
    get: vi.fn(async (id: string) => {
      const record = store.records.get(id);
      if (!record) {
        throw new Error("PocketBase request failed with status 404");
      }
      return { ...record };
    }),
    findExact: vi.fn(),
    listPendingBefore: vi.fn(async (before: Date) => {
      const cutoff = before.getTime();
      return [...store.records.values()].filter(
        (record) =>
          record.bestaetigtAm === null &&
          parsePbInstant(record.created) < cutoff,
      );
    }),
    listDue: vi.fn(async (now: Date) => {
      const nowMs = now.getTime();
      return [...store.records.values()].filter(
        (record) =>
          record.bestaetigtAm !== null &&
          record.naechsterLaufAm !== null &&
          parsePbInstant(record.naechsterLaufAm) <= nowMs,
      );
    }),
    patch: vi.fn(async (id: string, data) => {
      const record = store.records.get(id);
      if (!record) {
        throw new Error("PocketBase request failed with status 404");
      }
      Object.assign(record, data);
      return { ...record };
    }),
    delete: vi.fn(async (id: string) => {
      store.records.delete(id);
    }),
    confirm: vi.fn(),
    acquireLease: vi.fn(async (id: string, token: string) => {
      const record = store.records.get(id);
      if (!record) {
        throw new Error("PocketBase request failed with status 404");
      }
      if (
        record.versandLeaseToken !== null &&
        record.versandLeaseBis !== null &&
        new Date(record.versandLeaseBis).getTime() > NOW.getTime() &&
        record.versandLeaseToken !== token
      ) {
        return { acquired: false };
      }
      record.versandLeaseToken = token;
      record.versandLeaseBis = new Date(
        NOW.getTime() + 5 * 60 * 1000,
      ).toISOString();
      return { acquired: true };
    }),
    releaseLease: vi.fn(async (id: string, token: string) => {
      const record = store.records.get(id);
      if (!record) {
        return { released: false };
      }
      if (record.versandLeaseToken !== token) {
        return { released: false };
      }
      record.versandLeaseToken = null;
      record.versandLeaseBis = null;
      return { released: true };
    }),
    renewLease: vi.fn(async (id: string, token: string) => {
      const record = store.records.get(id);
      if (!record || record.versandLeaseToken !== token) {
        return { renewed: false };
      }
      record.versandLeaseBis = new Date(
        NOW.getTime() + LEASE_TTL_MS,
      ).toISOString();
      return { renewed: true };
    }),
    applyHardBounce: vi.fn(),
    resetGraceStreak: vi.fn().mockResolvedValue({ reset: false }),
  };
}

function makeDeps(
  store: Store,
  overrides: Partial<BatchDeps> & {
    entities?: JoinedEntity[];
  } = {},
): BatchDeps {
  const mail: AboMailSender =
    overrides.mail ??
    ({
      send: vi.fn(),
    } as AboMailSender);

  return {
    pb: overrides.pb ?? makePb(store),
    mail,
    pollBounces:
      overrides.pollBounces ??
      vi.fn().mockResolvedValue({
        fetched: 0,
        deleted: 0,
        quarantined: 0,
        errors: 0,
        truncated: 0,
      }),
    loadEntities:
      overrides.loadEntities ?? (() => overrides.entities ?? [entity()]),
    loadFilterConfig: overrides.loadFilterConfig ?? (() => FILTER_CONFIG),
    now: overrides.now ?? (() => NOW),
    buildInstant: overrides.buildInstant ?? BUILD_INSTANT,
    publicOrigin: overrides.publicOrigin ?? PUBLIC_ORIGIN,
    base: overrides.base ?? BASE,
    keys: overrides.keys ?? KEYS,
    workerToken: overrides.workerToken ?? (() => "worker-a"),
    bounce: overrides.bounce ?? BOUNCE,
    smtpFrom: overrides.smtpFrom ?? "noreply@chreisplus.test",
  };
}

function assertSummarySafe(summary: unknown): void {
  const json = JSON.stringify(summary);
  expect(json).not.toMatch(/@/);
  expect(json).not.toMatch(/https?:\/\//);
  expect(json).not.toMatch(/token/i);
  expect(json).not.toMatch(/subject/i);
  expect(json).not.toMatch(/Neu dazu/);
}

describe("runAboBatch", () => {
  it("deletes unconfirmed rows strictly older than seven days and retains exactly seven days", async () => {
    const exactlySeven = new Date(NOW.getTime() - SEVEN_DAYS_MS)
      .toISOString()
      .replace("T", " ");
    const olderThanSeven = new Date(NOW.getTime() - SEVEN_DAYS_MS - 1)
      .toISOString()
      .replace("T", " ");
    const store = makeStore([
      confirmedRecord({ id: "keep-confirmed" }),
      {
        ...confirmedRecord({ id: "delete-me" }),
        bestaetigtAm: null,
        created: olderThanSeven,
      },
      {
        ...confirmedRecord({ id: "keep-pending" }),
        bestaetigtAm: null,
        created: exactlySeven,
      },
    ]);
    const deps = makeDeps(store, { entities: [] });

    const summary = await runAboBatch(deps);

    expect(store.records.has("delete-me")).toBe(false);
    expect(store.records.has("keep-pending")).toBe(true);
    expect(summary.pendingDeleted).toBe(1);
  });

  it("processes DSN polling before due delivery work", async () => {
    const store = makeStore([confirmedRecord()]);
    const order: string[] = [];
    const pollBounces = vi.fn(async () => {
      order.push("poll");
      return {
        fetched: 1,
        deleted: 1,
        quarantined: 0,
        errors: 0,
        truncated: 0,
      };
    });
    const pb = makePb(store);
    pb.listDue = vi.fn(async () => {
      order.push("due");
      return [];
    });
    const deps = makeDeps(store, { pollBounces, pb, entities: [] });

    await runAboBatch(deps);

    expect(order).toEqual(["poll", "due"]);
  });

  it("never delivers to unconfirmed rows even if they appear due", async () => {
    const store = makeStore([
      {
        ...confirmedRecord({ id: "pending-due" }),
        bestaetigtAm: null,
        naechsterLaufAm: "2026-09-01 07:00:00.000Z",
      },
    ]);
    const pb = makePb(store);
    pb.listDue = vi.fn(async () => {
      const record = store.records.get("pending-due");
      return record ? [{ ...record }] : [];
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    await runAboBatch(deps);

    expect(mail.send).not.toHaveBeenCalled();
  });

  it("advances check boundary and next due on no-hit without sending mail", async () => {
    const store = makeStore([confirmedRecord()]);
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, {
      mail,
      entities: [
        entity({
          first_seen: "2026-08-20T12:00:00+02:00",
        }),
      ],
    });

    const summary = await runAboBatch(deps);
    const record = store.records.get(PRIMARY_ABO_ID);

    expect(mail.send).not.toHaveBeenCalled();
    expect(record?.letztePruefungAm).toBe(BUILD_INSTANT.toISOString());
    expect(record?.letzterVersandAm).toBeNull();
    expect(record?.naechsterLaufAm).toBe(
      nextDueAfter(NOW, "woechentlich").toISOString(),
    );
    expect(summary.noHitAdvanced).toBe(1);
  });

  it("leaves boundaries unchanged on SMTP failure and continues other Abos", async () => {
    const store = makeStore([
      confirmedRecord({ id: ABO_FAIL }),
      confirmedRecord({
        id: ABO_OK,
        email: "other@example.org",
        naechsterLaufAm: "2026-09-08 07:00:00.000Z",
      }),
    ]);
    const mail = {
      send: vi.fn(async (message: AboMailMessage) => {
        if (message.to.includes("person@example.org")) {
          throw new Error("smtp down");
        }
      }),
    };
    const deps = makeDeps(store, { mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(store.records.get(ABO_FAIL)?.letztePruefungAm).toBe(
      "2026-09-01 10:00:00.000Z",
    );
    expect(store.records.get(ABO_FAIL)?.letzterVersandAm).toBeNull();
    expect(store.records.get(ABO_OK)?.letztePruefungAm).toBe(
      BUILD_INSTANT.toISOString(),
    );
    expect(
      summary.errors.some(
        (error) => "aboId" in error && error.aboId === ABO_FAIL,
      ),
    ).toBe(true);
    expect(summary.errors).toContainEqual({
      aboId: ABO_FAIL,
      class: "SmtpError",
      detail: "smtp down",
    });
    assertSummarySafe(summary);
    expect(summary.ok).toBe(false);
  });

  it("advances rolling state after SMTP acceptance", async () => {
    const store = makeStore([confirmedRecord()]);
    const deps = makeDeps(store, { entities: [entity()] });

    await runAboBatch(deps);
    const record = store.records.get(PRIMARY_ABO_ID);
    const deliveryKey = computeDeliveryKey(
      PRIMARY_ABO_ID,
      new Date("2026-09-01T10:00:00.000Z"),
      BUILD_INSTANT,
    );

    expect(record?.letztePruefungAm).toBe(BUILD_INSTANT.toISOString());
    expect(record?.letzterVersandAm).toBe(NOW.toISOString());
    expect(record?.letzterVersandSchluessel).toBe(deliveryKey);
    expect(record?.naechsterLaufAm).toBe(
      nextDueAfter(NOW, "woechentlich").toISOString(),
    );
  });

  it("sends only when the worker reads back its own lease token", async () => {
    const store = makeStore([confirmedRecord()]);
    const pb = makePb(store);
    pb.acquireLease = vi.fn(async (id) => {
      const record = store.records.get(id);
      if (!record) {
        throw new Error("missing");
      }
      record.versandLeaseToken = "worker-a";
      return { acquired: true };
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, {
      pb,
      mail,
      workerToken: () => "worker-b",
      entities: [entity()],
    });

    await runAboBatch(deps);

    expect(mail.send).not.toHaveBeenCalled();
    expect(pb.releaseLease).not.toHaveBeenCalled();
  });

  it("uses deterministic Message-ID and compact bounce envelope for the comparison window", async () => {
    const store = makeStore([confirmedRecord()]);
    const sent: AboMailMessage[] = [];
    const mail = {
      send: vi.fn(async (message: AboMailMessage) => {
        sent.push(message);
      }),
    };
    const deps = makeDeps(store, { mail, entities: [entity()] });

    await runAboBatch(deps);

    const after = new Date("2026-09-01T10:00:00.000Z");
    const deliveryKey = computeDeliveryKey(
      PRIMARY_ABO_ID,
      after,
      BUILD_INSTANT,
    );
    const expectedMessageId = digestMessageId(
      PRIMARY_ABO_ID,
      after,
      "chreisplus.test",
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]?.messageId).toBe(expectedMessageId);
    expect(sent[0]?.envelopeFrom).toMatch(
      new RegExp(`^${BOUNCE.local}\\+b1\\.`),
    );
    const tag = sent[0]?.envelopeFrom?.slice(
      BOUNCE.local.length + 1,
      sent[0]?.envelopeFrom?.indexOf("@"),
    );
    expect(tag).toBeTruthy();
    if (!tag) {
      throw new Error("expected bounce tag");
    }
    const verified = verifyBounceTag(tag, KEYS, NOW);
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.payload.aboId).toBe(PRIMARY_ABO_ID);
      expect(verified.payload.deliveryKey).toBe(deliveryKey);
    }
    expect(
      Buffer.byteLength(sent[0]?.envelopeFrom ?? "", "utf8"),
    ).toBeLessThanOrEqual(254);
  });

  it("keeps the same Message-ID across batch runs with different build instants", async () => {
    const firstStore = makeStore([confirmedRecord()]);
    const secondStore = makeStore([confirmedRecord()]);
    const firstSent: AboMailMessage[] = [];
    const secondSent: AboMailMessage[] = [];
    const firstBuild = new Date("2026-09-08T07:00:00.000Z");
    const secondBuild = new Date("2026-09-08T08:30:00.000Z");

    await runAboBatch(
      makeDeps(firstStore, {
        mail: {
          send: vi.fn(async (message: AboMailMessage) => {
            firstSent.push(message);
          }),
        },
        buildInstant: firstBuild,
        entities: [entity()],
      }),
    );
    await runAboBatch(
      makeDeps(secondStore, {
        mail: {
          send: vi.fn(async (message: AboMailMessage) => {
            secondSent.push(message);
          }),
        },
        buildInstant: secondBuild,
        entities: [entity()],
      }),
    );

    expect(firstSent).toHaveLength(1);
    expect(secondSent).toHaveLength(1);
    expect(firstSent[0]?.messageId).toBe(secondSent[0]?.messageId);
    expect(firstSent[0]?.messageId).toBe(
      digestMessageId(
        PRIMARY_ABO_ID,
        new Date("2026-09-01T10:00:00.000Z"),
        "chreisplus.test",
      ),
    );
  });

  it("uses distinct Message-IDs when the comparison after boundary changes", async () => {
    const store = makeStore([
      confirmedRecord(),
      confirmedRecord({
        id: ABO_OK,
        email: "other@example.org",
        letztePruefungAm: "2026-09-02 10:00:00.000Z",
      }),
    ]);
    const sent: AboMailMessage[] = [];
    const mail = {
      send: vi.fn(async (message: AboMailMessage) => {
        sent.push(message);
      }),
    };
    const deps = makeDeps(store, {
      mail,
      entities: [
        entity(),
        entity({
          id: "ak_other",
          external_id: "src-a:other",
          slug: "other-hit",
          first_seen: "2026-09-03T12:00:00+02:00",
        }),
      ],
    });

    await runAboBatch(deps);

    expect(sent).toHaveLength(2);
    expect(sent[0]?.messageId).not.toBe(sent[1]?.messageId);
  });

  it("documents at-least-once retry when persistence fails after SMTP acceptance", async () => {
    const store = makeStore([confirmedRecord()]);
    const pb = makePb(store);
    const originalPatch = pb.patch;
    pb.patch = vi.fn(async (id, data) => {
      if ("letzterVersandSchluessel" in data) {
        throw new Error("db unavailable");
      }
      return originalPatch(id, data);
    });
    const mail = { send: vi.fn().mockResolvedValue(undefined) };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(mail.send).toHaveBeenCalledOnce();
    expect(store.records.get(PRIMARY_ABO_ID)?.letztePruefungAm).toBe(
      "2026-09-01 10:00:00.000Z",
    );
    expect(summary.errors[0]?.class).toBe("PersistenceError");
    expect(summary.atLeastOnceRisk).toBe(1);
  });

  it("summarizes IDs, counts, and error classes without personal data", async () => {
    const store = makeStore([
      confirmedRecord({ id: ABO_GOOD }),
      confirmedRecord({
        id: ABO_BAD_FILTER,
        filterPath: "/aktivitaet/kategorie/unknown/",
      }),
    ]);
    const deps = makeDeps(store, {
      entities: [entity()],
    });

    const summary = await runAboBatch(deps);

    expect(summary.dueScanned).toBe(2);
    expect(
      summary.errors.some(
        (error) => "aboId" in error && error.aboId === ABO_BAD_FILTER,
      ),
    ).toBe(true);
    assertSummarySafe(summary);
  });

  it("isolates DigestEntityError by Abo ID and entity ID only", async () => {
    const store = makeStore([confirmedRecord({ id: ABO_BAD_ENTITY })]);
    const deps = makeDeps(store, {
      entities: [
        entity({
          id: "ak_bad",
          kategorien: ["food"],
          first_seen: "not-an-instant",
        }),
      ],
    });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toEqual([
      {
        aboId: ABO_BAD_ENTITY,
        class: "DigestEntityError",
        entityId: "ak_bad",
      },
    ]);
    expect(() => assertSummarySafe(summary)).not.toThrow();
  });

  it("rejects buildInstant after now as a global failure", async () => {
    const store = makeStore([]);
    const deps = makeDeps(store, {
      buildInstant: new Date("2026-09-09T00:00:00.000Z"),
    });

    await expect(runAboBatch(deps)).rejects.toMatchObject({
      code: "build_instant_after_now",
    });
  });

  it("runs pending cleanup and DSN before suppressing due delivery on stale build", async () => {
    const olderThanSeven = new Date(NOW.getTime() - SEVEN_DAYS_MS - 1)
      .toISOString()
      .replace("T", " ");
    const store = makeStore([
      {
        ...confirmedRecord({ id: "delete-me" }),
        bestaetigtAm: null,
        created: olderThanSeven,
      },
      confirmedRecord({ id: "due-abo" }),
    ]);
    const order: string[] = [];
    const pollBounces = vi.fn(async () => {
      order.push("poll");
      return {
        fetched: 1,
        deleted: 0,
        quarantined: 0,
        errors: 0,
        truncated: 0,
      };
    });
    const pb = makePb(store);
    pb.listDue = vi.fn(async () => {
      order.push("due");
      return [confirmedRecord({ id: "due-abo" })];
    });
    const mail = {
      send: vi.fn(async () => {
        order.push("send");
      }),
    };
    const loadEntities = vi.fn(() => {
      order.push("entities");
      return [entity()];
    });
    const deps = makeDeps(store, {
      buildInstant: new Date(NOW.getTime() - MAX_BUILD_AGE_MS - 1),
      pollBounces,
      pb,
      mail,
      loadEntities,
      entities: [entity()],
    });

    const summary = await runAboBatch(deps);

    expect(store.records.has("delete-me")).toBe(false);
    expect(summary.pendingDeleted).toBe(1);
    expect(summary.bounces.fetched).toBe(1);
    expect(summary.buildStale).toBe(true);
    expect(summary.ok).toBe(false);
    expect(summary.dueScanned).toBe(0);
    expect(summary.sent).toBe(0);
    expect(mail.send).not.toHaveBeenCalled();
    expect(loadEntities).not.toHaveBeenCalled();
    expect(order).toEqual(["poll"]);
  });

  it("isolates boundary rows with lastCheck after buildInstant", async () => {
    const store = makeStore([
      confirmedRecord({
        id: ABO_BOUNDARY,
        letztePruefungAm: "2026-09-08 08:00:00.000Z",
      }),
      confirmedRecord({ id: ABO_OK }),
    ]);
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: ABO_BOUNDARY,
      class: "BoundaryError",
    });
    expect(store.records.get(ABO_BOUNDARY)?.letztePruefungAm).toBe(
      "2026-09-08 08:00:00.000Z",
    );
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("continues after acquireLease failure on the first due row", async () => {
    const store = makeStore([
      confirmedRecord({ id: ABO_FAIL_LEASE }),
      confirmedRecord({ id: ABO_OK, email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    const originalAcquire = pb.acquireLease;
    pb.acquireLease = vi.fn(async (id, token) => {
      if (id === ABO_FAIL_LEASE) {
        throw new Error("lease down");
      }
      return originalAcquire(id, token);
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: ABO_FAIL_LEASE,
      class: "LeaseError",
    });
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("continues after get failure on the first due row", async () => {
    const store = makeStore([
      confirmedRecord({ id: ABO_FAIL_GET }),
      confirmedRecord({ id: ABO_OK, email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    const originalGet = pb.get;
    pb.get = vi.fn(async (id) => {
      if (id === ABO_FAIL_GET) {
        throw new Error("get down");
      }
      return originalGet(id);
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: ABO_FAIL_GET,
      class: "LeaseError",
    });
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("continues after grace reset failure on the first due row", async () => {
    const store = makeStore([
      confirmedRecord({ id: ABO_FAIL_GRACE }),
      confirmedRecord({ id: ABO_OK, email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    pb.resetGraceStreak = vi.fn(async (id) => {
      if (id === ABO_FAIL_GRACE) {
        throw new Error("grace down");
      }
      return { reset: false };
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: ABO_FAIL_GRACE,
      class: "GraceResetError",
    });
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("continues after no-hit patch failure on the first due row", async () => {
    const store = makeStore([
      confirmedRecord({ id: ABO_FAIL_PATCH }),
      confirmedRecord({
        id: ABO_OK,
        email: "other@example.org",
        naechsterLaufAm: "2026-09-08 07:00:00.000Z",
      }),
    ]);
    const pb = makePb(store);
    const originalPatch = pb.patch;
    pb.patch = vi.fn(async (id, data) => {
      if (id === ABO_FAIL_PATCH && "naechsterLaufAm" in data) {
        throw new Error("patch down");
      }
      return originalPatch(id, data);
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, {
      pb,
      mail,
      entities: [
        entity({
          first_seen: "2026-08-20T12:00:00+02:00",
        }),
      ],
    });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: ABO_FAIL_PATCH,
      class: "PersistenceError",
    });
    expect(store.records.get(ABO_OK)?.letztePruefungAm).toBe(
      BUILD_INSTANT.toISOString(),
    );
  });

  it("records release failure without replacing the primary SMTP error", async () => {
    const store = makeStore([confirmedRecord({ id: ABO_RELEASE_FAIL })]);
    const pb = makePb(store);
    pb.releaseLease = vi.fn(async () => {
      throw new Error("release down");
    });
    const mail = {
      send: vi.fn(async () => {
        throw new Error("smtp down");
      }),
    };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual(
      expect.objectContaining({
        aboId: ABO_RELEASE_FAIL,
        class: "SmtpError",
        detail: "smtp down",
      }),
    );
    expect(summary.errors).toContainEqual({
      aboId: ABO_RELEASE_FAIL,
      class: "ReleaseError",
    });
  });

  it("increments skippedLease when renew fails and continues other rows", async () => {
    const store = makeStore([
      confirmedRecord({ id: ABO_SLOW }),
      confirmedRecord({ id: ABO_OK, email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    pb.renewLease = vi.fn(async (id) =>
      id === ABO_SLOW ? { renewed: false } : { renewed: true },
    );
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.skippedLease).toBe(1);
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("increments skippedLease when acquire is denied and continues", async () => {
    const store = makeStore([
      confirmedRecord({ id: ABO_BUSY }),
      confirmedRecord({ id: ABO_OK, email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    const originalAcquire = pb.acquireLease;
    pb.acquireLease = vi.fn(async (id, token) => {
      if (id === ABO_BUSY) {
        return { acquired: false };
      }
      return originalAcquire(id, token);
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.skippedLease).toBe(1);
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("treats bounce poll failure as summary error without aborting delivery", async () => {
    const store = makeStore([confirmedRecord()]);
    const pollBounces = vi.fn(async () => {
      throw new Error("imap down");
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pollBounces, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({ class: "BouncePollError" });
    expect(summary.ok).toBe(false);
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("renews lease immediately before send", async () => {
    const store = makeStore([confirmedRecord()]);
    const pb = makePb(store);
    const order: string[] = [];
    pb.renewLease = vi.fn(async () => {
      order.push("renew");
      return { renewed: true };
    });
    const mail = {
      send: vi.fn(async () => {
        order.push("send");
      }),
    };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    await runAboBatch(deps);

    expect(order).toEqual(["renew", "send"]);
  });

  it("does not release lease after renew denial", async () => {
    const store = makeStore([confirmedRecord({ id: ABO_SLOW })]);
    const pb = makePb(store);
    pb.renewLease = vi.fn(async () => ({ renewed: false }));
    const deps = makeDeps(store, { pb, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(pb.releaseLease).not.toHaveBeenCalled();
    expect(summary.errors.some((error) => error.class === "ReleaseError")).toBe(
      false,
    );
    expect(summary.skippedLease).toBe(1);
  });

  it("releases owned lease after successful delivery", async () => {
    const store = makeStore([confirmedRecord({ id: ABO_OK })]);
    const pb = makePb(store);
    const deps = makeDeps(store, { pb, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(pb.releaseLease).toHaveBeenCalledOnce();
    expect(summary.errors.some((error) => error.class === "ReleaseError")).toBe(
      false,
    );
    expect(summary.sent).toBe(1);
  });

  it("isolates pending delete failures and continues", async () => {
    const olderThanSeven = new Date(NOW.getTime() - SEVEN_DAYS_MS - 1)
      .toISOString()
      .replace("T", " ");
    const store = makeStore([
      {
        ...confirmedRecord({ id: "delete-fail" }),
        bestaetigtAm: null,
        created: olderThanSeven,
      },
      {
        ...confirmedRecord({ id: "delete-ok" }),
        bestaetigtAm: null,
        created: olderThanSeven,
      },
    ]);
    const pb = makePb(store);
    pb.delete = vi.fn(async (id: string) => {
      if (id === "delete-fail") {
        throw new Error("delete down");
      }
      store.records.delete(id);
    });
    const deps = makeDeps(store, { pb, entities: [] });

    const summary = await runAboBatch(deps);

    expect(store.records.has("delete-ok")).toBe(false);
    expect(store.records.has("delete-fail")).toBe(true);
    expect(summary.pendingDeleted).toBe(1);
    expect(summary.errors).toContainEqual({
      class: "PendingDeleteError",
      aboId: "delete-fail",
    });
  });

  it("rejects invalid deployment paths globally", async () => {
    const store = makeStore([]);
    const deps = makeDeps(store, {
      publicOrigin: "https://user:pass@chreisplus.test",
      isProd: true,
    });

    await expect(runAboBatch(deps)).rejects.toMatchObject({
      code: "deployment_paths_invalid",
    });
  });

  it("rejects non-finite buildInstant before any mutations", async () => {
    const store = makeStore([
      {
        ...confirmedRecord({ id: "delete-me" }),
        bestaetigtAm: null,
        created: "2026-08-01 09:00:00.000Z",
      },
    ]);
    const pb = makePb(store);
    const deps = makeDeps(store, {
      pb,
      buildInstant: new Date("invalid"),
      entities: [],
    });

    await expect(runAboBatch(deps)).rejects.toMatchObject({
      code: "build_instant_invalid",
    });
    expect(pb.delete).not.toHaveBeenCalled();
  });

  it("uses distinct manage and unsubscribe tokens signed with the current key", async () => {
    const store = makeStore([confirmedRecord()]);
    const sent: AboMailMessage[] = [];
    const mail = {
      send: vi.fn(async (message: AboMailMessage) => {
        sent.push(message);
      }),
    };
    const deps = makeDeps(store, { mail, entities: [entity()] });

    await runAboBatch(deps);

    const rendered = sent[0];
    expect(rendered).toBeDefined();
    const manageMatch = rendered?.html.match(/verwalten\/\?token=([^"&]+)/);
    const unsubscribeMatch = rendered?.html.match(/beenden\/\?token=([^"&]+)/);
    expect(manageMatch?.[1]).toBeTruthy();
    expect(unsubscribeMatch?.[1]).toBeTruthy();
    expect(manageMatch?.[1]).not.toBe(unsubscribeMatch?.[1]);
    expect(verifyAboToken(manageMatch?.[1], "manage", KEYS, NOW).ok).toBe(true);
    expect(
      verifyAboToken(unsubscribeMatch?.[1], "unsubscribe", KEYS, NOW).ok,
    ).toBe(true);
  });

  it("records malformed due datetimes instead of skipping silently", async () => {
    const store = makeStore([
      confirmedRecord({
        id: ABO_MALFORMED_DUE,
        naechsterLaufAm: "2026-09-15T07:00:00.000Z",
      }),
      confirmedRecord({ id: ABO_OK, email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    pb.listDue = vi.fn(async () => [
      confirmedRecord({
        id: ABO_MALFORMED_DUE,
        naechsterLaufAm: "2026-09-15T07:00:00.000Z",
      }),
      confirmedRecord({ id: ABO_OK, email: "other@example.org" }),
    ]);
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: ABO_MALFORMED_DUE,
      class: "InvalidRecordError",
    });
    expect(summary.ok).toBe(false);
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("preserves pending cleanup and bounce summary when dataset load fails", async () => {
    const olderThanSeven = new Date(NOW.getTime() - SEVEN_DAYS_MS - 1)
      .toISOString()
      .replace("T", " ");
    const store = makeStore([
      {
        ...confirmedRecord({ id: "delete-me" }),
        bestaetigtAm: null,
        created: olderThanSeven,
      },
    ]);
    const pollBounces = vi.fn(async () => ({
      fetched: 2,
      deleted: 1,
      quarantined: 0,
      errors: 0,
      truncated: 0,
    }));
    const loadEntities = vi.fn(() => {
      throw new Error("dataset missing");
    });
    const deps = makeDeps(store, { pollBounces, loadEntities });

    const summary = await runAboBatch(deps);

    expect(store.records.has("delete-me")).toBe(false);
    expect(summary.pendingDeleted).toBe(1);
    expect(summary.bounces).toEqual({
      fetched: 2,
      deleted: 1,
      quarantined: 0,
      errors: 0,
      truncated: 0,
    });
    expect(summary.globalError).toBe("dataset_load_failed");
    expect(summary.ok).toBe(false);
    expect(summary.dueScanned).toBe(0);
  });

  it("delivers using freshly leased email after acquire", async () => {
    const store = makeStore([confirmedRecord({ email: "old@example.org" })]);
    const pb = makePb(store);
    pb.get = vi.fn(async (id: string) => {
      const record = store.records.get(id);
      if (!record) {
        throw new Error("PocketBase request failed with status 404");
      }
      return {
        ...record,
        email: "leased@example.org",
        versandLeaseToken: "worker-a",
      };
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    await runAboBatch(deps);

    expect(mail.send).toHaveBeenCalledWith(
      expect.objectContaining({ to: "leased@example.org" }),
    );
  });

  it("skips benignly when leased record is no longer due after acquire", async () => {
    const store = makeStore([confirmedRecord()]);
    const pb = makePb(store);
    pb.get = vi.fn(async (id: string) => {
      const record = store.records.get(id);
      if (!record) {
        throw new Error("PocketBase request failed with status 404");
      }
      return {
        ...record,
        email: "changed@example.org",
        naechsterLaufAm: nextDueAfter(NOW, "woechentlich")
          .toISOString()
          .replace("T", " "),
        versandLeaseToken: "worker-a",
      };
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.skippedLease).toBe(1);
    expect(summary.ok).toBe(true);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("records InvalidRecordError when leased row has malformed next due", async () => {
    const store = makeStore([confirmedRecord()]);
    const pb = makePb(store);
    pb.get = vi.fn(async (id: string) => {
      const record = store.records.get(id);
      if (!record) {
        throw new Error("PocketBase request failed with status 404");
      }
      return {
        ...record,
        naechsterLaufAm: "2026-09-15T07:00:00.000Z",
        versandLeaseToken: "worker-a",
      };
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: PRIMARY_ABO_ID,
      class: "InvalidRecordError",
    });
    expect(summary.ok).toBe(false);
    expect(summary.skippedLease).toBe(0);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it("keeps generated bounce envelope within RFC 5321 limits for batch delivery", async () => {
    const store = makeStore([confirmedRecord()]);
    const sent: AboMailMessage[] = [];
    const mail = {
      send: vi.fn(async (message: AboMailMessage) => {
        sent.push(message);
      }),
    };
    const deps = makeDeps(store, { mail, entities: [entity()] });

    await runAboBatch(deps);

    const envelopeFrom = sent[0]?.envelopeFrom ?? "";
    const localPart = envelopeFrom.split("@")[0] ?? "";
    expect(Buffer.byteLength(localPart, "utf8")).toBeLessThanOrEqual(64);
    expect(Buffer.byteLength(envelopeFrom, "utf8")).toBeLessThanOrEqual(254);
  });
});

describe("computeDeliveryKey", () => {
  it("is deterministic for the same Abo and window", () => {
    const after = new Date("2026-09-01T10:00:00.000Z");
    expect(computeDeliveryKey(PRIMARY_ABO_ID, after, BUILD_INSTANT)).toBe(
      computeDeliveryKey(PRIMARY_ABO_ID, after, BUILD_INSTANT),
    );
    expect(
      computeDeliveryKey(PRIMARY_ABO_ID, after, BUILD_INSTANT),
    ).not.toContain("@");
  });
});

describe("ABO_SMTP_TIMEOUT_MS", () => {
  it("stays comfortably below the five-minute lease TTL", () => {
    expect(ABO_SMTP_TIMEOUT_MS.connectionTimeout).toBeLessThan(LEASE_TTL_MS);
    expect(ABO_SMTP_TIMEOUT_MS.greetingTimeout).toBeLessThan(LEASE_TTL_MS);
    expect(ABO_SMTP_TIMEOUT_MS.socketTimeout).toBeLessThan(LEASE_TTL_MS);
  });
});

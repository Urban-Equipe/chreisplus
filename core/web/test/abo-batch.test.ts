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
};

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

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
    id: "abo1",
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
      return { fetched: 1, deleted: 1, quarantined: 0, errors: 0 };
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
    const record = store.records.get("abo1");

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
      confirmedRecord({ id: "abo-fail" }),
      confirmedRecord({
        id: "abo-ok",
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

    expect(store.records.get("abo-fail")?.letztePruefungAm).toBe(
      "2026-09-01 10:00:00.000Z",
    );
    expect(store.records.get("abo-fail")?.letzterVersandAm).toBeNull();
    expect(store.records.get("abo-ok")?.letztePruefungAm).toBe(
      BUILD_INSTANT.toISOString(),
    );
    expect(
      summary.errors.some(
        (error) => "aboId" in error && error.aboId === "abo-fail",
      ),
    ).toBe(true);
    expect(summary.ok).toBe(false);
  });

  it("advances rolling state after SMTP acceptance", async () => {
    const store = makeStore([confirmedRecord()]);
    const deps = makeDeps(store, { entities: [entity()] });

    await runAboBatch(deps);
    const record = store.records.get("abo1");
    const deliveryKey = computeDeliveryKey(
      "abo1",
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

  it("uses deterministic Message-ID and signed bounce envelope for the comparison window", async () => {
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
    const deliveryKey = computeDeliveryKey("abo1", after, BUILD_INSTANT);
    const expectedMessageId = digestMessageId(deliveryKey, BOUNCE.domain);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.messageId).toBe(expectedMessageId);
    expect(sent[0]?.envelopeFrom).toMatch(new RegExp(`^${BOUNCE.local}\\+`));
    const token = sent[0]?.envelopeFrom?.slice(
      BOUNCE.local.length + 1,
      sent[0]?.envelopeFrom?.indexOf("@"),
    );
    expect(token).toBeTruthy();
    if (!token) {
      throw new Error("expected bounce token");
    }
    const verified = verifyAboToken(token, "bounce", KEYS, NOW);
    expect(verified.ok).toBe(true);
    if (verified.ok) {
      expect(verified.payload.aboId).toBe("abo1");
      expect(verified.payload.deliveryKey).toBe(deliveryKey);
    }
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
    expect(store.records.get("abo1")?.letztePruefungAm).toBe(
      "2026-09-01 10:00:00.000Z",
    );
    expect(summary.errors[0]?.class).toBe("PersistenceError");
    expect(summary.atLeastOnceRisk).toBe(1);
  });

  it("summarizes IDs, counts, and error classes without personal data", async () => {
    const store = makeStore([
      confirmedRecord({ id: "abo-good" }),
      confirmedRecord({
        id: "abo-bad-filter",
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
        (error) => "aboId" in error && error.aboId === "abo-bad-filter",
      ),
    ).toBe(true);
    assertSummarySafe(summary);
  });

  it("isolates DigestEntityError by Abo ID and entity ID only", async () => {
    const store = makeStore([confirmedRecord({ id: "abo-bad-entity" })]);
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
        aboId: "abo-bad-entity",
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
      return { fetched: 1, deleted: 0, quarantined: 0, errors: 0 };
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
        id: "abo-boundary",
        letztePruefungAm: "2026-09-08 08:00:00.000Z",
      }),
      confirmedRecord({ id: "abo-ok" }),
    ]);
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: "abo-boundary",
      class: "BoundaryError",
    });
    expect(store.records.get("abo-boundary")?.letztePruefungAm).toBe(
      "2026-09-08 08:00:00.000Z",
    );
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("continues after acquireLease failure on the first due row", async () => {
    const store = makeStore([
      confirmedRecord({ id: "abo-fail-lease" }),
      confirmedRecord({ id: "abo-ok", email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    const originalAcquire = pb.acquireLease;
    pb.acquireLease = vi.fn(async (id, token) => {
      if (id === "abo-fail-lease") {
        throw new Error("lease down");
      }
      return originalAcquire(id, token);
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: "abo-fail-lease",
      class: "LeaseError",
    });
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("continues after get failure on the first due row", async () => {
    const store = makeStore([
      confirmedRecord({ id: "abo-fail-get" }),
      confirmedRecord({ id: "abo-ok", email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    const originalGet = pb.get;
    pb.get = vi.fn(async (id) => {
      if (id === "abo-fail-get") {
        throw new Error("get down");
      }
      return originalGet(id);
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: "abo-fail-get",
      class: "LeaseError",
    });
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("continues after grace reset failure on the first due row", async () => {
    const store = makeStore([
      confirmedRecord({ id: "abo-fail-grace" }),
      confirmedRecord({ id: "abo-ok", email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    pb.resetGraceStreak = vi.fn(async (id) => {
      if (id === "abo-fail-grace") {
        throw new Error("grace down");
      }
      return { reset: false };
    });
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: "abo-fail-grace",
      class: "GraceResetError",
    });
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("continues after no-hit patch failure on the first due row", async () => {
    const store = makeStore([
      confirmedRecord({ id: "abo-fail-patch" }),
      confirmedRecord({
        id: "abo-ok",
        email: "other@example.org",
        naechsterLaufAm: "2026-09-08 07:00:00.000Z",
      }),
    ]);
    const pb = makePb(store);
    const originalPatch = pb.patch;
    pb.patch = vi.fn(async (id, data) => {
      if (id === "abo-fail-patch" && "naechsterLaufAm" in data) {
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
      aboId: "abo-fail-patch",
      class: "PersistenceError",
    });
    expect(store.records.get("abo-ok")?.letztePruefungAm).toBe(
      BUILD_INSTANT.toISOString(),
    );
  });

  it("records release failure without replacing the primary SMTP error", async () => {
    const store = makeStore([confirmedRecord({ id: "abo-release-fail" })]);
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

    expect(summary.errors).toContainEqual({
      aboId: "abo-release-fail",
      class: "SmtpError",
    });
    expect(summary.errors).toContainEqual({
      aboId: "abo-release-fail",
      class: "ReleaseError",
    });
  });

  it("increments skippedLease when renew fails and continues other rows", async () => {
    const store = makeStore([
      confirmedRecord({ id: "abo-slow" }),
      confirmedRecord({ id: "abo-ok", email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    pb.renewLease = vi.fn(async (id) =>
      id === "abo-slow" ? { renewed: false } : { renewed: true },
    );
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.skippedLease).toBe(1);
    expect(mail.send).toHaveBeenCalledOnce();
  });

  it("increments skippedLease when acquire is denied and continues", async () => {
    const store = makeStore([
      confirmedRecord({ id: "abo-busy" }),
      confirmedRecord({ id: "abo-ok", email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    const originalAcquire = pb.acquireLease;
    pb.acquireLease = vi.fn(async (id, token) => {
      if (id === "abo-busy") {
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
    const store = makeStore([confirmedRecord({ id: "abo-slow" })]);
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
    const store = makeStore([confirmedRecord({ id: "abo-ok" })]);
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
        id: "abo-malformed-due",
        naechsterLaufAm: "2026-09-15T07:00:00.000Z",
      }),
      confirmedRecord({ id: "abo-ok", email: "other@example.org" }),
    ]);
    const pb = makePb(store);
    pb.listDue = vi.fn(async () => [
      confirmedRecord({
        id: "abo-malformed-due",
        naechsterLaufAm: "2026-09-15T07:00:00.000Z",
      }),
      confirmedRecord({ id: "abo-ok", email: "other@example.org" }),
    ]);
    const mail = { send: vi.fn() };
    const deps = makeDeps(store, { pb, mail, entities: [entity()] });

    const summary = await runAboBatch(deps);

    expect(summary.errors).toContainEqual({
      aboId: "abo-malformed-due",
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
    });
    expect(summary.globalError).toBe("dataset_load_failed");
    expect(summary.ok).toBe(false);
    expect(summary.dueScanned).toBe(0);
  });
});

describe("computeDeliveryKey", () => {
  it("is deterministic for the same Abo and window", () => {
    const after = new Date("2026-09-01T10:00:00.000Z");
    expect(computeDeliveryKey("abo1", after, BUILD_INSTANT)).toBe(
      computeDeliveryKey("abo1", after, BUILD_INSTANT),
    );
    expect(computeDeliveryKey("abo1", after, BUILD_INSTANT)).not.toContain("@");
  });
});

describe("ABO_SMTP_TIMEOUT_MS", () => {
  it("stays comfortably below the five-minute lease TTL", () => {
    expect(ABO_SMTP_TIMEOUT_MS.connectionTimeout).toBeLessThan(LEASE_TTL_MS);
    expect(ABO_SMTP_TIMEOUT_MS.greetingTimeout).toBeLessThan(LEASE_TTL_MS);
    expect(ABO_SMTP_TIMEOUT_MS.socketTimeout).toBeLessThan(LEASE_TTL_MS);
  });
});

import { describe, expect, it, vi } from "vitest";

import {
  aboScopeHeading,
  parseAboFilter,
} from "../src/lib/abo/canonical-filter";
import type { AboMailSender } from "../src/lib/abo/mail";
import { nextDueAfter } from "../src/lib/abo/schedule";
import {
  type ConfirmDeps,
  confirmAbo,
  handleSubscribe,
  inspectConfirmation,
  type SubscribeDeps,
} from "../src/lib/abo/subscribe";
import { ABO_CONFIRM_TTL_MS, signAboToken } from "../src/lib/abo/token";
import type { AboRecord } from "../src/lib/abo/types";
import {
  type SubscribeValidationConfig,
  validateSubscribeForm,
} from "../src/lib/abo/validate";
import { HONEYPOT_FIELD } from "../src/lib/meldung/honeypot";
import type { RateLimitStore } from "../src/lib/meldung/rate-limit";

const NOW = new Date("2026-09-08T10:00:00.000Z");
const KEYS = {
  current: { id: "k2", secret: "b".repeat(64) },
  previous: { id: "k1", secret: "a".repeat(64) },
};

const CONFIG: SubscribeValidationConfig = {
  allowedKeys: new Set(["food", "make"]),
  quartierSlugs: new Set(["wipkingen"]),
  allowedKreis: new Set(),
};

function scopeFor(path: string): string {
  const state = parseAboFilter(
    1,
    path,
    CONFIG.allowedKeys,
    CONFIG.quartierSlugs,
    CONFIG.allowedKreis,
  );
  if (!state) return "Alle neuen Einträge";
  const labels = new Map([
    ["food", "Essen"],
    ["make", "Machen"],
  ]);
  const quartiers = new Map([["wipkingen", "Wipkingen"]]);
  return aboScopeHeading(state, labels, quartiers);
}

function pendingRecord(overrides: Partial<AboRecord> = {}): AboRecord {
  return {
    id: "abo1",
    email: "person@example.org",
    filterPath: "/aktivitaet/kategorie/food/",
    filterVersion: 1,
    frequenz: "woechentlich",
    bestaetigtAm: null,
    letztePruefungAm: null,
    letzterVersandAm: null,
    naechsterLaufAm: null,
    hardBounces: 0,
    letzterVersandSchluessel: null,
    letzterHardBounceSchluessel: null,
    versandLeaseToken: null,
    versandLeaseBis: null,
    ersetztAboId: null,
    created: "2026-09-08T09:00:00.000Z",
    updated: "2026-09-08T09:00:00.000Z",
    ...overrides,
  };
}

function confirmTokenFor(aboId: string, issuedAt = NOW): string {
  return signAboToken(
    {
      aboId,
      purpose: "confirm",
      issuedAt,
      expiresAt: new Date(issuedAt.getTime() + ABO_CONFIRM_TTL_MS),
    },
    KEYS,
  );
}

function makeSubscribeDeps(
  overrides: Partial<SubscribeDeps> = {},
): SubscribeDeps {
  const rateLimit: RateLimitStore = {
    hit: vi.fn().mockReturnValue(true),
  };
  return {
    pb: {
      create: vi.fn().mockResolvedValue(pendingRecord()),
      findExact: vi.fn().mockResolvedValue(null),
      get: vi.fn(),
      patch: vi.fn(),
      confirm: vi.fn(),
      delete: vi.fn(),
      listPendingBefore: vi.fn(),
      listDue: vi.fn(),
      acquireLease: vi.fn(),
      releaseLease: vi.fn(),
      renewLease: vi.fn(),
      applyHardBounce: vi.fn(),
      resetGraceStreak: vi.fn(),
    },
    mail: {
      send: vi.fn().mockResolvedValue(undefined),
    } satisfies AboMailSender,
    keys: KEYS,
    rateLimit,
    rateLimitSalt: "salt",
    now: () => NOW,
    publicOrigin: "https://stadt.example.org",
    base: "/",
    smtpFrom: "noreply@example.org",
    resolveScope: scopeFor,
    validationConfig: CONFIG,
    ...overrides,
  };
}

function makeConfirmDeps(overrides: Partial<ConfirmDeps> = {}): ConfirmDeps {
  return {
    pb: {
      create: vi.fn(),
      findExact: vi.fn(),
      get: vi.fn().mockResolvedValue(pendingRecord()),
      confirm: vi.fn().mockResolvedValue({
        activated: true,
        bestaetigtAm: NOW.toISOString(),
        letztePruefungAm: NOW.toISOString(),
        naechsterLaufAm: nextDueAfter(NOW, "woechentlich").toISOString(),
        ersetztAboId: null,
        frequenz: "woechentlich" as const,
      }),
      patch: vi.fn(),
      delete: vi.fn().mockResolvedValue(undefined),
      listPendingBefore: vi.fn(),
      listDue: vi.fn(),
      acquireLease: vi.fn(),
      releaseLease: vi.fn(),
      renewLease: vi.fn(),
      applyHardBounce: vi.fn(),
      resetGraceStreak: vi.fn(),
    },
    keys: KEYS,
    now: () => NOW,
    resolveScope: scopeFor,
    cadenceLabel: (f) => (f === "woechentlich" ? "wöchentlich" : "monatlich"),
    ...overrides,
  };
}

const validFields = {
  email: "person@example.org",
  frequenz: "woechentlich",
  filter_pfad: "/aktivitaet/kategorie/food/",
  filter_version: "1",
  [HONEYPOT_FIELD]: "",
};

describe("validateSubscribeForm", () => {
  it("accepts canonical fields", () => {
    expect(validateSubscribeForm(validFields, CONFIG)).toEqual({
      ok: true,
      value: {
        email: "person@example.org",
        frequenz: "woechentlich",
        filterPath: "/aktivitaet/kategorie/food/",
        filterVersion: 1,
      },
    });
  });

  it("rejects invalid email, frequency, version, and path", () => {
    expect(
      validateSubscribeForm({ ...validFields, email: "bad" }, CONFIG).ok,
    ).toBe(false);
    expect(
      validateSubscribeForm({ ...validFields, frequenz: "daily" }, CONFIG).ok,
    ).toBe(false);
    expect(
      validateSubscribeForm({ ...validFields, filter_version: "2" }, CONFIG).ok,
    ).toBe(false);
    expect(
      validateSubscribeForm(
        { ...validFields, filter_pfad: "/aktivitaet/kategorie/unknown/" },
        CONFIG,
      ).ok,
    ).toBe(false);
  });

  it("caps email and path lengths before parsing", () => {
    expect(
      validateSubscribeForm(
        { ...validFields, email: `${"a".repeat(300)}@example.org` },
        CONFIG,
      ).ok,
    ).toBe(false);
    expect(
      validateSubscribeForm(
        { ...validFields, filter_pfad: `/${"x".repeat(500)}/` },
        CONFIG,
      ).ok,
    ).toBe(false);
  });

  it("rejects non-canonical filter_pfad bytes without trimming", () => {
    expect(
      validateSubscribeForm(
        { ...validFields, filter_pfad: " /aktivitaet/kategorie/food/" },
        CONFIG,
      ).ok,
    ).toBe(false);
    expect(
      validateSubscribeForm(
        { ...validFields, filter_pfad: "/aktivitaet/kategorie/food/ " },
        CONFIG,
      ).ok,
    ).toBe(false);
    expect(
      validateSubscribeForm(
        { ...validFields, filter_pfad: "/aktivitaet/kategorie/food/\t" },
        CONFIG,
      ).ok,
    ).toBe(false);
    expect(
      validateSubscribeForm(
        { ...validFields, filter_pfad: "/aktivitaet/kategorie/food/\n" },
        CONFIG,
      ).ok,
    ).toBe(false);
  });
});

describe("handleSubscribe", () => {
  it("stores pending and sends confirmation without activating", async () => {
    const deps = makeSubscribeDeps();
    const result = await handleSubscribe(
      { fields: validFields, ip: "1.2.3.4" },
      deps,
    );

    expect(result).toEqual({ kind: "generic-success" });
    expect(deps.pb.create).toHaveBeenCalledWith(
      expect.objectContaining({
        bestaetigtAm: null,
        email: "person@example.org",
        filterPath: "/aktivitaet/kategorie/food/",
        filterVersion: 1,
      }),
    );
    expect(deps.mail.send).toHaveBeenCalledOnce();
  });

  it("returns generic success for honeypot without side effects", async () => {
    const deps = makeSubscribeDeps();
    const result = await handleSubscribe(
      {
        fields: { ...validFields, [HONEYPOT_FIELD]: "bot" },
        ip: "1.2.3.4",
      },
      deps,
    );

    expect(result).toEqual({ kind: "generic-success" });
    expect(deps.rateLimit.hit).not.toHaveBeenCalled();
    expect(deps.pb.create).not.toHaveBeenCalled();
    expect(deps.mail.send).not.toHaveBeenCalled();
  });

  it("returns generic success when rate limited or invalid", async () => {
    const limited = makeSubscribeDeps({
      rateLimit: { hit: vi.fn().mockReturnValue(false) },
    });
    expect(
      await handleSubscribe({ fields: validFields, ip: "1.2.3.4" }, limited),
    ).toEqual({ kind: "generic-success" });
    expect(limited.pb.create).not.toHaveBeenCalled();

    const deps = makeSubscribeDeps();
    expect(
      await handleSubscribe(
        { fields: { ...validFields, email: "bad" }, ip: "1.2.3.4" },
        deps,
      ),
    ).toEqual({ kind: "generic-success" });
    expect(deps.pb.create).not.toHaveBeenCalled();
  });

  it("resends confirmation for pending duplicate and management mail when confirmed", async () => {
    const pending = pendingRecord();
    const confirmed = pendingRecord({
      id: "abo2",
      bestaetigtAm: "2026-09-01T10:00:00.000Z",
    });

    const pendingDeps = makeSubscribeDeps({
      pb: {
        ...makeSubscribeDeps().pb,
        findExact: vi.fn().mockResolvedValue(pending),
      },
    });
    expect(
      await handleSubscribe(
        { fields: validFields, ip: "1.2.3.4" },
        pendingDeps,
      ),
    ).toEqual({ kind: "generic-success" });
    expect(pendingDeps.pb.create).not.toHaveBeenCalled();
    expect(pendingDeps.mail.send).toHaveBeenCalledOnce();

    const confirmedDeps = makeSubscribeDeps({
      pb: {
        ...makeSubscribeDeps().pb,
        findExact: vi.fn().mockResolvedValue(confirmed),
      },
    });
    expect(
      await handleSubscribe(
        { fields: validFields, ip: "1.2.3.4" },
        confirmedDeps,
      ),
    ).toEqual({ kind: "generic-success" });
    expect(confirmedDeps.pb.create).not.toHaveBeenCalled();
    expect(confirmedDeps.mail.send).toHaveBeenCalledOnce();
  });

  it("recovers from concurrent unique-index create races", async () => {
    const existing = pendingRecord();
    const create = vi
      .fn()
      .mockRejectedValueOnce(
        new Error("PocketBase request failed with status 400"),
      );
    const findExact = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existing);
    const deps = makeSubscribeDeps({
      pb: {
        ...makeSubscribeDeps().pb,
        create,
        findExact,
      },
    });

    expect(
      await handleSubscribe({ fields: validFields, ip: "1.2.3.4" }, deps),
    ).toEqual({ kind: "generic-success" });
    expect(create).toHaveBeenCalledOnce();
    expect(findExact).toHaveBeenCalledTimes(2);
    expect(deps.mail.send).toHaveBeenCalledOnce();
  });

  it("keeps pending state when confirmation mail fails", async () => {
    const deps = makeSubscribeDeps({
      mail: { send: vi.fn().mockRejectedValue(new Error("smtp down")) },
    });
    expect(
      await handleSubscribe({ fields: validFields, ip: "1.2.4" }, deps),
    ).toEqual({ kind: "generic-success" });
    expect(deps.pb.create).toHaveBeenCalledOnce();
  });
});

describe("confirmation", () => {
  it("GET inspection never confirms and POST establishes the first boundary", async () => {
    const token = confirmTokenFor("abo1");
    const deps = makeConfirmDeps();

    await inspectConfirmation(token, deps);
    expect(deps.pb.confirm).not.toHaveBeenCalled();

    await confirmAbo(token, deps);
    expect(deps.pb.confirm).toHaveBeenCalledWith(
      "abo1",
      expect.objectContaining({
        bestaetigtAm: "2026-09-08T10:00:00.000Z",
        letztePruefungAm: "2026-09-08T10:00:00.000Z",
        naechsterLaufAm: nextDueAfter(NOW, "woechentlich").toISOString(),
      }),
    );
  });

  it("samples now() once per confirmation request", async () => {
    const token = confirmTokenFor("abo1");
    const now = vi.fn(() => NOW);
    const deps = makeConfirmDeps({ now });
    await confirmAbo(token, deps);
    expect(now).toHaveBeenCalledOnce();
  });

  it("rejects purpose mismatch, expiry, and missing rows", async () => {
    const manageToken = signAboToken(
      { aboId: "abo1", purpose: "manage", issuedAt: NOW },
      KEYS,
    );
    const deps = makeConfirmDeps();
    expect(await inspectConfirmation(manageToken, deps)).toEqual({
      kind: "invalid",
    });

    const expired = signAboToken(
      {
        aboId: "abo1",
        purpose: "confirm",
        issuedAt: new Date("2026-08-01T10:00:00.000Z"),
        expiresAt: new Date("2026-08-08T10:00:00.000Z"),
      },
      KEYS,
    );
    expect(await inspectConfirmation(expired, deps)).toEqual({
      kind: "invalid",
    });

    const token = confirmTokenFor("missing");
    const missingDeps = makeConfirmDeps({
      pb: {
        ...makeConfirmDeps().pb,
        get: vi
          .fn()
          .mockRejectedValue(
            new Error("PocketBase request failed with status 404"),
          ),
      },
    });
    expect(await confirmAbo(token, missingDeps)).toEqual({ kind: "invalid" });
  });

  it("deletes ersetztAboId after activation and retries on idempotent replay", async () => {
    const token = confirmTokenFor("new-abo");
    const replacement = pendingRecord({
      id: "new-abo",
      ersetztAboId: "old-abo",
    });
    const confirmedReplacement = pendingRecord({
      id: "new-abo",
      bestaetigtAm: NOW.toISOString(),
      letztePruefungAm: NOW.toISOString(),
      naechsterLaufAm: nextDueAfter(NOW, "woechentlich").toISOString(),
      ersetztAboId: "old-abo",
    });

    const deleteMock = vi.fn().mockResolvedValue(undefined);
    const confirm = vi
      .fn()
      .mockResolvedValueOnce({
        activated: true,
        bestaetigtAm: NOW.toISOString(),
        letztePruefungAm: NOW.toISOString(),
        naechsterLaufAm: nextDueAfter(NOW, "woechentlich").toISOString(),
        ersetztAboId: "old-abo",
        frequenz: "woechentlich" as const,
      })
      .mockResolvedValueOnce({
        activated: false,
        bestaetigtAm: NOW.toISOString(),
        letztePruefungAm: NOW.toISOString(),
        naechsterLaufAm: nextDueAfter(NOW, "woechentlich").toISOString(),
        ersetztAboId: "old-abo",
        frequenz: "woechentlich" as const,
      });
    const get = vi
      .fn()
      .mockResolvedValueOnce(replacement)
      .mockResolvedValueOnce(confirmedReplacement);
    const deps = makeConfirmDeps({
      pb: {
        ...makeConfirmDeps().pb,
        get,
        confirm,
        delete: deleteMock,
      },
    });

    await confirmAbo(token, deps);
    expect(deleteMock).toHaveBeenCalledWith("old-abo");

    deleteMock.mockRejectedValueOnce(
      new Error("PocketBase request failed with status 404"),
    );
    expect(await confirmAbo(token, deps)).toEqual({
      kind: "already-confirmed",
      scope: expect.any(String),
      cadence: "wöchentlich",
    });
    expect(deleteMock).toHaveBeenCalledTimes(2);
  });

  it("returns already-confirmed via transactional replay without re-activating", async () => {
    const token = confirmTokenFor("abo1");
    const confirmed = pendingRecord({
      bestaetigtAm: "2026-09-01T10:00:00.000Z",
      letztePruefungAm: "2026-09-01T10:00:00.000Z",
    });
    const confirm = vi.fn().mockResolvedValue({
      activated: false,
      bestaetigtAm: "2026-09-01T10:00:00.000Z",
      letztePruefungAm: "2026-09-01T10:00:00.000Z",
      naechsterLaufAm: nextDueAfter(NOW, "woechentlich").toISOString(),
      ersetztAboId: null,
      frequenz: "woechentlich" as const,
    });
    const deps = makeConfirmDeps({
      pb: {
        ...makeConfirmDeps().pb,
        get: vi.fn().mockResolvedValue(confirmed),
        confirm,
      },
    });

    expect(await confirmAbo(token, deps)).toEqual({
      kind: "already-confirmed",
      scope: expect.any(String),
      cadence: "wöchentlich",
    });
    expect(confirm).toHaveBeenCalledOnce();
  });
});

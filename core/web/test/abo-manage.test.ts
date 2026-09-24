import { describe, expect, it, vi } from "vitest";

import {
  aboScopeHeading,
  parseAboFilter,
} from "../src/lib/abo/canonical-filter";
import type { AboMailSender } from "../src/lib/abo/mail";
import {
  changeFrequency,
  deleteAbo,
  inspectManagedAbo,
  inspectUnsubscribe,
  type ManageDeps,
  startEmailReplacement,
} from "../src/lib/abo/manage";
import { nextDueAfter } from "../src/lib/abo/schedule";
import { signAboToken } from "../src/lib/abo/token";
import type { AboRecord } from "../src/lib/abo/types";
import type { SubscribeValidationConfig } from "../src/lib/abo/validate";
import {
  REPLACEMENT_NEUTRAL_MESSAGE,
  resolveVerwaltenPostView,
} from "../src/pages/de/abo/verwalten.handlers";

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

function confirmedRecord(overrides: Partial<AboRecord> = {}): AboRecord {
  return {
    id: "abo1",
    email: "person@example.org",
    filterPath: "/aktivitaet/kategorie/food/",
    filterVersion: 1,
    frequenz: "woechentlich",
    bestaetigtAm: "2026-09-01T10:00:00.000Z",
    letztePruefungAm: "2026-09-01T10:00:00.000Z",
    naechsterLaufAm: nextDueAfter(
      new Date("2026-09-01T10:00:00.000Z"),
      "woechentlich",
    ).toISOString(),
    letzterVersandAm: null,
    hardBounces: 0,
    letzterVersandSchluessel: null,
    letzterHardBounceSchluessel: null,
    versandLeaseToken: null,
    versandLeaseBis: null,
    ersetztAboId: null,
    created: "2026-09-01T09:00:00.000Z",
    updated: "2026-09-01T09:00:00.000Z",
    ...overrides,
  };
}

function manageTokenFor(aboId: string, issuedAt = NOW): string {
  return signAboToken({ aboId, purpose: "manage", issuedAt }, KEYS);
}

function unsubscribeTokenFor(aboId: string, issuedAt = NOW): string {
  return signAboToken({ aboId, purpose: "unsubscribe", issuedAt }, KEYS);
}

function makeManageDeps(overrides: Partial<ManageDeps> = {}): ManageDeps {
  return {
    pb: {
      create: vi.fn(),
      findExact: vi.fn().mockResolvedValue(null),
      get: vi.fn().mockResolvedValue(confirmedRecord()),
      confirm: vi.fn(),
      patch: vi
        .fn()
        .mockImplementation(async (id, data) =>
          confirmedRecord({ id, ...data }),
        ),
      delete: vi.fn().mockResolvedValue(undefined),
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
    now: () => NOW,
    publicOrigin: "https://stadt.example.org",
    base: "/",
    smtpFrom: "noreply@example.org",
    resolveScope: scopeFor,
    cadenceLabel: (f) => (f === "woechentlich" ? "wöchentlich" : "monatlich"),
    ...overrides,
  };
}

describe("inspectManagedAbo", () => {
  it("loads exact scope without mutating", async () => {
    const deps = makeManageDeps();
    const token = manageTokenFor("abo1");

    const result = await inspectManagedAbo(token, deps);

    expect(result).toEqual({
      kind: "valid",
      scope: expect.any(String),
      cadence: "wöchentlich",
      email: "person@example.org",
      token,
      unsubscribeToken: expect.any(String),
    });
    expect(deps.pb.patch).not.toHaveBeenCalled();
    expect(deps.pb.create).not.toHaveBeenCalled();
    expect(deps.pb.delete).not.toHaveBeenCalled();
  });

  it("rejects purpose mismatch and missing rows", async () => {
    const unsubscribe = unsubscribeTokenFor("abo1");
    const deps = makeManageDeps();
    expect(await inspectManagedAbo(unsubscribe, deps)).toEqual({
      kind: "invalid",
    });

    const token = manageTokenFor("missing");
    const missingDeps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi
          .fn()
          .mockRejectedValue(
            new Error("PocketBase request failed with status 404"),
          ),
      },
    });
    expect(await inspectManagedAbo(token, missingDeps)).toEqual({
      kind: "invalid",
    });
  });
});

describe("changeFrequency", () => {
  it("preserves letztePruefungAm and recomputes next due", async () => {
    const record = confirmedRecord({
      letztePruefungAm: "2026-08-20T10:00:00.000Z",
    });
    const patch = vi
      .fn()
      .mockResolvedValue(confirmedRecord({ frequenz: "monatlich" }));
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact: vi.fn().mockResolvedValue(null),
        patch,
      },
    });

    const result = await changeFrequency(
      manageTokenFor("abo1"),
      "monatlich",
      deps,
    );

    expect(result.kind).toBe("updated");
    expect(patch).toHaveBeenCalledWith("abo1", {
      frequenz: "monatlich",
      naechsterLaufAm: nextDueAfter(NOW, "monatlich").toISOString(),
    });
    expect(patch.mock.calls[0]?.[1]).not.toHaveProperty("letztePruefungAm");
  });

  it("leaves both rows unchanged on exact collision", async () => {
    const record = confirmedRecord({ id: "abo1", frequenz: "woechentlich" });
    const other = confirmedRecord({
      id: "abo2",
      frequenz: "monatlich",
      email: "person@example.org",
    });
    const patch = vi.fn();
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact: vi.fn().mockResolvedValue(other),
        patch,
      },
    });

    expect(
      await changeFrequency(manageTokenFor("abo1"), "monatlich", deps),
    ).toEqual({ kind: "collision" });
    expect(patch).not.toHaveBeenCalled();
  });

  it("returns collision when concurrent patch leaves another row occupying identity", async () => {
    const record = confirmedRecord({ id: "abo1", frequenz: "woechentlich" });
    const other = confirmedRecord({
      id: "abo2",
      frequenz: "monatlich",
      email: "person@example.org",
    });
    const patch = vi
      .fn()
      .mockRejectedValue(
        new Error("PocketBase request failed with status 400"),
      );
    const findExact = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(other);
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact,
        patch,
      },
    });

    expect(
      await changeFrequency(manageTokenFor("abo1"), "monatlich", deps),
    ).toEqual({ kind: "collision" });
    expect(findExact).toHaveBeenCalledTimes(2);
    expect(patch).toHaveBeenCalledOnce();
  });

  it("rethrows unrelated PocketBase 400 responses", async () => {
    const record = confirmedRecord({ id: "abo1" });
    const patch = vi
      .fn()
      .mockRejectedValue(
        new Error("PocketBase request failed with status 400"),
      );
    const findExact = vi.fn().mockResolvedValue(null);
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact,
        patch,
      },
    });

    await expect(
      changeFrequency(manageTokenFor("abo1"), "monatlich", deps),
    ).rejects.toThrow("PocketBase request failed with status 400");
    expect(findExact).toHaveBeenCalledTimes(2);
  });
});

describe("startEmailReplacement", () => {
  it("keeps old active until replacement confirms", async () => {
    const record = confirmedRecord({ id: "abo1" });
    const create = vi.fn().mockResolvedValue(
      confirmedRecord({
        id: "replacement",
        email: "new@example.org",
        bestaetigtAm: null,
        ersetztAboId: "abo1",
      }),
    );
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact: vi.fn().mockResolvedValue(null),
        create,
        patch: vi.fn(),
      },
    });

    await startEmailReplacement(
      manageTokenFor("abo1"),
      "new@example.org",
      deps,
    );

    expect(deps.pb.patch).not.toHaveBeenCalledWith(
      "abo1",
      expect.objectContaining({ bestaetigtAm: null }),
    );
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "new@example.org",
        ersetztAboId: "abo1",
        bestaetigtAm: null,
        filterPath: record.filterPath,
        filterVersion: record.filterVersion,
        frequenz: record.frequenz,
      }),
    );
    expect(deps.mail.send).toHaveBeenCalledOnce();
  });

  it("resends confirmation mail for pending duplicate replacement", async () => {
    const record = confirmedRecord({ id: "abo1" });
    const duplicate = confirmedRecord({
      id: "abo-dup",
      email: "new@example.org",
      bestaetigtAm: null,
    });
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact: vi.fn().mockResolvedValue(duplicate),
        create: vi.fn(),
        patch: vi.fn(),
      },
    });

    const result = await startEmailReplacement(
      manageTokenFor("abo1"),
      "new@example.org",
      deps,
    );

    expect(result.kind).toBe("duplicate-resent");
    expect(deps.mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Bitte bestätigen Sie Ihr Mail-Abo",
        to: "new@example.org",
      }),
    );
  });

  it("resends management mail for confirmed duplicate replacement", async () => {
    const record = confirmedRecord({ id: "abo1" });
    const duplicate = confirmedRecord({
      id: "abo-dup",
      email: "new@example.org",
      bestaetigtAm: "2026-09-01T10:00:00.000Z",
    });
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact: vi.fn().mockResolvedValue(duplicate),
        create: vi.fn(),
        patch: vi.fn(),
      },
    });

    const result = await startEmailReplacement(
      manageTokenFor("abo1"),
      "new@example.org",
      deps,
    );

    expect(result.kind).toBe("duplicate-resent");
    expect(deps.mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: expect.stringMatching(/^Ihr Mail-Abo:/),
        to: "new@example.org",
      }),
    );
  });

  it("sends confirmation mail for fresh pending replacement", async () => {
    const record = confirmedRecord({ id: "abo1" });
    const create = vi.fn().mockResolvedValue(
      confirmedRecord({
        id: "replacement",
        email: "new@example.org",
        bestaetigtAm: null,
        ersetztAboId: "abo1",
      }),
    );
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact: vi.fn().mockResolvedValue(null),
        create,
        patch: vi.fn(),
      },
    });

    const result = await startEmailReplacement(
      manageTokenFor("abo1"),
      "new@example.org",
      deps,
    );

    expect(result.kind).toBe("started");
    expect(deps.mail.send).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: "Bitte bestätigen Sie Ihr Mail-Abo",
        to: "new@example.org",
      }),
    );
  });

  it("applies exact duplicate policy without touching the old row", async () => {
    const record = confirmedRecord({ id: "abo1" });
    const duplicate = confirmedRecord({
      id: "abo-dup",
      email: "new@example.org",
      bestaetigtAm: null,
    });
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact: vi.fn().mockResolvedValue(duplicate),
        create: vi.fn(),
        patch: vi.fn(),
      },
    });

    await startEmailReplacement(
      manageTokenFor("abo1"),
      "new@example.org",
      deps,
    );

    expect(deps.pb.create).not.toHaveBeenCalled();
    expect(deps.pb.patch).not.toHaveBeenCalled();
    expect(deps.mail.send).toHaveBeenCalledOnce();
  });

  it("leaves pending replacement when confirmation mail fails", async () => {
    const create = vi.fn().mockResolvedValue(
      confirmedRecord({
        id: "replacement",
        email: "new@example.org",
        bestaetigtAm: null,
        ersetztAboId: "abo1",
      }),
    );
    const deps = makeManageDeps({
      mail: { send: vi.fn().mockRejectedValue(new Error("smtp down")) },
      pb: {
        ...makeManageDeps().pb,
        findExact: vi.fn().mockResolvedValue(null),
        create,
        patch: vi.fn(),
      },
    });

    await startEmailReplacement(
      manageTokenFor("abo1"),
      "new@example.org",
      deps,
    );

    expect(create).toHaveBeenCalledOnce();
    expect(deps.pb.patch).not.toHaveBeenCalled();
  });
});

describe("unsubscribe", () => {
  it("GET unsubscribe never deletes; POST deletes only token subject", async () => {
    const deps = makeManageDeps();
    await inspectUnsubscribe(unsubscribeTokenFor("abo1"), deps);
    expect(deps.pb.delete).not.toHaveBeenCalled();

    await deleteAbo(unsubscribeTokenFor("abo1"), deps);
    expect(deps.pb.delete).toHaveBeenCalledWith("abo1");
    expect(deps.pb.delete).not.toHaveBeenCalledWith("abo2");
  });

  it("delete is idempotent when the row is already gone", async () => {
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        delete: vi
          .fn()
          .mockRejectedValue(
            new Error("PocketBase request failed with status 404"),
          ),
      },
    });

    expect(await deleteAbo(unsubscribeTokenFor("abo1"), deps)).toEqual({
      kind: "deleted",
    });
  });

  it("rejects manage tokens on unsubscribe routes", async () => {
    const deps = makeManageDeps();
    expect(await inspectUnsubscribe(manageTokenFor("abo1"), deps)).toEqual({
      kind: "invalid",
    });
    expect(await deleteAbo(manageTokenFor("abo1"), deps)).toEqual({
      kind: "invalid",
    });
  });
});

describe("replacement guidance copy", () => {
  const inspection = {
    kind: "valid" as const,
    scope: "Aktivitäten – Essen",
    cadence: "wöchentlich",
    email: "person@example.org",
    token: "tok",
    unsubscribeToken: "unsub",
  };

  async function postEmailReplacement(deps: ManageDeps) {
    const form = new FormData();
    form.set("token", manageTokenFor("abo1"));
    form.set("action", "email");
    form.set("email", "new@example.org");

    return resolveVerwaltenPostView(
      new Request("https://stadt.example.org/de/abo/verwalten/", {
        method: "POST",
        body: form,
      }),
      {
        inspectManagedAbo: (token, manageDeps) =>
          inspectManagedAbo(token, manageDeps),
        changeFrequency: (token, frequency, manageDeps) =>
          changeFrequency(token, frequency, manageDeps),
        startEmailReplacement: (token, email, manageDeps) =>
          startEmailReplacement(token, email, manageDeps),
        manageDeps: deps,
        publicOrigin: "https://stadt.example.org",
      },
    );
  }

  it("does not assert mail delivery in shared guidance", () => {
    expect(REPLACEMENT_NEUTRAL_MESSAGE.toLowerCase()).not.toContain("gesendet");
    expect(REPLACEMENT_NEUTRAL_MESSAGE.toLowerCase()).not.toContain(
      "geschickt",
    );
  });

  it("returns identical replacement-notified state for fresh, duplicate, and mail failure", async () => {
    const record = confirmedRecord({ id: "abo1" });
    const duplicate = confirmedRecord({
      id: "abo-dup",
      email: "new@example.org",
      bestaetigtAm: null,
    });

    const freshDeps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(
          confirmedRecord({
            id: "replacement",
            email: "new@example.org",
            bestaetigtAm: null,
            ersetztAboId: "abo1",
          }),
        ),
        patch: vi.fn(),
      },
    });
    const duplicateDeps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact: vi.fn().mockResolvedValue(duplicate),
        create: vi.fn(),
        patch: vi.fn(),
      },
    });
    const mailFailureDeps = makeManageDeps({
      mail: { send: vi.fn().mockRejectedValue(new Error("smtp down")) },
      pb: {
        ...makeManageDeps().pb,
        get: vi.fn().mockResolvedValue(record),
        findExact: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue(
          confirmedRecord({
            id: "replacement",
            email: "new@example.org",
            bestaetigtAm: null,
            ersetztAboId: "abo1",
          }),
        ),
        patch: vi.fn(),
      },
    });

    const freshView = await postEmailReplacement(freshDeps);
    const duplicateView = await postEmailReplacement(duplicateDeps);
    const mailFailureView = await postEmailReplacement(mailFailureDeps);

    for (const view of [freshView, duplicateView, mailFailureView]) {
      expect(view.state).toBe("replacement-notified");
    }
    expect(freshView).toMatchObject({
      state: "replacement-notified",
      scope: inspection.scope,
      cadence: inspection.cadence,
      email: record.email,
    });
    expect(duplicateView).toMatchObject({
      state: "replacement-notified",
      scope: inspection.scope,
      cadence: inspection.cadence,
      email: record.email,
    });
    expect(mailFailureView).toMatchObject({
      state: "replacement-notified",
      scope: inspection.scope,
      cadence: inspection.cadence,
      email: record.email,
    });
  });
});

describe("multiple Abos at one email", () => {
  it("frequency update affects only the token subject", async () => {
    const weekly = confirmedRecord({
      id: "abo1",
      frequenz: "woechentlich",
      filterPath: "/aktivitaet/kategorie/food/",
    });
    const monthly = confirmedRecord({
      id: "abo2",
      frequenz: "monatlich",
      filterPath: "/aktivitaet/kategorie/make/",
    });
    const patch = vi.fn().mockResolvedValue(monthly);
    const get = vi
      .fn()
      .mockImplementation(async (id: string) =>
        id === "abo2" ? monthly : weekly,
      );
    const deps = makeManageDeps({
      pb: {
        ...makeManageDeps().pb,
        get,
        findExact: vi.fn().mockResolvedValue(null),
        patch,
      },
    });

    await changeFrequency(manageTokenFor("abo2"), "woechentlich", deps);

    expect(patch).toHaveBeenCalledWith("abo2", expect.any(Object));
    expect(patch).not.toHaveBeenCalledWith("abo1", expect.any(Object));
  });
});

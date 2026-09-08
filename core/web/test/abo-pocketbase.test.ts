import { describe, expect, it, vi } from "vitest";

import { createAboClient } from "../src/lib/abo/pocketbase";
import type { AboPbConfig } from "../src/lib/abo/types";

const CONFIG: AboPbConfig = {
  baseUrl: "http://127.0.0.1:8090",
  collection: "abos",
  apiToken: "superuser-token",
};

function wireRecord(overrides: Record<string, unknown> = {}) {
  return {
    id: "abo-1",
    email: "a@example.org",
    filter_pfad: "/aktivitaet/",
    filter_version: 1,
    frequenz: "woechentlich",
    bestaetigt_am: null,
    letzte_pruefung_am: null,
    letzter_versand_am: null,
    naechster_lauf_am: null,
    hard_bounces: 0,
    letzter_versand_schluessel: "",
    letzter_hard_bounce_schluessel: "",
    versand_lease_token: "",
    versand_lease_bis: "",
    ersetzt_abo_id: "",
    created: "2026-09-08T10:00:00.000Z",
    updated: "2026-09-08T10:00:00.000Z",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("createAboClient", () => {
  it("sends Authorization on every request and never exposes the token in errors", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ items: [] }),
    );
    const client = createAboClient(CONFIG, fetchMock);

    await client.findExact({
      email: "a@example.org",
      filterVersion: 1,
      filterPath: "/",
      frequenz: "monatlich",
    });

    expect(fetchMock.mock.calls[0][1]?.headers).toMatchObject({
      Authorization: "superuser-token",
    });

    fetchMock.mockResolvedValueOnce(
      new Response('{"email":"secret@example.org"}', { status: 500 }),
    );
    await expect(client.get("abo-1")).rejects.toSatisfy((error: unknown) => {
      expect(String(error)).toMatch(/status 500/);
      expect(String(error)).not.toMatch(/secret@example.org/);
      return true;
    });
  });

  it("escapes quotes and backslashes in filter values", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [] }));
    const client = createAboClient(CONFIG, fetchMock);

    await client.findExact({
      email: String.raw`a"\@example.org`,
      filterVersion: 1,
      filterPath: String.raw`/path\"with\\slashes/`,
      frequenz: "woechentlich",
    });

    const filter = new URL(fetchMock.mock.calls[0][0] as string).searchParams.get(
      "filter",
    );
    expect(filter).toContain(String.raw`email = "a\"\\@example.org"`);
    expect(filter).toContain(
      String.raw`filter_pfad = "/path\\\"with\\\\slashes/"`,
    );
  });

  it("findExact filters on all four identity fields", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [] }));
    const client = createAboClient(CONFIG, fetchMock);

    await client.findExact({
      email: "a@example.org",
      filterVersion: 1,
      filterPath: "/aktivitaet/",
      frequenz: "woechentlich",
    });

    const filter = new URL(fetchMock.mock.calls[0][0] as string).searchParams.get(
      "filter",
    );
    expect(filter).toContain('email = "a@example.org"');
    expect(filter).toContain("filter_version = 1");
    expect(filter).toContain('filter_pfad = "/aktivitaet/"');
    expect(filter).toContain('frequenz = "woechentlich"');
  });

  it("maps wire records to typed AboRecord with explicit snake_case fields", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(wireRecord({ id: "abo-42" })));
    const client = createAboClient(CONFIG, fetchMock);

    const record = await client.get("abo-42");
    expect(record).toEqual({
      id: "abo-42",
      email: "a@example.org",
      filterPath: "/aktivitaet/",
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
      created: "2026-09-08T10:00:00.000Z",
      updated: "2026-09-08T10:00:00.000Z",
    });
  });

  it("listPendingBefore selects unconfirmed rows created before the cutoff", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [] }));
    const client = createAboClient(CONFIG, fetchMock);

    await client.listPendingBefore("2026-09-01T00:00:00.000Z");

    const filter = new URL(fetchMock.mock.calls[0][0] as string).searchParams.get(
      "filter",
    );
    expect(filter).toContain("bestaetigt_am = null");
    expect(filter).toContain('created < "2026-09-01T00:00:00.000Z"');
  });

  it("listDue selects confirmed rows with naechster_lauf_am at or before now", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [] }));
    const client = createAboClient(CONFIG, fetchMock);

    await client.listDue("2026-09-08T07:00:00.000Z");

    const filter = new URL(fetchMock.mock.calls[0][0] as string).searchParams.get(
      "filter",
    );
    expect(filter).toContain("bestaetigt_am != null");
    expect(filter).toContain('naechster_lauf_am <= "2026-09-08T07:00:00.000Z"');
  });

  it("delete targets only the encoded record id path", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const client = createAboClient(CONFIG, fetchMock);

    await client.delete("id/with/slash");

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://127.0.0.1:8090/api/collections/abos/records/id%2Fwith%2Fslash",
    );
    expect(fetchMock.mock.calls[0][1]?.method).toBe("DELETE");
  });

  it("acquireLease and releaseLease call the dedicated superuser lease endpoint", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ acquired: true }))
      .mockResolvedValueOnce(jsonResponse({ released: true }));
    const client = createAboClient(CONFIG, fetchMock);

    await expect(client.acquireLease("abo-1", "lease-token")).resolves.toEqual({
      acquired: true,
    });
    await expect(client.releaseLease("abo-1", "lease-token")).resolves.toEqual({
      released: true,
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      "http://127.0.0.1:8090/api/chreisplus/abos/abo-1/lease",
    );
    expect(fetchMock.mock.calls[0][1]?.method).toBe("POST");
    expect(JSON.parse(fetchMock.mock.calls[0][1]?.body as string)).toEqual({
      action: "acquire",
      token: "lease-token",
    });
    expect(fetchMock.mock.calls[1][0]).toBe(
      "http://127.0.0.1:8090/api/chreisplus/abos/abo-1/lease",
    );
    expect(JSON.parse(fetchMock.mock.calls[1][1]?.body as string)).toEqual({
      action: "release",
      token: "lease-token",
    });
  });
});

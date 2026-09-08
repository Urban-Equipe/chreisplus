import { formatPbDateTime } from "./pb-datetime";
import type {
  AboBounceApplyResult,
  AboBounceResetResult,
  AboConfirmInput,
  AboConfirmResult,
  AboCreate,
  AboExactKey,
  AboFrequenz,
  AboPatch,
  AboPbConfig,
  AboRecord,
} from "./types";

type RecordListResponse = {
  items: WireAboRecord[];
  page: number;
  totalPages: number;
};

type WireAboRecord = {
  id: string;
  email: string;
  filter_pfad: string;
  filter_version: 1;
  frequenz: AboFrequenz;
  bestaetigt_am?: string | null;
  letzte_pruefung_am?: string | null;
  letzter_versand_am?: string | null;
  naechster_lauf_am?: string | null;
  hard_bounces: number;
  letzter_versand_schluessel?: string | null;
  letzter_hard_bounce_schluessel?: string | null;
  versand_lease_token?: string | null;
  versand_lease_bis?: string | null;
  ersetzt_abo_id?: string | null;
  created: string;
  updated: string;
};

const LIST_PAGE_SIZE = 500;

function escapeFilterValue(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function normalizeDate(value: string | null | undefined): string | null {
  if (value == null || value === "") {
    return null;
  }
  return value;
}

function normalizeText(value: string | null | undefined): string | null {
  if (value == null || value === "") {
    return null;
  }
  return value;
}

function mapWireRecord(record: WireAboRecord): AboRecord {
  return {
    id: record.id,
    email: record.email,
    filterPath: record.filter_pfad,
    filterVersion: record.filter_version,
    frequenz: record.frequenz,
    bestaetigtAm: normalizeDate(record.bestaetigt_am),
    letztePruefungAm: normalizeDate(record.letzte_pruefung_am),
    letzterVersandAm: normalizeDate(record.letzter_versand_am),
    naechsterLaufAm: normalizeDate(record.naechster_lauf_am),
    hardBounces: record.hard_bounces,
    letzterVersandSchluessel: normalizeText(record.letzter_versand_schluessel),
    letzterHardBounceSchluessel: normalizeText(
      record.letzter_hard_bounce_schluessel,
    ),
    versandLeaseToken: normalizeText(record.versand_lease_token),
    versandLeaseBis: normalizeDate(record.versand_lease_bis),
    ersetztAboId: normalizeText(record.ersetzt_abo_id),
    created: record.created,
    updated: record.updated,
  };
}

function mapCreatePayload(data: AboCreate): Record<string, unknown> {
  return {
    email: normalizeEmail(data.email),
    filter_pfad: data.filterPath,
    filter_version: data.filterVersion,
    frequenz: data.frequenz,
    hard_bounces: data.hardBounces ?? 0,
    ...(data.bestaetigtAm !== undefined
      ? { bestaetigt_am: data.bestaetigtAm }
      : {}),
    ...(data.letztePruefungAm !== undefined
      ? { letzte_pruefung_am: data.letztePruefungAm }
      : {}),
    ...(data.letzterVersandAm !== undefined
      ? { letzter_versand_am: data.letzterVersandAm }
      : {}),
    ...(data.naechsterLaufAm !== undefined
      ? { naechster_lauf_am: data.naechsterLaufAm }
      : {}),
    ...(data.letzterVersandSchluessel !== undefined
      ? { letzter_versand_schluessel: data.letzterVersandSchluessel }
      : {}),
    ...(data.letzterHardBounceSchluessel !== undefined
      ? { letzter_hard_bounce_schluessel: data.letzterHardBounceSchluessel }
      : {}),
    ...(data.ersetztAboId !== undefined
      ? { ersetzt_abo_id: data.ersetztAboId }
      : {}),
  };
}

function mapPatchPayload(data: AboPatch): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (data.email !== undefined) payload.email = normalizeEmail(data.email);
  if (data.filterPath !== undefined) payload.filter_pfad = data.filterPath;
  if (data.frequenz !== undefined) payload.frequenz = data.frequenz;
  if (data.bestaetigtAm !== undefined)
    payload.bestaetigt_am = data.bestaetigtAm;
  if (data.letztePruefungAm !== undefined) {
    payload.letzte_pruefung_am = data.letztePruefungAm;
  }
  if (data.letzterVersandAm !== undefined) {
    payload.letzter_versand_am = data.letzterVersandAm;
  }
  if (data.naechsterLaufAm !== undefined) {
    payload.naechster_lauf_am = data.naechsterLaufAm;
  }
  if (data.hardBounces !== undefined) payload.hard_bounces = data.hardBounces;
  if (data.letzterVersandSchluessel !== undefined) {
    payload.letzter_versand_schluessel = data.letzterVersandSchluessel;
  }
  if (data.letzterHardBounceSchluessel !== undefined) {
    payload.letzter_hard_bounce_schluessel = data.letzterHardBounceSchluessel;
  }
  if (data.ersetztAboId !== undefined)
    payload.ersetzt_abo_id = data.ersetztAboId;
  return payload;
}

export function createAboClient(
  config: AboPbConfig,
  fetchImpl: typeof fetch = fetch,
) {
  const baseUrl = config.baseUrl.replace(/\/+$/, "");
  const recordsUrl = `${baseUrl}/api/collections/${encodeURIComponent(config.collection)}/records`;
  const authorizationHeaders = { Authorization: config.apiToken };
  const jsonHeaders = {
    ...authorizationHeaders,
    "Content-Type": "application/json",
  };

  async function expectOk(response: Response): Promise<Response> {
    if (!response.ok) {
      throw new Error(
        `PocketBase request failed with status ${response.status}`,
      );
    }
    return response;
  }

  async function listWithFilter(
    filter: string,
    sort: string,
  ): Promise<AboRecord[]> {
    const records: AboRecord[] = [];
    let page = 1;
    let totalPages = 1;

    do {
      const url = new URL(recordsUrl);
      url.searchParams.set("filter", filter);
      url.searchParams.set("sort", sort);
      url.searchParams.set("perPage", String(LIST_PAGE_SIZE));
      url.searchParams.set("page", String(page));

      const response = await expectOk(
        await fetchImpl(url.toString(), { headers: authorizationHeaders }),
      );
      const list = (await response.json()) as RecordListResponse;
      records.push(...list.items.map(mapWireRecord));
      totalPages = list.totalPages;
      page += 1;
    } while (page <= totalPages);

    return records;
  }

  return {
    async create(data: AboCreate): Promise<AboRecord> {
      const response = await expectOk(
        await fetchImpl(recordsUrl, {
          method: "POST",
          headers: jsonHeaders,
          body: JSON.stringify(mapCreatePayload(data)),
        }),
      );
      return mapWireRecord((await response.json()) as WireAboRecord);
    },

    async get(id: string): Promise<AboRecord> {
      const response = await expectOk(
        await fetchImpl(`${recordsUrl}/${encodeURIComponent(id)}`, {
          headers: authorizationHeaders,
        }),
      );
      return mapWireRecord((await response.json()) as WireAboRecord);
    },

    async findExact(key: AboExactKey): Promise<AboRecord | null> {
      const normalizedEmail = normalizeEmail(key.email);
      const filter = [
        `email = "${escapeFilterValue(normalizedEmail)}"`,
        "filter_version = 1",
        `filter_pfad = "${escapeFilterValue(key.filterPath)}"`,
        `frequenz = "${escapeFilterValue(key.frequenz)}"`,
      ].join(" && ");
      const items = await listWithFilter(filter, "email");
      return items[0] ?? null;
    },

    async listPendingBefore(before: Date): Promise<AboRecord[]> {
      const filter = `bestaetigt_am = null && created < "${escapeFilterValue(formatPbDateTime(before))}"`;
      return listWithFilter(filter, "created,id");
    },

    async listDue(now: Date): Promise<AboRecord[]> {
      const filter = `bestaetigt_am != null && naechster_lauf_am <= "${escapeFilterValue(formatPbDateTime(now))}"`;
      return listWithFilter(filter, "naechster_lauf_am,id");
    },

    async patch(id: string, data: AboPatch): Promise<AboRecord> {
      const response = await expectOk(
        await fetchImpl(`${recordsUrl}/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify(mapPatchPayload(data)),
        }),
      );
      return mapWireRecord((await response.json()) as WireAboRecord);
    },

    async delete(id: string): Promise<void> {
      await expectOk(
        await fetchImpl(`${recordsUrl}/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: authorizationHeaders,
        }),
      );
    },

    async confirm(
      id: string,
      data: AboConfirmInput,
    ): Promise<AboConfirmResult> {
      const response = await expectOk(
        await fetchImpl(
          `${baseUrl}/api/chreisplus/abos/${encodeURIComponent(id)}/confirm`,
          {
            method: "POST",
            headers: jsonHeaders,
            body: JSON.stringify({
              bestaetigt_am: data.bestaetigtAm,
              letzte_pruefung_am: data.letztePruefungAm,
              naechster_lauf_am: data.naechsterLaufAm,
            }),
          },
        ),
      );
      const wire = (await response.json()) as {
        activated: boolean;
        bestaetigt_am: string;
        letzte_pruefung_am: string;
        naechster_lauf_am: string;
        ersetzt_abo_id?: string | null;
        frequenz: AboFrequenz;
      };
      return {
        activated: wire.activated,
        bestaetigtAm: wire.bestaetigt_am,
        letztePruefungAm: wire.letzte_pruefung_am,
        naechsterLaufAm: wire.naechster_lauf_am,
        ersetztAboId: normalizeText(wire.ersetzt_abo_id),
        frequenz: wire.frequenz,
      };
    },

    async acquireLease(
      id: string,
      token: string,
    ): Promise<{ acquired: boolean }> {
      const response = await expectOk(
        await fetchImpl(
          `${baseUrl}/api/chreisplus/abos/${encodeURIComponent(id)}/lease`,
          {
            method: "POST",
            headers: jsonHeaders,
            body: JSON.stringify({ action: "acquire", token }),
          },
        ),
      );
      return (await response.json()) as { acquired: boolean };
    },

    async releaseLease(
      id: string,
      token: string,
    ): Promise<{ released: boolean }> {
      const response = await expectOk(
        await fetchImpl(
          `${baseUrl}/api/chreisplus/abos/${encodeURIComponent(id)}/lease`,
          {
            method: "POST",
            headers: jsonHeaders,
            body: JSON.stringify({ action: "release", token }),
          },
        ),
      );
      return (await response.json()) as { released: boolean };
    },

    async renewLease(id: string, token: string): Promise<{ renewed: boolean }> {
      const response = await expectOk(
        await fetchImpl(
          `${baseUrl}/api/chreisplus/abos/${encodeURIComponent(id)}/lease`,
          {
            method: "POST",
            headers: jsonHeaders,
            body: JSON.stringify({ action: "renew", token }),
          },
        ),
      );
      return (await response.json()) as { renewed: boolean };
    },

    async applyHardBounce(
      id: string,
      deliveryKey: string,
    ): Promise<AboBounceApplyResult> {
      const response = await expectOk(
        await fetchImpl(
          `${baseUrl}/api/chreisplus/abos/${encodeURIComponent(id)}/bounce`,
          {
            method: "POST",
            headers: jsonHeaders,
            body: JSON.stringify({ delivery_key: deliveryKey }),
          },
        ),
      );
      return (await response.json()) as AboBounceApplyResult;
    },

    async resetGraceStreak(
      id: string,
      nowIso: string,
    ): Promise<AboBounceResetResult> {
      const response = await expectOk(
        await fetchImpl(
          `${baseUrl}/api/chreisplus/abos/${encodeURIComponent(id)}/bounce-reset`,
          {
            method: "POST",
            headers: jsonHeaders,
            body: JSON.stringify({ now: nowIso }),
          },
        ),
      );
      return (await response.json()) as AboBounceResetResult;
    },
  };
}

import type { EntityTyp } from "./validate";

export type PbConfig = {
  baseUrl: string;
  collection: string;
  createToken: string;
};

export type HervorhebungStatus = "tipp" | "fixiert" | "gesperrt";

export type HervorhebungRecord = {
  id: string;
  status: HervorhebungStatus;
  anzahl_tipps: number;
};

export type HervorhebungCreate = {
  instance: string;
  entity_id: string;
  entity_typ: EntityTyp;
  status: "tipp";
  letzter_tipp_am: string;
  anzahl_tipps: number;
};

export type HervorhebungPatch = {
  letzter_tipp_am: string;
  anzahl_tipps: number;
};

type ListedRecord = {
  id?: unknown;
  status?: unknown;
  anzahl_tipps?: unknown;
};

function escapeFilterValue(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

function isStatus(value: unknown): value is HervorhebungStatus {
  return value === "tipp" || value === "fixiert" || value === "gesperrt";
}

function asRecord(item: ListedRecord): HervorhebungRecord {
  if (typeof item.id !== "string" || item.id === "") {
    throw new Error("hervorhebungen row is missing an id");
  }
  if (!isStatus(item.status)) {
    throw new Error(`hervorhebungen row has an unknown status`);
  }
  const anzahl =
    typeof item.anzahl_tipps === "number" && Number.isFinite(item.anzahl_tipps)
      ? item.anzahl_tipps
      : 0;
  return { id: item.id, status: item.status, anzahl_tipps: anzahl };
}

export function createHervorhebungClient(
  config: PbConfig,
  fetchImpl: typeof fetch = fetch,
) {
  const recordsUrl = `${config.baseUrl.replace(/\/+$/, "")}/api/collections/${encodeURIComponent(config.collection)}/records`;
  const authorizationHeaders = { Authorization: config.createToken };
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

  return {
    async findByEntity(
      instance: string,
      entityTyp: EntityTyp,
      entityId: string,
    ): Promise<HervorhebungRecord | null> {
      const filter = `instance = "${escapeFilterValue(instance)}" && entity_typ = "${escapeFilterValue(entityTyp)}" && entity_id = "${escapeFilterValue(entityId)}"`;
      const url = new URL(recordsUrl);
      url.searchParams.set("filter", filter);
      url.searchParams.set("perPage", "2");
      const response = await expectOk(
        await fetchImpl(url.toString(), { headers: authorizationHeaders }),
      );
      const list = (await response.json()) as { items?: ListedRecord[] };
      const items = list.items ?? [];
      if (items.length > 1) {
        throw new Error("duplicate hervorhebungen row");
      }
      const first = items[0];
      return first === undefined ? null : asRecord(first);
    },

    async create(data: HervorhebungCreate): Promise<{ id: string }> {
      const response = await expectOk(
        await fetchImpl(recordsUrl, {
          method: "POST",
          headers: jsonHeaders,
          body: JSON.stringify(data),
        }),
      );
      const record = (await response.json()) as { id: string };
      return { id: record.id };
    },

    async update(id: string, data: HervorhebungPatch): Promise<void> {
      await expectOk(
        await fetchImpl(`${recordsUrl}/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: jsonHeaders,
          body: JSON.stringify(data),
        }),
      );
    },
  };
}

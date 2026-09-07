export type PbConfig = {
  baseUrl: string;
  collection: string;
  createToken: string;
};

export type MeldungRecord = {
  id: string;
  eintrag_id?: string;
  kategorie?: string;
  status: string;
  priorisiert: boolean;
};

type RecordListResponse = {
  items: MeldungRecord[];
};

function escapeFilterValue(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

export function createMeldungClient(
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
    async create(data: Record<string, unknown>): Promise<{ id: string }> {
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

    async listNichtMehrNonAbgelehnt(
      eintragId: string,
    ): Promise<MeldungRecord[]> {
      const filter = `eintrag_id = "${escapeFilterValue(eintragId)}" && kategorie = "nicht_mehr" && status != "abgelehnt"`;
      const url = new URL(recordsUrl);
      url.searchParams.set("filter", filter);
      url.searchParams.set("perPage", "500");

      const response = await expectOk(
        await fetchImpl(url.toString(), { headers: authorizationHeaders }),
      );
      const list = (await response.json()) as RecordListResponse;
      return list.items;
    },

    async setPriorisiert(ids: string[], value: boolean): Promise<void> {
      await Promise.all(
        ids.map(async (id) => {
          await expectOk(
            await fetchImpl(`${recordsUrl}/${encodeURIComponent(id)}`, {
              method: "PATCH",
              headers: jsonHeaders,
              body: JSON.stringify({ priorisiert: value }),
            }),
          );
        }),
      );
    },
  };
}

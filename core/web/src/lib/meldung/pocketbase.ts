import { escapePbFilter, pbRecords } from "../pb";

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

export function createMeldungClient(
  config: PbConfig,
  fetchImpl: typeof fetch = fetch,
) {
  const { recordsUrl, authorizationHeaders, jsonHeaders, expectOk } = pbRecords(
    { ...config, token: config.createToken },
    fetchImpl,
  );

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
      const filter = `eintrag_id = "${escapePbFilter(eintragId)}" && kategorie = "nicht_mehr" && status != "abgelehnt"`;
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

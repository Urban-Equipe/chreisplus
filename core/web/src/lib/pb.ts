export function escapePbFilter(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
}

export function pbRecords(
  config: { baseUrl: string; collection: string; token: string },
  fetchImpl: typeof fetch = fetch,
) {
  const baseUrl = config.baseUrl.replace(/\/+$/, "");
  const recordsUrl = `${baseUrl}/api/collections/${encodeURIComponent(config.collection)}/records`;
  const authorizationHeaders = { Authorization: config.token };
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
    baseUrl,
    recordsUrl,
    authorizationHeaders,
    jsonHeaders,
    fetchImpl,
    expectOk,
  };
}

import { createServer, type Server } from "node:http";
import {
  ABO_CONFIRM_TTL_MS,
  type AboKeyRing,
  signAboToken,
  type TokenPurpose,
} from "../../src/lib/abo/token";

/** Fixed abo id served by the PocketBase mock for SSR page tests. */
export const ABO_SSR_RECORD_ID = "test-abo-ssr-1";

export const ABO_SSR_TEST_KEYS: AboKeyRing = {
  current: { id: "k2", secret: "x".repeat(32) },
};

type WireAboRecord = {
  id: string;
  email: string;
  filter_pfad: string;
  filter_version: 1;
  frequenz: "woechentlich" | "monatlich";
  bestaetigt_am: string | null;
  hard_bounces: number;
  created: string;
  updated: string;
};

export function aboSsrWireRecord(): WireAboRecord {
  return {
    id: ABO_SSR_RECORD_ID,
    email: "person@example.org",
    filter_pfad: "/aktivitaet/kategorie/food/",
    filter_version: 1,
    frequenz: "woechentlich",
    bestaetigt_am: null,
    hard_bounces: 0,
    created: "2026-09-01T10:00:00+02:00",
    updated: "2026-09-01T10:00:00+02:00",
  };
}

export function signAboSsrToken(
  purpose: TokenPurpose,
  now = new Date("2026-09-08T10:00:00+02:00"),
): string {
  return signAboToken(
    {
      aboId: ABO_SSR_RECORD_ID,
      purpose,
      issuedAt: now,
      ...(purpose === "confirm"
        ? { expiresAt: new Date(now.getTime() + ABO_CONFIRM_TTL_MS) }
        : {}),
    },
    ABO_SSR_TEST_KEYS,
  );
}

export async function startAboPbMock(): Promise<{
  origin: string;
  close: () => Promise<void>;
}> {
  const record = aboSsrWireRecord();
  const server: Server = createServer((req, res) => {
    if (req.url === undefined) {
      res.writeHead(400);
      res.end();
      return;
    }

    const url = new URL(req.url, "http://127.0.0.1");
    const recordPath = `/api/collections/abos/records/${ABO_SSR_RECORD_ID}`;
    const confirmPath = `/api/chreisplus/abos/${ABO_SSR_RECORD_ID}/confirm`;

    if (req.method === "GET" && url.pathname === recordPath) {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(record));
      return;
    }

    if (req.method === "POST" && url.pathname === confirmPath) {
      const nowIso = "2026-09-08T10:00:00+02:00";
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          activated: true,
          bestaetigt_am: nowIso,
          letzte_pruefung_am: nowIso,
          naechster_lauf_am: "2026-09-15T10:00:00+02:00",
          ersetzt_abo_id: null,
          frequenz: record.frequenz,
        }),
      );
      return;
    }

    if (req.method === "DELETE" && url.pathname === recordPath) {
      res.writeHead(204);
      res.end();
      return;
    }

    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end(`not found: ${req.method} ${url.pathname}`);
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address();
  if (address === null || typeof address === "string") {
    server.close();
    throw new Error("Failed to bind Abo PocketBase mock");
  }

  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

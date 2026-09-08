import { describe, expect, it, vi, beforeEach } from "vitest";

const mockConnect = vi.fn();
const mockLogout = vi.fn();
const mockSearch = vi.fn();
const mockFetch = vi.fn();
const mockGetMailboxLock = vi.fn();
const mockMessageMove = vi.fn();
const mockMessageDelete = vi.fn();
const mockRelease = vi.fn();
const mockCapabilities = new Set<string>(["UIDPLUS"]);

vi.mock("imapflow", () => ({
  ImapFlow: vi.fn(function MockImapFlow() {
    return {
      connect: mockConnect,
      logout: mockLogout,
      search: mockSearch,
      fetch: mockFetch,
      getMailboxLock: mockGetMailboxLock,
      messageMove: mockMessageMove,
      messageDelete: mockMessageDelete,
      capabilities: mockCapabilities,
    };
  }),
}));

import { ImapFlow } from "imapflow";

import { createImapFlowClient } from "../src/lib/abo/imap";

const IMAP_CONFIG = {
  host: "imap.example.org",
  port: 993,
  user: "imap-user",
  pass: "imap-pass",
  tls: true,
};

function uidBlock(start: number, count: number): number[] {
  return Array.from({ length: count }, (_, index) => start + index);
}

async function* fetchIterator(
  items: Array<{ uid?: number; source?: Buffer }>,
): AsyncIterable<{ uid?: number; source?: Buffer }> {
  for (const item of items) {
    yield item;
  }
}

describe("createImapFlowClient", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCapabilities.clear();
    mockCapabilities.add("UIDPLUS");
    mockGetMailboxLock.mockResolvedValue({ release: mockRelease });
    mockConnect.mockResolvedValue(undefined);
    mockLogout.mockResolvedValue(undefined);
    mockMessageMove.mockResolvedValue(undefined);
    mockMessageDelete.mockResolvedValue(undefined);
  });

  it("constructs ImapFlow with relay credentials", () => {
    createImapFlowClient(IMAP_CONFIG);
    expect(ImapFlow).toHaveBeenCalledWith({
      host: IMAP_CONFIG.host,
      port: IMAP_CONFIG.port,
      secure: IMAP_CONFIG.tls,
      auth: { user: IMAP_CONFIG.user, pass: IMAP_CONFIG.pass },
      logger: false,
    });
  });

  it("searches unseen mail with UID semantics and fetches only capped UIDs by UID", async () => {
    const allUids = uidBlock(5001, 150);
    mockSearch.mockResolvedValue(allUids);
    mockFetch.mockReturnValue(
      fetchIterator([
        { uid: 5001, source: Buffer.from("first") },
        { uid: 5002, source: Buffer.from("second") },
      ]),
    );

    const client = createImapFlowClient(IMAP_CONFIG);
    await client.connect();
    const result = await client.fetchUnseen("INBOX", 2);

    expect(mockSearch).toHaveBeenCalledWith({ seen: false }, { uid: true });
    expect(mockFetch).toHaveBeenCalledWith(
      [5001, 5002],
      { uid: true, source: true },
      { uid: true },
    );
    expect(result.totalUnseen).toBe(150);
    expect(result.messages).toEqual([
      { uid: 5001, raw: Buffer.from("first") },
      { uid: 5002, raw: Buffer.from("second") },
    ]);
    expect(mockRelease).toHaveBeenCalledOnce();
    await client.disconnect();
    expect(mockLogout).toHaveBeenCalledOnce();
  });

  it("skips fetch when no unseen UIDs are returned", async () => {
    mockSearch.mockResolvedValue([]);

    const client = createImapFlowClient(IMAP_CONFIG);
    const result = await client.fetchUnseen("INBOX", 100);

    expect(mockFetch).not.toHaveBeenCalled();
    expect(result).toEqual({ messages: [], totalUnseen: 0 });
    expect(mockRelease).toHaveBeenCalledOnce();
  });

  it("maps iterable fetch results and ignores entries missing uid or source", async () => {
    mockSearch.mockResolvedValue(uidBlock(6001, 3));
    mockFetch.mockReturnValue(
      fetchIterator([
        { uid: 6001, source: Buffer.from("keep") },
        { uid: undefined, source: Buffer.from("drop-no-uid") },
        { uid: 6003, source: undefined },
        { uid: 6004, source: Buffer.from("also-keep") },
      ]),
    );

    const client = createImapFlowClient(IMAP_CONFIG);
    const result = await client.fetchUnseen("INBOX", 4);

    expect(result.messages).toEqual([
      { uid: 6001, raw: Buffer.from("keep") },
      { uid: 6004, raw: Buffer.from("also-keep") },
    ]);
    expect(mockRelease).toHaveBeenCalledOnce();
  });

  it("releases the mailbox lock when search fails", async () => {
    mockSearch.mockRejectedValue(new Error("search down"));

    const client = createImapFlowClient(IMAP_CONFIG);
    await expect(client.fetchUnseen("INBOX", 10)).rejects.toThrow("search down");
    expect(mockRelease).toHaveBeenCalledOnce();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("moves and deletes by UID with mailbox locks released", async () => {
    const client = createImapFlowClient(IMAP_CONFIG);

    await client.moveToQuarantine("INBOX", [7001, 7002], "Quarantine");
    await client.deleteMessages("INBOX", [8001]);

    expect(mockMessageMove).toHaveBeenCalledWith(
      [7001, 7002],
      "Quarantine",
      { uid: true },
    );
    expect(mockMessageDelete).toHaveBeenCalledWith([8001], { uid: true });
    expect(mockGetMailboxLock).toHaveBeenCalledTimes(2);
    expect(mockRelease).toHaveBeenCalledTimes(2);
  });

  it("no-ops move and delete for empty UID lists", async () => {
    const client = createImapFlowClient(IMAP_CONFIG);

    await client.moveToQuarantine("INBOX", [], "Quarantine");
    await client.deleteMessages("INBOX", []);

    expect(mockMessageMove).not.toHaveBeenCalled();
    expect(mockMessageDelete).not.toHaveBeenCalled();
    expect(mockGetMailboxLock).not.toHaveBeenCalled();
  });

  it("reports UIDPLUS support from capabilities", async () => {
    const client = createImapFlowClient(IMAP_CONFIG);
    await expect(client.supportsUidPlus()).resolves.toBe(true);

    mockCapabilities.clear();
    await expect(client.supportsUidPlus()).resolves.toBe(false);
  });
});

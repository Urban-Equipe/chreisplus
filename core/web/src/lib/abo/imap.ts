import { ImapFlow } from "imapflow";

import type { BounceResult } from "./bounce";
import type { AboImapConfig } from "./env";

export class ImapUidPlusRequiredError extends Error {
  constructor() {
    super("IMAP UIDPLUS capability is required for bounce mailbox deletion");
    this.name = "ImapUidPlusRequiredError";
  }
}

export type ImapMessage = {
  uid: number;
  raw: Buffer;
};

export type FetchUnseenResult = {
  messages: ImapMessage[];
  totalUnseen: number;
};

export type ImapClient = {
  connect(): Promise<void>;
  disconnect(): Promise<void>;
  supportsUidPlus(): Promise<boolean>;
  fetchUnseen(mailbox: string, limit: number): Promise<FetchUnseenResult>;
  moveToQuarantine(
    mailbox: string,
    uids: number[],
    quarantineMailbox: string,
  ): Promise<void>;
  deleteMessages(mailbox: string, uids: number[]): Promise<void>;
};

export type PollBounceMailboxConfig = {
  mailbox: string;
  quarantineMailbox: string;
};

export type MailboxSummary = {
  fetched: number;
  deleted: number;
  quarantined: number;
  errors: number;
  truncated: number;
};

export type PollBounceMailboxOptions = {
  client?: ImapClient;
  imap?: AboImapConfig;
  maxMessages?: number;
};

export const DEFAULT_IMAP_POLL_CAP = 100;

function createImapFlowClient(config: AboImapConfig): ImapClient {
  const flow = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.tls,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    logger: false,
  });

  return {
    async connect() {
      await flow.connect();
    },
    async disconnect() {
      await flow.logout();
    },
    async supportsUidPlus() {
      return flow.capabilities.has("UIDPLUS");
    },
    async fetchUnseen(mailbox, limit) {
      const lock = await flow.getMailboxLock(mailbox);
      try {
        const searchResult = await flow.search({ seen: false }, { uid: true });
        const allUids = Array.isArray(searchResult) ? searchResult : [];
        const selectedUids = allUids.slice(0, limit);
        const messages: ImapMessage[] = [];
        if (selectedUids.length > 0) {
          for await (const message of flow.fetch(
            selectedUids,
            { uid: true, source: true },
            { uid: true },
          )) {
            if (message.uid === undefined || message.source === undefined) {
              continue;
            }
            messages.push({ uid: message.uid, raw: message.source });
          }
        }
        return { messages, totalUnseen: allUids.length };
      } finally {
        lock.release();
      }
    },
    async moveToQuarantine(mailbox, uids, quarantineMailbox) {
      if (uids.length === 0) {
        return;
      }
      const lock = await flow.getMailboxLock(mailbox);
      try {
        await flow.messageMove(uids, quarantineMailbox, { uid: true });
      } finally {
        lock.release();
      }
    },
    async deleteMessages(mailbox, uids) {
      if (uids.length === 0) {
        return;
      }
      const lock = await flow.getMailboxLock(mailbox);
      try {
        await flow.messageDelete(uids, { uid: true });
      } finally {
        lock.release();
      }
    },
  };
}

export async function pollBounceMailbox(
  config: PollBounceMailboxConfig,
  handler: (message: ImapMessage) => Promise<BounceResult>,
  options: PollBounceMailboxOptions = {},
): Promise<MailboxSummary> {
  const client =
    options.client ??
    (options.imap ? createImapFlowClient(options.imap) : null);
  if (client === null) {
    throw new Error("pollBounceMailbox requires client or imap config");
  }

  const ownsConnection = options.client === undefined;
  if (ownsConnection) {
    await client.connect();
  }

  const summary: MailboxSummary = {
    fetched: 0,
    deleted: 0,
    quarantined: 0,
    errors: 0,
    truncated: 0,
  };

  try {
    if (!(await client.supportsUidPlus())) {
      throw new ImapUidPlusRequiredError();
    }

    const cap = options.maxMessages ?? DEFAULT_IMAP_POLL_CAP;
    const { messages, totalUnseen } = await client.fetchUnseen(
      config.mailbox,
      cap,
    );
    summary.fetched = messages.length;
    summary.truncated = Math.max(0, totalUnseen - messages.length);

    const deleteUids: number[] = [];
    const quarantineUids: number[] = [];

    for (const message of messages) {
      try {
        const result = await handler(message);
        if (result.disposition === "delete") {
          deleteUids.push(message.uid);
        } else {
          quarantineUids.push(message.uid);
        }
      } catch {
        summary.errors += 1;
        quarantineUids.push(message.uid);
      }
    }

    if (quarantineUids.length > 0) {
      await client.moveToQuarantine(
        config.mailbox,
        quarantineUids,
        config.quarantineMailbox,
      );
      summary.quarantined = quarantineUids.length;
    }

    if (deleteUids.length > 0) {
      await client.deleteMessages(config.mailbox, deleteUids);
      summary.deleted = deleteUids.length;
    }
  } finally {
    if (ownsConnection) {
      await client.disconnect();
    }
  }

  return summary;
}

export { createImapFlowClient };

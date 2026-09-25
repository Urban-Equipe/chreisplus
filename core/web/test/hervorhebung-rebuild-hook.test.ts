import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
const hookPath = join(
  repoRoot,
  "core/pocketbase/pb_hooks/hervorhebungen.pb.js",
);

type SendCall = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
  timeout: number;
};

type StringRecord = {
  getString: (name: string) => string;
  original?: () => StringRecord;
};

type HookEvent = {
  record: StringRecord;
  next: () => void;
};

function loadHook(env: Record<string, string>, sendFails = false) {
  const source = readFileSync(hookPath, "utf8");
  const sends: SendCall[] = [];
  const updates: Array<(event: HookEvent) => void> = [];
  const creates: Array<(event: HookEvent) => void> = [];
  const sandbox = {
    onRecordAfterCreateSuccess(
      fn: (event: HookEvent) => void,
      collection: string,
    ) {
      expect(collection).toBe("hervorhebungen");
      creates.push(fn);
    },
    onRecordAfterUpdateSuccess(
      fn: (event: HookEvent) => void,
      collection: string,
    ) {
      expect(collection).toBe("hervorhebungen");
      updates.push(fn);
    },
    $os: {
      getenv(name: string) {
        return env[name] ?? "";
      },
    },
    $http: {
      send(request: SendCall) {
        if (sendFails) {
          throw new Error("rebuild down");
        }
        sends.push(request);
      },
    },
    JSON,
    String,
    Error,
  };
  vm.runInNewContext(source, sandbox, { filename: hookPath });
  return { sends, updates, creates, source };
}

function strings(status: string): StringRecord {
  const data: Record<string, string> = {
    status,
    entity_id: "tp_park",
    entity_typ: "treffpunkt",
    instance: "instance-zuerich",
    notiz: "nur-redaktion",
  };
  return {
    getString(name: string) {
      return data[name] ?? "";
    },
  };
}

function created(status: string) {
  let proceeded = false;
  const event: HookEvent = {
    record: strings(status),
    next() {
      proceeded = true;
    },
  };
  return { event, proceeded: () => proceeded };
}

function updated(previous: string, next: string) {
  let proceeded = false;
  const current = strings(next);
  const prior = strings(previous);
  current.original = () => prior;
  const event: HookEvent = {
    record: current,
    next() {
      proceeded = true;
    },
  };
  return { event, proceeded: () => proceeded };
}

const ENV = {
  QUELLEN_REBUILD_URL: "http://127.0.0.1:9/rebuild",
  QUELLEN_REBUILD_TOKEN: "secret",
};

describe("hervorhebungen rebuild hook", () => {
  it("is a pocketbase hook file", () => {
    expect(existsSync(hookPath)).toBe(true);
  });

  it("keeps the rebuild request inside each callback", () => {
    const { source, creates, updates } = loadHook(ENV);
    const createAt = source.indexOf("onRecordAfterCreateSuccess");
    const updateAt = source.indexOf("onRecordAfterUpdateSuccess");
    expect(createAt).toBeGreaterThan(-1);
    expect(updateAt).toBeGreaterThan(createAt);
    const createHook = source.slice(createAt, updateAt);
    const updateHook = source.slice(updateAt);
    expect(createHook).toContain("$http.send");
    expect(updateHook).toContain("$http.send");
    expect(creates).toHaveLength(1);
    expect(updates).toHaveLength(1);
  });

  it("posts when a new row is already fixiert or gesperrt", () => {
    const hook = loadHook(ENV);
    for (const status of ["fixiert", "gesperrt"]) {
      const row = created(status);
      hook.creates[0]?.(row.event);
      expect(row.proceeded()).toBe(true);
    }
    expect(hook.sends).toHaveLength(2);
    expect(hook.sends.map((call) => JSON.parse(call.body).status)).toEqual([
      "fixiert",
      "gesperrt",
    ]);
  });

  it("does not post when a public tip creates a row", () => {
    const hook = loadHook(ENV);
    const row = created("tipp");
    hook.creates[0]?.(row.event);
    expect(row.proceeded()).toBe(true);
    expect(hook.sends).toEqual([]);
  });

  it("posts a status change onto fixiert or gesperrt and back", () => {
    const pairs = [
      ["tipp", "fixiert"],
      ["tipp", "gesperrt"],
      ["fixiert", "tipp"],
      ["gesperrt", "tipp"],
      ["fixiert", "gesperrt"],
      ["gesperrt", "fixiert"],
    ];
    const hook = loadHook(ENV);
    for (const [previous, next] of pairs) {
      const row = updated(previous ?? "", next ?? "");
      hook.updates[0]?.(row.event);
      expect(row.proceeded()).toBe(true);
    }
    expect(hook.sends).toHaveLength(pairs.length);
    const first = hook.sends[0];
    expect(first?.method).toBe("POST");
    expect(first?.url).toBe(ENV.QUELLEN_REBUILD_URL);
    expect(first?.timeout).toBe(30);
    expect(first?.headers.Authorization).toBe("Bearer secret");
    expect(first?.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(first?.body ?? "{}")).toEqual({
      reason: "hervorhebungen.status",
      entity_id: "tp_park",
      entity_typ: "treffpunkt",
      instance: "instance-zuerich",
      status: "fixiert",
    });
  });

  it("does not post a public tip or an edit that keeps the status", () => {
    const hook = loadHook(ENV);
    hook.updates[0]?.(updated("tipp", "tipp").event);
    hook.updates[0]?.(updated("fixiert", "fixiert").event);
    hook.updates[0]?.(updated("gesperrt", "gesperrt").event);
    const missing = updated("tipp", "fixiert");
    missing.event.record.original = undefined;
    hook.updates[0]?.(missing.event);
    expect(missing.proceeded()).toBe(true);
    expect(hook.sends).toEqual([]);
  });

  it("omits the bearer when no token is set and skips a missing URL", () => {
    const open = loadHook({ QUELLEN_REBUILD_URL: ENV.QUELLEN_REBUILD_URL });
    open.updates[0]?.(updated("tipp", "gesperrt").event);
    expect(open.sends[0]?.headers.Authorization).toBeUndefined();
    const silent = loadHook({});
    silent.updates[0]?.(updated("tipp", "fixiert").event);
    expect(silent.sends).toEqual([]);
  });

  it("swallows a failed rebuild after the save has proceeded", () => {
    const hook = loadHook(ENV, true);
    const row = updated("tipp", "fixiert");
    expect(() => hook.updates[0]?.(row.event)).not.toThrow();
    expect(row.proceeded()).toBe(true);
    expect(hook.sends).toEqual([]);
  });
});

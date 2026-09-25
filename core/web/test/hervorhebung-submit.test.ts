import { describe, expect, it, vi } from "vitest";

import { handleTippSubmit } from "../src/lib/hervorhebung/handle-submit";
import type { HervorhebungRecord } from "../src/lib/hervorhebung/pocketbase";
import { hashIp } from "../src/lib/meldung/rate-limit";

const NOW = Date.parse("2026-09-25T12:00:00.000Z");
const IP = "192.0.2.10";

function fields(extra: Record<string, string> = {}): Record<string, string> {
  return {
    entity_id: "tp_park",
    entity_typ: "treffpunkt",
    ...extra,
  };
}

function createDeps(overrides: Record<string, unknown> = {}) {
  return {
    rateLimit: { hit: vi.fn().mockReturnValue(true) },
    rateLimitSalt: "test-salt",
    instance: "instance-zuerich",
    pb: {
      findByEntity: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: "new-row" }),
      update: vi.fn().mockResolvedValue(undefined),
    },
    nowMs: () => NOW,
    ...overrides,
  };
}

function row(
  status: HervorhebungRecord["status"],
  anzahl = 1,
): HervorhebungRecord {
  return { id: "row-1", status, anzahl_tipps: anzahl };
}

describe("handleTippSubmit", () => {
  it("accepts a filled honeypot without writing", async () => {
    const deps = createDeps();

    const result = await handleTippSubmit(
      { fields: fields({ firma: "Spam GmbH" }), ip: IP },
      deps,
    );

    expect(result).toEqual({ kind: "ok" });
    expect(deps.rateLimit.hit).not.toHaveBeenCalled();
    expect(deps.pb.findByEntity).not.toHaveBeenCalled();
    expect(deps.pb.create).not.toHaveBeenCalled();
    expect(deps.pb.update).not.toHaveBeenCalled();
  });

  it("rejects a rate-limited IP before any write", async () => {
    const hit = vi.fn().mockReturnValue(false);
    const deps = createDeps({ rateLimit: { hit } });

    const result = await handleTippSubmit({ fields: fields(), ip: IP }, deps);

    expect(result).toEqual({ kind: "error" });
    expect(hit).toHaveBeenCalledWith(hashIp(IP, "test-salt"), NOW);
    expect(deps.pb.findByEntity).not.toHaveBeenCalled();
    expect(deps.pb.create).not.toHaveBeenCalled();
  });

  it("rejects invalid fields without writing", async () => {
    const deps = createDeps();

    const result = await handleTippSubmit(
      { fields: fields({ entity_typ: "organisation" }), ip: IP },
      deps,
    );

    expect(result).toEqual({ kind: "error" });
    expect(deps.pb.create).not.toHaveBeenCalled();
    expect(deps.pb.update).not.toHaveBeenCalled();
  });

  it("creates one tip row without a window, a person, or a rebuild field", async () => {
    const deps = createDeps();

    const result = await handleTippSubmit(
      {
        fields: fields({
          cookie: "session=abc",
          ip: IP,
          sichtbar_ab: "2026-09-25T00:00:00.000Z",
          gueltig_bis: "2026-09-28T00:00:00.000Z",
          notiz: "intern",
        }),
        ip: IP,
      },
      deps,
    );

    expect(result).toEqual({ kind: "ok" });
    expect(Object.keys(result)).toEqual(["kind"]);
    expect(deps.pb.create).toHaveBeenCalledOnce();
    const payload = deps.pb.create.mock.calls[0][0] as Record<string, unknown>;
    expect(payload).toEqual({
      instance: "instance-zuerich",
      entity_id: "tp_park",
      entity_typ: "treffpunkt",
      status: "tipp",
      letzter_tipp_am: "2026-09-25T12:00:00.000Z",
      anzahl_tipps: 1,
    });
    expect(JSON.stringify(payload)).not.toContain(IP);
    expect(deps.pb.update).not.toHaveBeenCalled();
  });

  it("updates the same row without extending gueltig_bis", async () => {
    const deps = createDeps();
    deps.pb.findByEntity.mockResolvedValue(row("tipp", 1));

    const result = await handleTippSubmit({ fields: fields(), ip: IP }, deps);

    expect(result).toEqual({ kind: "ok" });
    expect(deps.pb.create).not.toHaveBeenCalled();
    const patch = deps.pb.update.mock.calls[0][1] as Record<string, unknown>;
    expect(deps.pb.update).toHaveBeenCalledWith("row-1", {
      letzter_tipp_am: "2026-09-25T12:00:00.000Z",
      anzahl_tipps: 2,
    });
    expect(Object.keys(patch).sort()).toEqual([
      "anzahl_tipps",
      "letzter_tipp_am",
    ]);
  });

  it("keeps a gesperrt row and answers like any other tip", async () => {
    const fresh = createDeps();
    const locked = createDeps();
    locked.pb.findByEntity.mockResolvedValue(row("gesperrt", 4));

    const created = await handleTippSubmit({ fields: fields(), ip: IP }, fresh);
    const again = await handleTippSubmit({ fields: fields(), ip: IP }, locked);

    expect(again).toEqual(created);
    expect(again).toEqual({ kind: "ok" });
    const patch = locked.pb.update.mock.calls[0][1] as Record<string, unknown>;
    expect(patch).not.toHaveProperty("status");
    expect(patch.anzahl_tipps).toBe(5);
  });

  it("keeps a fixiert row unchanged in status", async () => {
    const deps = createDeps();
    deps.pb.findByEntity.mockResolvedValue(row("fixiert", 3));

    const result = await handleTippSubmit({ fields: fields(), ip: IP }, deps);

    expect(result).toEqual({ kind: "ok" });
    const patch = deps.pb.update.mock.calls[0][1] as Record<string, unknown>;
    expect(patch).toEqual({
      letzter_tipp_am: "2026-09-25T12:00:00.000Z",
      anzahl_tipps: 4,
    });
  });

  it("updates the row when create loses a race", async () => {
    const deps = createDeps();
    deps.pb.findByEntity
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(row("tipp", 1));
    deps.pb.create.mockRejectedValue(new Error("unique"));

    const result = await handleTippSubmit({ fields: fields(), ip: IP }, deps);

    expect(result).toEqual({ kind: "ok" });
    expect(deps.pb.update).toHaveBeenCalledWith("row-1", {
      letzter_tipp_am: "2026-09-25T12:00:00.000Z",
      anzahl_tipps: 2,
    });
  });

  it("propagates a create failure when the row is still missing", async () => {
    const deps = createDeps();
    deps.pb.create.mockRejectedValue(new Error("unique"));

    await expect(
      handleTippSubmit({ fields: fields(), ip: IP }, deps),
    ).rejects.toThrow("unique");
  });
});

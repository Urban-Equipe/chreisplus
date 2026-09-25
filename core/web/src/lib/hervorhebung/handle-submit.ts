import { isHoneypotFilled } from "../meldung/honeypot";
import { hashIp, type RateLimitStore } from "../meldung/rate-limit";
import type {
  HervorhebungCreate,
  HervorhebungPatch,
  HervorhebungRecord,
} from "./pocketbase";
import { type EntityTyp, validateTippForm } from "./validate";

export type TippStore = {
  findByEntity(
    instance: string,
    entityTyp: EntityTyp,
    entityId: string,
  ): Promise<HervorhebungRecord | null>;
  create(data: HervorhebungCreate): Promise<{ id: string }>;
  update(id: string, data: HervorhebungPatch): Promise<void>;
};

export type TippDeps = {
  rateLimit: RateLimitStore;
  rateLimitSalt: string;
  instance: string;
  pb: TippStore;
  nowMs?: () => number;
};

export type TippResult = { kind: "ok" } | { kind: "error" };

const OK: TippResult = { kind: "ok" };
const ERROR: TippResult = { kind: "error" };

function nextCount(current: number): number {
  if (!Number.isFinite(current) || current < 0) {
    return 1;
  }
  return Math.floor(current) + 1;
}

function tipPatch(letzterTippAm: string, current: number): HervorhebungPatch {
  return {
    letzter_tipp_am: letzterTippAm,
    anzahl_tipps: nextCount(current),
  };
}

export async function handleTippSubmit(
  input: { fields: Record<string, string>; ip: string },
  deps: TippDeps,
): Promise<TippResult> {
  if (isHoneypotFilled(input.fields)) {
    return OK;
  }

  const nowMs = (deps.nowMs ?? Date.now)();
  if (!deps.rateLimit.hit(hashIp(input.ip, deps.rateLimitSalt), nowMs)) {
    return ERROR;
  }

  const validated = validateTippForm(input.fields);
  if (!validated.ok) {
    return ERROR;
  }

  const letzterTippAm = new Date(nowMs).toISOString();
  const { entityId, entityTyp } = validated.value;
  const existing = await deps.pb.findByEntity(
    deps.instance,
    entityTyp,
    entityId,
  );
  if (existing !== null) {
    await deps.pb.update(
      existing.id,
      tipPatch(letzterTippAm, existing.anzahl_tipps),
    );
    return OK;
  }

  const created: HervorhebungCreate = {
    instance: deps.instance,
    entity_id: entityId,
    entity_typ: entityTyp,
    status: "tipp",
    letzter_tipp_am: letzterTippAm,
    anzahl_tipps: 1,
  };
  try {
    await deps.pb.create(created);
  } catch (error) {
    const raced = await deps.pb.findByEntity(
      deps.instance,
      entityTyp,
      entityId,
    );
    if (raced === null) {
      throw error;
    }
    await deps.pb.update(raced.id, tipPatch(letzterTippAm, raced.anzahl_tipps));
  }
  return OK;
}

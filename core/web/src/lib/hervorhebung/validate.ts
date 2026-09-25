export const ENTITY_TYPES = ["treffpunkt", "aktivitaet", "ressource"] as const;

export type EntityTyp = (typeof ENTITY_TYPES)[number];

export const MAX_ENTITY_ID_LENGTH = 500;

export type ValidatedTipp = {
  entityId: string;
  entityTyp: EntityTyp;
};

export type TippValidation = { ok: true; value: ValidatedTipp } | { ok: false };

function isEntityTyp(value: string): value is EntityTyp {
  return (ENTITY_TYPES as readonly string[]).includes(value);
}

/**
 * Only entity_id and entity_typ are trusted, and only after this check.
 * instance, status, counters and dates from the client are discarded.
 */
export function validateTippForm(
  fields: Record<string, string>,
): TippValidation {
  const entityId = (fields.entity_id ?? "").trim();
  const entityTyp = (fields.entity_typ ?? "").trim();
  if (entityId.length === 0 || entityId.length > MAX_ENTITY_ID_LENGTH) {
    return { ok: false };
  }
  if (!isEntityTyp(entityTyp)) {
    return { ok: false };
  }
  return { ok: true, value: { entityId, entityTyp } };
}

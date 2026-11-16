import { sortByTitelDe } from "../liste/sort";
import type { JoinedEntity } from "../types";
import type { RessourcenartDef } from "./arten";

/** Section ground: paper or the light primary band. */
export type Grund = "papier" | "hell";

export type RessourcenAbschnitt = {
  art: RessourcenartDef;
  /** `id` of the section, the target of its jump link. */
  anker: string;
  eintraege: JoinedEntity[];
  grund: Grund;
};

/** A section shows its map from this many located Ressourcen. */
export const KARTE_AB = 3;

/**
 * One section per Ressourcenart that has entries, in the configured order,
 * entries sorted by title. Grounds alternate and are counted from the end, so
 * the last section is always paper (the footer below is light primary).
 */
export function ressourcenAbschnitte(
  entities: readonly JoinedEntity[],
  arten: readonly RessourcenartDef[],
): RessourcenAbschnitt[] {
  const byArt = new Map<string, JoinedEntity[]>();
  for (const entity of entities) {
    if (entity.entitaet !== "ressource") {
      continue;
    }
    const art = entity.ressourcenart;
    if (typeof art !== "string") {
      continue;
    }
    const list = byArt.get(art);
    if (list === undefined) {
      byArt.set(art, [entity]);
    } else {
      list.push(entity);
    }
  }
  const shown = arten.filter((art) => (byArt.get(art.key)?.length ?? 0) > 0);
  return shown.map((art, index) => ({
    art,
    anker: `abschnitt-${art.key}`,
    eintraege: sortByTitelDe(byArt.get(art.key) ?? []),
    grund: (shown.length - 1 - index) % 2 === 0 ? "papier" : "hell",
  }));
}

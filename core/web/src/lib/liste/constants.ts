export const LIST_TYPES = ["treffpunkt", "aktivitaet", "ressource"] as const;
export type ListType = (typeof LIST_TYPES)[number];

export const PAGE_SIZE = 20;

export const TYPE_LABEL: Record<ListType, string> = {
  treffpunkt: "Treffpunkt",
  aktivitaet: "Aktivität",
  ressource: "Ressource",
};

export const LIST_HEADING: Record<ListType, string> = {
  treffpunkt: "Treffpunkte",
  aktivitaet: "Aktivitäten",
  ressource: "Ressourcen",
};

export function listPageTitle(type: ListType, page: number): string {
  if (page < 2) {
    return LIST_HEADING[type];
  }
  return `${LIST_HEADING[type]} – Seite ${page}`;
}

export function listMetaDescription(type: ListType, page: number): string {
  if (page < 2) {
    return `Liste der ${LIST_HEADING[type]}.`;
  }
  return `Liste der ${LIST_HEADING[type]}, Seite ${page}.`;
}

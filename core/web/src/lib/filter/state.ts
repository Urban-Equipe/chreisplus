import type { ListType } from "../liste/constants";
import type { ZeitFacette } from "../zeit/windows";

export type { ZeitFacette } from "../zeit/windows";

export type FilterState = {
  typ: ListType | null;
  kategorien: string[];
  quartier: string | null;
  kreis: number | null;
  zeit: ZeitFacette | null;
  page: number;
};

export function browseNeedsRequestClock(state: FilterState): boolean {
  return (
    state.zeit !== null || state.typ === null || state.typ === "aktivitaet"
  );
}

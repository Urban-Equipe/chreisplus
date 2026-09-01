import type { ListType } from "../liste/constants";
import type { ZeitFacette } from "../zeit/windows";

export type { ZeitFacette } from "../zeit/windows";

export type FilterState = {
  typ: ListType | null;
  kategorien: string[];
  quartier: string | null;
  zeit: ZeitFacette | null;
  page: number;
};

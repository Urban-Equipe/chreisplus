import type { ListType } from "../liste/constants";

export type FilterState = {
  typ: ListType | null;
  kategorien: string[];
  quartier: string | null;
  page: number;
};

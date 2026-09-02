export type PageSlice<T> = {
  items: T[];
  page: number;
  totalPages: number;
  totalItems: number;
};

export function paginate<T>(
  sorted: T[],
  pageSize: number,
  page: number,
): PageSlice<T> {
  const totalItems = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = totalItems === 0 ? 1 : page;
  const start = (safePage - 1) * pageSize;
  return {
    items: sorted.slice(start, start + pageSize),
    page: safePage,
    totalPages,
    totalItems,
  };
}

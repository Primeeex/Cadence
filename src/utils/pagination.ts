export interface PageSlice<T> {
  items: T[];
  page: number;
  totalPages: number;
  startIndex: number;
  totalItems: number;
}

export function getTotalPages(totalItems: number, pageSize: number): number {
  const safeSize = Math.max(1, pageSize);
  return Math.max(1, Math.ceil(Math.max(0, totalItems) / safeSize));
}

export function clampPage(page: number, totalPages: number): number {
  const max = Math.max(1, totalPages);
  if (!Number.isFinite(page)) return 1;
  return Math.max(1, Math.min(max, Math.floor(page)));
}

export function paginateItems<T>(items: readonly T[], requestedPage: number, pageSize: number): PageSlice<T> {
  const safeSize = Math.max(1, pageSize);
  const totalPages = getTotalPages(items.length, safeSize);
  const page = clampPage(requestedPage, totalPages);
  const startIndex = (page - 1) * safeSize;
  return {
    items: items.slice(startIndex, startIndex + safeSize),
    page,
    totalPages,
    startIndex,
    totalItems: items.length,
  };
}

// Pure paging math for the admin Pager: page sizes, page counts and clamping.
export const PAGE_SIZES = [30, 60, 90, 120] as const
export type PageSize = (typeof PAGE_SIZES)[number]

export function pageCount(total: number, pageSize: number): number {
  if (total <= 0 || pageSize <= 0) return 1
  return Math.ceil(total / pageSize)
}

/** Keeps a 1-based page inside 1..pageCount. */
export function clampPage(page: number, total: number, pageSize: number): number {
  const last = pageCount(total, pageSize)
  if (!Number.isFinite(page)) return 1
  return Math.min(last, Math.max(1, Math.trunc(page)))
}

/** The 1-based page that still shows the first row of the current page after a page-size change. */
export function pageAfterSizeChange(page: number, oldSize: number, newSize: number, total: number): number {
  const firstRow = (Math.max(1, page) - 1) * oldSize
  return clampPage(Math.floor(firstRow / newSize) + 1, total, newSize)
}

export function isPageSize(n: number): n is PageSize {
  return (PAGE_SIZES as readonly number[]).includes(n)
}

/** Paged list endpoints answer with a plain array and the total match count in X-Total-Count. */
export const PAGE_SIZE = 100
const MAX_PAGE_SIZE = 500

/** { items, total } from a paged response. */
export function pageFrom(res) {
  const total = Number(res.headers?.['x-total-count'])
  return { items: res.data, total: Number.isFinite(total) ? total : res.data.length }
}

/** Every matching row (for CSV export), fetched in pages of 500. */
export async function fetchAllPages(fetchPage, params) {
  const all = []
  for (;;) {
    const { items, total } = await fetchPage({ ...params, limit: MAX_PAGE_SIZE, skip: all.length })
    all.push(...items)
    if (items.length === 0 || all.length >= total) return all
  }
}

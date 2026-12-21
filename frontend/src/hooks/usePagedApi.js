import { useCallback, useState } from 'react'
import { useApi } from './useApi'
import { PAGE_SIZE } from '../lib/paging'

/**
 * useApi for a paged list. `fetchPage({ limit, skip })` resolves to { items, total }.
 * `data` is { items, total } for everything loaded so far; `loadMore()` appends the next page.
 * ESLint checks `deps` like useApi's (see eslint.config.js).
 */
export function usePagedApi(fetchPage, deps) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const query = useApi(() => fetchPage({ limit: PAGE_SIZE, skip: 0 }), deps)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState(null)
  const { data, setData } = query
  const loaded = data?.items.length ?? 0

  const loadMore = useCallback(async () => {
    setLoadingMore(true)
    setMoreError(null)
    try {
      const next = await fetchPage({ limit: PAGE_SIZE, skip: loaded })
      setData(prev => ({ items: [...prev.items, ...next.items], total: next.total }))
    } catch (err) {
      setMoreError(err)
    } finally {
      setLoadingMore(false)
    }
    // fetchPage is a new function every render; `loaded` and the caller's deps decide what to fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, setData, ...deps])

  return { ...query, loadingMore, moreError, loadMore, hasMore: data ? loaded < data.total : false }
}

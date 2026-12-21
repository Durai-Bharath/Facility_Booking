import { describe, it, expect, vi } from 'vitest'
import { fetchAllPages, pageFrom } from './paging'

describe('paging', () => {
  it('reads the total from X-Total-Count, or falls back to the page length', () => {
    expect(pageFrom({ data: [1, 2], headers: { 'x-total-count': '40' } })).toEqual({ items: [1, 2], total: 40 })
    expect(pageFrom({ data: [1, 2], headers: {} })).toEqual({ items: [1, 2], total: 2 })
  })

  it('fetches every page for export, keeping the filters', async () => {
    const rows = Array.from({ length: 1200 }, (_, i) => i)
    const fetchPage = vi.fn(async ({ limit, skip }) => ({ items: rows.slice(skip, skip + limit), total: rows.length }))
    const all = await fetchAllPages(fetchPage, { date: '2027-01-05' })
    expect(all).toHaveLength(1200)
    expect(fetchPage).toHaveBeenCalledTimes(3)
    expect(fetchPage).toHaveBeenLastCalledWith({ date: '2027-01-05', limit: 500, skip: 1000 })
  })

  it('stops if the server returns an empty page early', async () => {
    const fetchPage = vi.fn(async () => ({ items: [], total: 99 }))
    expect(await fetchAllPages(fetchPage, {})).toEqual([])
    expect(fetchPage).toHaveBeenCalledOnce()
  })
})

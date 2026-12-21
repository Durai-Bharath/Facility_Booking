import { describe, it, expect } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { useApi } from './useApi'

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

describe('useApi', () => {
  it('starts loading and then holds the data', async () => {
    const { result } = renderHook(() => useApi(async () => [1, 2], []))
    expect(result.current.loading).toBe(true)
    await waitFor(() => expect(result.current.data).toEqual([1, 2]))
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('reports an error', async () => {
    const failure = new Error('boom')
    const { result } = renderHook(() => useApi(() => Promise.reject(failure), []))
    await waitFor(() => expect(result.current.error).toBe(failure))
    expect(result.current.loading).toBe(false)
  })

  it('keeps the data on screen while reloading', async () => {
    let n = 0
    const next = deferred()
    const { result } = renderHook(() => useApi(() => (n++ === 0 ? 'first' : next.promise), []))
    await waitFor(() => expect(result.current.data).toBe('first'))
    act(() => result.current.reload())
    expect(result.current.data).toBe('first')
    expect(result.current.refreshing).toBe(true)
    expect(result.current.loading).toBe(false)
    await act(async () => next.resolve('second'))
    expect(result.current.data).toBe('second')
    expect(result.current.refreshing).toBe(false)
  })

  it('shows loading again and ignores the stale answer when deps change', async () => {
    const slow = deferred()
    const fast = deferred()
    const { result, rerender } = renderHook(({ id }) => useApi(() => (id === 1 ? slow.promise : fast.promise), [id]), { initialProps: { id: 1 } })
    rerender({ id: 2 })
    expect(result.current.loading).toBe(true)
    await act(async () => fast.resolve('two'))
    await act(async () => slow.resolve('one'))
    expect(result.current.data).toBe('two')
  })
})

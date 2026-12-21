import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import api from './api'

// Replace the network layer with a stub adapter so the real interceptors run.
function respondWith(status, data = {}) {
  return vi.fn(async (config) => {
    const response = { data, status, statusText: String(status), headers: {}, config }
    if (status >= 400) {
      const error = new Error(`Request failed with status ${status}`)
      error.response = response
      error.config = config
      throw error
    }
    return response
  })
}

describe('api client', () => {
  const originalLocation = window.location

  beforeEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: { href: '/home' } })
  })
  afterEach(() => {
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation })
  })

  it('sends the stored token as a Bearer header', async () => {
    localStorage.setItem('token', 'abc123')
    const adapter = respondWith(200, { ok: true })
    const res = await api.get('/allFacilities', { adapter })
    expect(res.data).toEqual({ ok: true })
    expect(adapter.mock.calls[0][0].headers.Authorization).toBe('Bearer abc123')
  })

  it('sends no Authorization header when logged out', async () => {
    const adapter = respondWith(200)
    await api.get('/allFacilities', { adapter })
    expect(adapter.mock.calls[0][0].headers.Authorization).toBeUndefined()
  })

  it('clears the session and returns to the login page on 401', async () => {
    localStorage.setItem('token', 'expired')
    localStorage.setItem('user', JSON.stringify({ userId: 'fac1', role: 'faculty' }))
    await expect(api.get('/allFacilities', { adapter: respondWith(401) })).rejects.toThrow()
    expect(localStorage.getItem('token')).toBeNull()
    expect(localStorage.getItem('user')).toBeNull()
    expect(window.location.href).toBe('/')
  })

  it('keeps the session on other errors', async () => {
    localStorage.setItem('token', 'valid')
    await expect(api.get('/allFacilities', { adapter: respondWith(500) })).rejects.toThrow()
    expect(localStorage.getItem('token')).toBe('valid')
    expect(window.location.href).toBe('/home')
  })
})

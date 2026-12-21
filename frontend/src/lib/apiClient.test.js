import { describe, it, expect, vi } from 'vitest'
import api, { onUnauthorized } from './apiClient'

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

function signIn() {
  localStorage.setItem('token', 'tok')
  localStorage.setItem('user', JSON.stringify({ userId: 'fac1', role: 'faculty' }))
}

describe('api client', () => {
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

  it('clears the session and calls the registered handler on 401', async () => {
    signIn()
    const handler = vi.fn()
    const off = onUnauthorized(handler)
    await expect(api.get('/allFacilities', { adapter: respondWith(401) })).rejects.toThrow()
    off()
    expect(localStorage.getItem('token')).toBeNull()
    expect(localStorage.getItem('user')).toBeNull()
    expect(handler).toHaveBeenCalledOnce()
  })

  it("passes the server's reason to the handler", async () => {
    signIn()
    const handler = vi.fn()
    const off = onUnauthorized(handler)
    await expect(api.get('/allFacilities', { adapter: respondWith(401, { code: 'PASSWORD_CHANGED' }) })).rejects.toThrow()
    off()
    expect(handler).toHaveBeenCalledWith('PASSWORD_CHANGED')
  })

  it('leaves a failed login to the form (no sign-out handler)', async () => {
    const handler = vi.fn()
    const off = onUnauthorized(handler)
    await expect(api.post('/login', {}, { adapter: respondWith(401), skipAuthRedirect: true })).rejects.toThrow()
    off()
    expect(handler).not.toHaveBeenCalled()
  })

  it('keeps the session on other errors', async () => {
    signIn()
    await expect(api.get('/allFacilities', { adapter: respondWith(500) })).rejects.toThrow()
    expect(localStorage.getItem('token')).toBe('tok')
  })
})

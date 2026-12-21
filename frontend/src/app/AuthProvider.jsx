import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthContext } from './auth'
import { clearSession, isSessionKey, readSession, saveSession } from '../lib/session'
import { onUnauthorized } from '../lib/apiClient'
import { login as loginRequest } from '../features/auth/api'

export const SESSION_EXPIRED_NOTICE = 'Your session has expired. Please sign in again.'

/**
 * The single source of the signed-in user. Pages read it with useAuth(); nothing else reads
 * localStorage. A 401 from any API call signs out here, without a page reload, and leaves a
 * notice for the login page.
 */
export default function AuthProvider({ children }) {
  const [user, setUser] = useState(() => readSession()?.user ?? null)
  const [notice, setNotice] = useState('')

  const logout = useCallback((message = '') => {
    clearSession()
    setUser(null)
    setNotice(message)
  }, [])

  const login = useCallback(async (userId, password) => {
    const data = await loginRequest(userId, password)
    const next = { userId: data.userId, role: data.role }
    saveSession(data.token, next)
    setNotice('')
    setUser(next)
    return next
  }, [])

  useEffect(() => onUnauthorized(() => logout(SESSION_EXPIRED_NOTICE)), [logout])

  // Signing in or out in another tab applies here too.
  useEffect(() => {
    const onStorage = e => { if (isSessionKey(e.key)) setUser(readSession()?.user ?? null) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const value = useMemo(() => ({ user, login, logout, notice }), [user, login, logout, notice])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

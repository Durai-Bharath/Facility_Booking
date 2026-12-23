import { useCallback, useEffect, useMemo, useState } from 'react'
import { AuthContext } from './auth'
import { clearSession, isSessionKey, readSession, saveSession } from '../lib/session'
import { onUnauthorized } from '../lib/apiClient'
import { login as loginRequest } from '../features/auth/api'
import { changePassword as changePasswordRequest } from '../features/account/api'

export const SESSION_EXPIRED_NOTICE = 'Your session has expired. Please sign in again.'
// Why the server ended a session, by its error code; anything else reads as an expired session.
const SIGNED_OUT_NOTICES = {
  PASSWORD_CHANGED: 'Your password was changed. Please sign in with the new password.',
  ACCOUNT_REMOVED: 'Your account no longer exists. Ask your administrator if this is a mistake.',
}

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
    const next = { userId: data.userId, role: data.role, name: data.name || '' }
    saveSession(data.token, next)
    setNotice('')
    setUser(next)
    return next
  }, [])

  // The server signs out every other session of this user; the token it returns keeps this one.
  const changePassword = useCallback(async (currentPassword, newPassword) => {
    const data = await changePasswordRequest(currentPassword, newPassword)
    const current = readSession()
    if (current) saveSession(data.token, current.user)
    return data
  }, [])

  /** After the signed-in user's own name was edited. */
  const setName = useCallback(name => {
    const current = readSession()
    if (!current) return
    const next = { ...current.user, name }
    saveSession(current.token, next)
    setUser(next)
  }, [])

  useEffect(() => onUnauthorized(code => logout(SIGNED_OUT_NOTICES[code] ?? SESSION_EXPIRED_NOTICE)), [logout])

  // Signing in or out in another tab applies here too.
  useEffect(() => {
    const onStorage = e => { if (isSessionKey(e.key)) setUser(readSession()?.user ?? null) }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const value = useMemo(() => ({ user, login, logout, notice, changePassword, setName }), [user, login, logout, notice, changePassword, setName])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

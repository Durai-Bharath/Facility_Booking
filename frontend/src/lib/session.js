import { ALL_ROLES } from '../constants/roles'

// The only place that reads or writes the stored login. Keys are unchanged so existing sessions survive the upgrade.
const TOKEN_KEY = 'token'
const USER_KEY = 'user'

/** The stored session, or null if it is missing or unreadable. */
export function readSession() {
  try {
    const token = localStorage.getItem(TOKEN_KEY)
    const user = JSON.parse(localStorage.getItem(USER_KEY) || 'null')
    // A role that no longer exists (a session from an older version) could open no page: sign in again.
    if (!token || !user?.userId || !ALL_ROLES.includes(user.role)) return null
    return { token, user: { userId: user.userId, role: user.role, name: user.name || '' } }
  } catch {
    return null
  }
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function saveSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify({ userId: user.userId, role: user.role, name: user.name || '' }))
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

/** True when a storage event (from another tab) touched the session. */
export function isSessionKey(key) {
  return key === null || key === TOKEN_KEY || key === USER_KEY
}

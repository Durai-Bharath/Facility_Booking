import { createContext, useContext } from 'react'

export const AuthContext = createContext(null)

/** { user, login(userId, password), logout(message?), notice, changePassword, setName } — see AuthProvider. */
export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>')
  return value
}

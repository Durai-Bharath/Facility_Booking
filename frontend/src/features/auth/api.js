import api from '../../lib/apiClient'

/** A 401 here means wrong credentials, so it must not trigger the expired-session sign-out. */
export function login(userId, password) {
  return api.post('/login', { userId, password }, { skipAuthRedirect: true }).then(res => res.data)
}

/** Asks for a reset link by email. Succeeds whether or not the user ID exists. */
export const requestPasswordReset = userId => api.post('/password-reset', { userId }).then(res => res.data)
/** Sets a new password with the token from the link. */
export const confirmPasswordReset = (token, newPassword) => api.post('/password-reset/confirm', { token, newPassword }).then(res => res.data)

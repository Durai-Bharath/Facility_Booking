import api from '../../lib/apiClient'

/** A 401 here means wrong credentials, so it must not trigger the expired-session sign-out. */
export function login(userId, password) {
  return api.post('/login', { userId, password }, { skipAuthRedirect: true }).then(res => res.data)
}

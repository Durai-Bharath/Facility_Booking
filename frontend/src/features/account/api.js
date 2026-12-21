import api from '../../lib/apiClient'

/** Change your own password. Resolves to { message, token }: the new token keeps this session signed in. */
export function changePassword(currentPassword, newPassword) {
  return api.post('/account/password', { currentPassword, newPassword }).then(res => res.data)
}

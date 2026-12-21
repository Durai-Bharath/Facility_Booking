import axios from 'axios'
import { clearSession, getToken } from './session'

// Without VITE_BACKEND_URL, requests go to /api on the same origin (the Vite dev proxy in development).
export const API_BASE_URL = import.meta.env.VITE_BACKEND_URL || '/api'

const api = axios.create({ baseURL: API_BASE_URL })

let unauthorizedHandler = null

/**
 * Register what happens when the server rejects the session (401). The AuthProvider uses this to
 * sign out inside the app instead of reloading the page. The handler gets the server's error code
 * (e.g. PASSWORD_CHANGED) so the login page can say why. Returns an unregister function.
 */
export function onUnauthorized(handler) {
  unauthorizedHandler = handler
  return () => {
    if (unauthorizedHandler === handler) unauthorizedHandler = null
  }
}

api.interceptors.request.use(config => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  res => res,
  err => {
    // A 401 from the login call means wrong credentials, not an expired session: leave it to the form.
    if (err.response?.status === 401 && !err.config?.skipAuthRedirect) {
      clearSession()
      unauthorizedHandler?.(err.response.data?.code)
    }
    return Promise.reject(err)
  }
)

export default api

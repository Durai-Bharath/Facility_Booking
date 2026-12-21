/**
 * A user-facing message for a failed API call.
 * The API returns { error, code } (a few older endpoints use `message`); network failures have no response.
 */
export function getErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (err?.response) {
    const data = err.response.data
    return (typeof data?.error === 'string' && data.error) || (typeof data?.message === 'string' && data.message) || fallback
  }
  if (err?.request) return 'Could not reach the server. Check your connection and try again.'
  return fallback
}

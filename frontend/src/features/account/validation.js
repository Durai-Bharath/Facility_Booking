// Same rule as the server (bcrypt uses at most 72 bytes).
export const MAX_PASSWORD = 72

/** Check the form; returns { field: message } for each problem. */
export function validatePasswordForm({ current, next, confirm }) {
  const errors = {}
  if (!current) errors.current = 'Enter your current password.'
  if (!next) errors.next = 'Enter a new password.'
  else if (next.length > MAX_PASSWORD) errors.next = `Use at most ${MAX_PASSWORD} characters.`
  else if (next === current) errors.next = 'Choose a password different from the current one.'
  if (next && confirm !== next) errors.confirm = 'The two new passwords do not match.'
  return errors
}

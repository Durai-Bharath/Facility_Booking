import { describe, it, expect } from 'vitest'
import { getErrorMessage } from './errors'

describe('getErrorMessage', () => {
  it('prefers the API error field', () => {
    expect(getErrorMessage({ response: { data: { error: 'Hall already booked', message: 'x' } } })).toBe('Hall already booked')
  })
  it('falls back to the legacy message field', () => {
    expect(getErrorMessage({ response: { data: { message: 'All fields required' } } })).toBe('All fields required')
  })
  it('uses the fallback for unexpected bodies', () => {
    expect(getErrorMessage({ response: { data: '<html>' } }, 'Booking failed')).toBe('Booking failed')
  })
  it('explains network failures', () => {
    expect(getErrorMessage({ request: {} })).toMatch(/Could not reach the server/)
  })
})

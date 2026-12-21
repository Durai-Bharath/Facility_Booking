import { describe, it, expect } from 'vitest'
import { validatePasswordForm } from './validation'

describe('password form', () => {
  it('accepts a valid change', () => {
    expect(validatePasswordForm({ current: 'old', next: 'new-one', confirm: 'new-one' })).toEqual({})
  })
  it('reports each problem on its field', () => {
    expect(validatePasswordForm({ current: '', next: '', confirm: '' })).toEqual({ current: expect.any(String), next: expect.any(String) })
    expect(validatePasswordForm({ current: 'a', next: 'a', confirm: 'a' }).next).toMatch(/different/)
    expect(validatePasswordForm({ current: 'a', next: 'b', confirm: 'c' }).confirm).toMatch(/do not match/)
    expect(validatePasswordForm({ current: 'a', next: 'x'.repeat(73), confirm: 'x'.repeat(73) }).next).toMatch(/72/)
  })
})

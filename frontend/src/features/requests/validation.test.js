import { describe, it, expect } from 'vitest'
import { requestErrors } from './validation'

const pdf = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })
const ok = { date: '2027-01-05', startTime: '10:00', endTime: '12:00', eventName: 'Fest', additionalInfo: '' }

describe('auditorium request form', () => {
  it('accepts a complete request', () => {
    expect(requestErrors(ok, pdf)).toEqual({})
  })
  it('reports missing fields, a backwards time range and a missing PDF', () => {
    const errors = requestErrors({ ...ok, date: '', endTime: '09:00', eventName: '  ' }, null)
    expect(Object.keys(errors).sort()).toEqual(['date', 'endTime', 'eventName', 'pdf'])
    expect(errors.endTime).toMatch(/after the start/)
  })
})

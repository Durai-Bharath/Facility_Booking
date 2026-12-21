import { describe, it, expect } from 'vitest'
import { describeDetails, detailsErrors, detailsFromForm, typeLabel } from './facilityTypes'

describe('facility details', () => {
  it('turns the form into the request body', () => {
    expect(detailsFromForm({ location: ' Block A ', capacity: '500', features: 'AC, Projector, ,Sound' }))
      .toEqual({ location: 'Block A', capacity: 500, features: ['AC', 'Projector', 'Sound'] })
    expect(detailsFromForm({ location: '', capacity: '', features: '' })).toEqual({ location: '', capacity: null, features: [] })
  })

  it('rejects a capacity that is not a positive whole number', () => {
    for (const capacity of ['0', '-3', '2.5', 'many']) expect(detailsErrors({ capacity, features: '' }).capacity).toBeTruthy()
    expect(detailsErrors({ capacity: '', features: '' })).toEqual({})
  })

  it('describes details and names types', () => {
    expect(describeDetails({ location: 'Block B', capacity: 300, features: ['Stage'] })).toBe('Block B · 300 seats · Stage')
    expect(typeLabel('auditorium')).toBe('Auditorium')
  })
})

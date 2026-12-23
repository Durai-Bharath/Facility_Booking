import { describe, expect, it } from 'vitest'
import { describeDetails, detailsFromForm, facilityErrors, formFrom } from './facilityForm'

const form = { name: ' KP101 ', location: ' Block A ', capacity: '60', features: 'AC, , Projector ' }

describe('facility form', () => {
  it('turns form values into a request body, with a capacity only where it applies', () => {
    expect(detailsFromForm(form, true)).toEqual({ name: 'KP101', location: 'Block A', capacity: 60, features: ['AC', 'Projector'] })
    expect(detailsFromForm(form, false)).not.toHaveProperty('capacity')
  })

  it('asks for a name, and for seats except on projectors', () => {
    expect(Object.keys(facilityErrors({ name: ' ', capacity: '', features: '' }, true))).toEqual(['name', 'capacity'])
    expect(facilityErrors({ name: 'P1', capacity: '', features: '' }, false)).toEqual({})
    expect(facilityErrors({ ...form, capacity: '1.5' }, true).capacity).toMatch(/seats/)
  })

  it('round-trips a facility through the form', () => {
    const facility = { name: 'H1', location: 'Block C', capacity: 120, features: ['AC'] }
    expect(detailsFromForm(formFrom(facility), true)).toEqual(facility)
    expect(describeDetails(facility)).toBe('Block C · AC')
  })
})

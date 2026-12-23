import { describe, expect, it } from 'vitest'
import { BUILT_IN_TYPES as types } from '../../app/facilityTypes'
import { findFree } from './freeFacilities'

const date = '2026-12-21'
const facilities = [
  { name: 'R10', type: 'room', capacity: 60 }, { name: 'R2', type: 'room', capacity: 120 }, { name: 'H1', type: 'hall', capacity: 80 }, { name: 'P1', type: 'projector' },
  { name: 'R3', type: 'room', capacity: 90, maintenance: [{ from: '2026-12-20', to: date, reason: 'AC' }] },
]
const usage = {
  R10: { usage: [{ startTime: '09:20', endTime: '10:00' }], pending: [] },
  H1: { usage: [], pending: [{ startTime: '09:00', endTime: '10:00' }, { startTime: '12:00', endTime: '13:00' }] },
}
const names = changes => findFree({ facilities, types, usage, date, range: { startTime: '08:30', endTime: '09:20' }, seats: 0, type: '', ...changes }).map(f => f.name)

describe('findFree', () => {
  it('lists what is free for the whole range, by type and name, without facilities under maintenance', () => {
    expect(names()).toEqual(['R2', 'R10', 'P1', 'H1'])
    expect(names({ range: { startTime: '08:30', endTime: '09:30' } })).toEqual(['R2', 'P1', 'H1'])
    expect(names({ date: '2026-12-22' })).toContain('R3')
  })
  it('with seats, keeps only rooms that are big enough, the closest fit first', () => {
    expect(names({ seats: 70 })).toEqual(['H1', 'R2'])
    expect(names({ seats: 70, type: 'room' })).toEqual(['R2'])
  })
  it('counts the pending requests for that time only', () => {
    expect(findFree({ facilities, types, usage, date, range: { startTime: '08:30', endTime: '09:20' }, seats: 0, type: 'hall' })[0].pending).toBe(1)
  })
})

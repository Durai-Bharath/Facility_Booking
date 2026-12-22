import { describe, expect, it } from 'vitest'
import { facilitySummary, matchesFilter, roomFilterChips } from './facilityFilters'

const rooms = [{ name: 'KP101' }, { name: 'KP102' }, { name: 'CSE-201' }]

describe('classroom filters', () => {
  it('splits KP rooms from department rooms', () => {
    expect(rooms.filter(r => matchesFilter(r, 'kp')).map(r => r.name)).toEqual(['KP101', 'KP102'])
    expect(rooms.filter(r => matchesFilter(r, 'dept')).map(r => r.name)).toEqual(['CSE-201'])
    expect(roomFilterChips(rooms).map(c => c.count)).toEqual([3, 2, 1])
  })

  it('offers no filter when every room is of one kind', () => {
    expect(roomFilterChips(rooms.slice(0, 2))).toEqual([])
  })
})

it('summarises seats and location', () => {
  expect(facilitySummary({ capacity: 60, location: 'Block A' })).toBe('60 seats · Block A')
  expect(facilitySummary({ capacity: null, location: '' })).toBe('')
})

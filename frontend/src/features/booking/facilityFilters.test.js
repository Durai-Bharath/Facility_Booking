import { describe, it, expect } from 'vitest'
import { facilityLabel, filterChips, matchesFilter } from './facilityFilters'

const list = [
  { name: 'KP101', type: 'room' }, { name: 'CSE-1', type: 'room' }, { name: 'LAB1', type: 'lab' }, { name: 'P1', type: 'projector' },
]

describe('facility filters', () => {
  it('splits rooms into KP and department rooms', () => {
    expect(list.filter(f => matchesFilter(f, 'kp')).map(f => f.name)).toEqual(['KP101'])
    expect(list.filter(f => matchesFilter(f, 'dept')).map(f => f.name)).toEqual(['CSE-1'])
    expect(facilityLabel(list[1])).toBe('Department room')
  })

  it('offers only types that occur, with counts', () => {
    expect(filterChips(list).map(c => [c.value, c.count])).toEqual([['', 4], ['kp', 1], ['dept', 1], ['lab', 1], ['projector', 1]])
  })
})

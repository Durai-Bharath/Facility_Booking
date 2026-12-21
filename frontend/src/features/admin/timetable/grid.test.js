import { describe, it, expect } from 'vitest'
import { SLOT_COUNT, assign, dayPeriodOf, gridFromServer, gridToServer, slotOf } from './grid'

describe('timetable grid', () => {
  it('maps slots to day and period both ways', () => {
    expect(slotOf(1, 1)).toBe(0)
    expect(slotOf(5, 8)).toBe(SLOT_COUNT - 1)
    expect(dayPeriodOf(slotOf(3, 4))).toEqual({ day: 3, periodNo: 4 })
  })

  it('places server periods by their day and period, ignoring free ones', () => {
    const grid = gridFromServer([
      { day: 2, periodNo: 3, free: false, courseCode: 'CS1', roomNo: 'KP1' },
      { day: 1, periodNo: 1, free: true },
    ])
    expect(grid[slotOf(2, 3)]).toMatchObject({ courseCode: 'CS1', roomNo: 'KP1', periodId: '3-2', startTime: '10:30' })
    expect(grid.filter(Boolean)).toHaveLength(1)
  })

  it('uses the default room for a class course and the default lab for a lab course', () => {
    const defaults = { room: 'KP1', lab: 'Lab A' }
    expect(assign({ courseCode: 'A', staffName: 'S', lab: false }, 0, defaults)).toMatchObject({ roomNo: 'KP1', lab: '' })
    expect(assign({ courseCode: 'B', staffName: 'S', lab: true }, 0, defaults)).toMatchObject({ roomNo: '', lab: 'Lab A' })
  })

  it('sends all 40 periods, free ones included', () => {
    const out = gridToServer(gridFromServer([]))
    expect(out).toHaveLength(SLOT_COUNT)
    expect(out[0]).toMatchObject({ periodId: '1-1', free: true })
  })
})

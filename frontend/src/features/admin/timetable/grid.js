import { PERIOD_TIMES, PERIODS_PER_DAY } from '../../../constants/periods'

export const WEEKDAYS = [1, 2, 3, 4, 5]
export const SLOT_COUNT = WEEKDAYS.length * PERIODS_PER_DAY

/** Slot index 0..39 ↔ day 1..5 and period 1..8 (Monday's periods first). */
export const slotOf = (day, periodNo) => (day - 1) * PERIODS_PER_DAY + (periodNo - 1)
export const dayPeriodOf = index => ({ day: Math.floor(index / PERIODS_PER_DAY) + 1, periodNo: (index % PERIODS_PER_DAY) + 1 })

function base(index) {
  const { day, periodNo } = dayPeriodOf(index)
  const t = PERIOD_TIMES[periodNo - 1]
  return { periodNo, day, periodId: `${periodNo}-${day}`, startTime: t.start, endTime: t.end }
}

const isAssigned = p => Boolean(p) && (p.free === false || Boolean(p.courseCode || p.staffName || p.roomNo || p.lab || p.projector))

/** The server's period list → 40 grid cells (null = free). Missing or partial lists give an empty grid. */
export function gridFromServer(periods) {
  const grid = Array(SLOT_COUNT).fill(null)
  for (const p of periods || []) {
    if (!isAssigned(p) || p.day < 1 || p.day > 5 || p.periodNo < 1 || p.periodNo > PERIODS_PER_DAY) continue
    grid[slotOf(p.day, p.periodNo)] = {
      ...base(slotOf(p.day, p.periodNo)),
      free: false,
      courseCode: p.courseCode || '', staffName: p.staffName || '', roomNo: p.roomNo || '', lab: p.lab || '', projector: p.projector || '',
    }
  }
  return grid
}

/** Put a course in a slot, using the default room or lab for it. */
export function assign(course, index, defaults) {
  return {
    ...base(index),
    free: false,
    courseCode: course.courseCode, staffName: course.staffName,
    roomNo: course.lab ? '' : defaults.room, lab: course.lab ? defaults.lab : '', projector: '',
  }
}

/** 40 cells → the full list the server stores (free cells included). */
export function gridToServer(grid) {
  return grid.map((cell, index) => cell || { ...base(index), free: true, roomNo: '', lab: '', staffName: '', courseCode: '' })
}

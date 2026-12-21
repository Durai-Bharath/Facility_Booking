import { describe, it, expect } from 'vitest'
import { todayStr, dayOfWeek, addDays, daysFromToday, hasStarted, inBookingWindow, timesOverlap, formatDate } from './campusTime'

const LATE_EVENING_UTC = new Date('2026-12-22T18:45:00Z') // 00:15 on Wed 23 Dec in IST
const MORNING_IST = new Date('2026-12-23T04:00:00Z') // 09:30 IST

describe('campusTime (frontend)', () => {
  it('uses the IST date whatever the browser zone', () => {
    expect(todayStr(LATE_EVENING_UTC)).toBe('2026-12-23')
    expect(dayOfWeek('2026-12-23')).toBe(3)
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(daysFromToday('2027-02-21', LATE_EVENING_UTC)).toBe(60)
  })

  it('matches the server’s started and window rules', () => {
    expect(hasStarted('2026-12-23', '09:25', MORNING_IST)).toBe(true)
    expect(hasStarted('2026-12-23', '10:30', MORNING_IST)).toBe(false)
    expect(inBookingWindow('student_rep', '2026-12-29', MORNING_IST)).toBe(true)
    expect(inBookingWindow('student_rep', '2026-12-30', MORNING_IST)).toBe(false)
    expect(inBookingWindow('faculty', '2027-02-21', MORNING_IST)).toBe(true)
    expect(inBookingWindow('faculty', '2027-02-22', MORNING_IST)).toBe(false)
    expect(inBookingWindow('faculty', '2026-12-22', MORNING_IST)).toBe(false)
  })
})

describe('timesOverlap', () => {
  it('detects overlap', () => expect(timesOverlap('10:00', '11:00', '10:45', '11:00')).toBe(true))
  it('treats touching ranges as free', () => {
    expect(timesOverlap('10:00', '11:00', '11:00', '11:15')).toBe(false)
    expect(timesOverlap('10:00', '11:00', '09:45', '10:00')).toBe(false)
  })
})

describe('formatDate', () => {
  it('formats a calendar date without shifting it', () => expect(formatDate('2026-12-21')).toMatch(/Mon.*21.*Dec.*2026/))
  it('returns an empty string for no date', () => expect(formatDate('')).toBe(''))
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { barSegment, freeStarts, requestableDates, validEnds } from './eventSlots'

const SLOTS = [
  { start: '08:00', end: '08:15' }, { start: '08:15', end: '08:30' }, { start: '08:30', end: '08:45' },
  { start: '08:45', end: '09:00' }, { start: '09:00', end: '09:15' },
]
const booked = [{ startTime: '08:30', endTime: '08:45' }]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T08:10:00+05:30')) // Monday 08:10 IST
})
afterEach(() => vi.useRealTimers())

describe('hall slots', () => {
  it('offers starts that are free and not yet started', () => {
    expect(freeStarts(booked, '2026-12-21', SLOTS)).toEqual(['08:15', '08:45', '09:00'])
    expect(freeStarts(booked, '2026-12-22', SLOTS)).toEqual(['08:00', '08:15', '08:45', '09:00'])
  })

  it('offers only ends reachable without crossing a booking', () => {
    expect(validEnds('08:00', booked, SLOTS)).toEqual(['08:15', '08:30'])
    expect(validEnds('08:45', booked, SLOTS)).toEqual(['09:00', '09:15'])
    expect(validEnds('07:00', booked, SLOTS)).toEqual([])
  })

  it('treats a booking that ends when a slot starts as not overlapping', () => {
    expect(validEnds('08:45', [{ startTime: '08:00', endTime: '08:45' }], SLOTS)).toEqual(['09:00', '09:15'])
  })

  it('places a booking on the day bar', () => {
    expect(barSegment('08:15', '08:45', SLOTS)).toEqual({ left: 20, width: 40 })
  })

  it('lists every day of the window, weekends included', () => {
    const dates = requestableDates('faculty')
    expect(dates[0]).toBe('2026-12-21')
    expect(dates).toContain('2026-12-26') // Saturday
    expect(dates).toContain('2026-12-27') // Sunday
    expect(dates.at(-1)).toBe('2027-02-19') // 60 days ahead
    expect(dates).toHaveLength(61)
    expect(requestableDates('admin').at(-1)).toBe('2027-12-21')
  })
})

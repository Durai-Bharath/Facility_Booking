import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultBookingDate } from './today'

const at = iso => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(iso)) }
afterEach(() => vi.useRealTimers())

describe('defaultBookingDate', () => {
  const dates = ['2026-12-21', '2026-12-22', '2026-12-23']
  it('opens on today while a period is still to start', () => {
    at('2026-12-21T15:00:00+05:30')
    expect(defaultBookingDate(dates)).toBe('2026-12-21')
  })
  it('moves to the next open date once the last period has started', () => {
    at('2026-12-21T16:00:00+05:30')
    expect(defaultBookingDate(dates)).toBe('2026-12-22')
  })
  it('uses the next date when today is not open', () => {
    at('2026-12-20T10:00:00+05:30')
    expect(defaultBookingDate(dates)).toBe('2026-12-21')
  })
})

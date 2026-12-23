import { describe, it, expect } from 'vitest'
import { canWithdraw } from './requests'

const NOW = new Date('2027-01-05T04:30:00Z') // 10:00 IST on 5 Jan 2027

describe('canWithdraw', () => {
  it('allows pending requests', () => {
    expect(canWithdraw({ status: 'pending', date: '2027-01-01', startTime: '09:00' }, NOW)).toBe(true)
  })
  it('allows accepted requests until the event starts', () => {
    expect(canWithdraw({ status: 'accepted', date: '2027-01-05', startTime: '10:30' }, NOW)).toBe(true)
    expect(canWithdraw({ status: 'accepted', date: '2027-01-05', startTime: '10:00' }, NOW)).toBe(false)
  })
  it('never allows an accepted class request: it is part of the timetable', () => {
    expect(canWithdraw({ purpose: 'class', status: 'accepted', date: '2027-02-01', startTime: '10:00' }, NOW)).toBe(false)
    expect(canWithdraw({ purpose: 'class', status: 'pending', weekly: true, day: 1, startTime: '10:00' }, NOW)).toBe(true)
  })
  it('never allows decided or withdrawn requests', () => {
    expect(canWithdraw({ status: 'rejected', date: '2027-02-01', startTime: '10:00' }, NOW)).toBe(false)
    expect(canWithdraw({ status: 'withdrawn', date: '2027-02-01', startTime: '10:00' }, NOW)).toBe(false)
  })
})

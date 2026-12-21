import { describe, it, expect } from 'vitest';
import { cjsRequire } from '../helpers/testApp.js';

const t = cjsRequire('../../src/lib/campusTime');

// 2026-12-23 is a Wednesday. 18:45 UTC on the 22nd is already 00:15 on the 23rd in IST.
const LATE_EVENING_UTC = new Date('2026-12-22T18:45:00Z');
const MORNING_IST = new Date('2026-12-23T04:00:00Z'); // 09:30 IST

describe('campus time (Asia/Kolkata)', () => {
  it('uses the campus date, not the server date', () => {
    expect(t.todayStr(LATE_EVENING_UTC)).toBe('2026-12-23');
    expect(t.nowMinutes(LATE_EVENING_UTC)).toBe(15);
  });

  it('computes weekdays and Mondays from date strings alone', () => {
    expect(t.dayOfWeek('2026-12-23')).toBe(3);
    expect(t.dayOfWeek('2026-12-27')).toBe(0);
    expect(t.mondayOf('2026-12-23')).toBe('2026-12-21');
    expect(t.mondayOf('2026-12-27')).toBe('2026-12-21');
    expect(t.mondayOf('2026-12-21')).toBe('2026-12-21');
    expect(t.currentMonday(LATE_EVENING_UTC)).toBe('2026-12-21');
  });

  it('stores dates as UTC midnight and reads them back unchanged', () => {
    const stored = t.weekStartOf('2027-01-01');
    expect(stored.toISOString()).toBe('2026-12-28T00:00:00.000Z');
    expect(t.fromStoredDate(stored)).toBe('2026-12-28');
  });

  it('crosses month and year boundaries', () => {
    expect(t.addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(t.addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(t.dateInWeek('2026-12-28', 5)).toBe('2027-01-01');
  });

  it('measures days from today in campus time', () => {
    expect(t.daysFromToday('2026-12-23', LATE_EVENING_UTC)).toBe(0);
    expect(t.daysFromToday('2027-02-21', LATE_EVENING_UTC)).toBe(60);
    expect(t.daysFromToday('2026-12-22', LATE_EVENING_UTC)).toBe(-1);
  });

  it('knows whether a campus date and time has started', () => {
    expect(t.hasStarted('2026-12-23', '09:25', MORNING_IST)).toBe(true);
    expect(t.hasStarted('2026-12-23', '09:30', MORNING_IST)).toBe(true);
    expect(t.hasStarted('2026-12-23', '10:30', MORNING_IST)).toBe(false);
    expect(t.hasStarted('2026-12-22', '23:59', MORNING_IST)).toBe(true);
    expect(t.hasStarted('2026-12-24', '00:00', MORNING_IST)).toBe(false);
  });
});

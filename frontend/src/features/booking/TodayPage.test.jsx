import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import TodayPage from './TodayPage'
import * as bookingApi from './api'

vi.mock('./api', () => ({
  getMyWeekPeriods: vi.fn(),
  getHolidays: vi.fn(),
  getSpecialDays: vi.fn(),
  freeMyBooking: vi.fn(),
}))

// Monday 21 Dec 2026, 09:00 in IST: period 1 (08:30) has started, period 2 (09:25) has not.
const NOW = new Date('2026-12-21T09:00:00+05:30')

const period = (periodNo, extra = {}) => ({
  periodNo, day: 1, periodId: `${periodNo}-1`, free: true, ownBookings: [],
  startTime: ['08:30', '09:25', '10:30', '11:25', '13:10', '14:05', '15:00', '15:55'][periodNo - 1], endTime: '', ...extra,
})
const week = [
  period(1, { free: false, roomNo: 'KP1', courseCode: 'CS1' }),
  period(2, { free: false, roomNo: 'KP9', courseCode: 'CS2', ownBookings: ['KP9'] }),
  ...[3, 4, 5, 6, 7, 8].map(n => period(n)),
  { ...period(1), day: 2, periodId: '1-2' }, // Tuesday: not shown today
]

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  bookingApi.getMyWeekPeriods.mockResolvedValue(week)
  bookingApi.getHolidays.mockResolvedValue([])
  bookingApi.getSpecialDays.mockResolvedValue([])
})
afterEach(() => vi.useRealTimers())

const cardOf = async n => (await screen.findByRole('heading', { name: `Period ${n}` })).closest('li')

describe("Today's periods page", () => {
  it("shows today's eight periods in IST, and locks the one that has started", async () => {
    renderPage(<TodayPage />, { user: { userId: 'fac1', role: 'faculty' }, path: '/booking' })
    expect(await screen.findByRole('heading', { level: 1, name: "Today's Periods" })).toBeInTheDocument()
    expect(screen.getByText(/21 Dec,? 2026/)).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { name: /^Period \d$/ })).toHaveLength(8)
    expect(within(await cardOf(1)).getByText(/can no longer be changed/)).toBeInTheDocument()
    expect(within(await cardOf(3)).getByRole('button', { name: 'Book room or lab' })).toBeInTheDocument()
  })

  it('frees your own booking after confirmation', async () => {
    const user = userEvent.setup()
    bookingApi.freeMyBooking.mockResolvedValue({})
    renderPage(<TodayPage />, { user: { userId: 'fac1', role: 'faculty' } })
    await user.click(within(await cardOf(2)).getByRole('button', { name: 'Free my booking' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('KP9 will be released')
    await user.click(screen.getByRole('button', { name: 'Free booking' }))
    expect(bookingApi.freeMyBooking).toHaveBeenCalledWith('2-1')
  })

  it('is read-only for students', async () => {
    renderPage(<TodayPage />, { user: { userId: 'stu1', role: 'student' }, path: '/booking' })
    await cardOf(3)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'My Timetable' })).toBeInTheDocument()
    expect(screen.getByText(/your classes today/)).toBeInTheDocument()
  })

  it('says when today is a holiday', async () => {
    bookingApi.getHolidays.mockResolvedValue([{ date: '2026-12-21', label: 'Founders Day' }])
    renderPage(<TodayPage />, { user: { userId: 'fac1', role: 'faculty' } })
    expect(await screen.findByText('Holiday: Founders Day')).toBeInTheDocument()
  })
})

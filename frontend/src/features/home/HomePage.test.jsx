import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderPage } from '../../test/renderPage'
import HomePage from './HomePage'
import * as bookingApi from '../booking/api'
import * as requestsApi from '../requests/api'
import * as adminApi from '../admin/api'

vi.mock('../booking/api', () => ({ getMyWeekPeriods: vi.fn(), getHolidays: vi.fn(), getSpecialDays: vi.fn() }))
vi.mock('../requests/api', () => ({ getMyHallRequests: vi.fn(), getMyAuditoriumRequests: vi.fn() }))
vi.mock('../admin/api', () => ({ getRequests: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T09:00:00+05:30')) // Monday
  bookingApi.getMyWeekPeriods.mockResolvedValue([
    { periodNo: 1, day: 1, free: false, courseCode: 'CS101', roomNo: 'KP101', startTime: '08:30', endTime: '09:20' },
    { periodNo: 3, day: 1, free: false, courseCode: 'CS101', roomNo: 'KP101', startTime: '10:30', endTime: '11:20' },
    { periodNo: 2, day: 1, free: true, startTime: '09:25', endTime: '10:15' },
  ])
  bookingApi.getHolidays.mockResolvedValue([])
  bookingApi.getSpecialDays.mockResolvedValue([])
  requestsApi.getMyHallRequests.mockResolvedValue([
    { _id: 'h1', status: 'pending', hallName: 'Hall A', date: '2026-12-23', startTime: '10:00', endTime: '11:00', eventName: 'Talk' },
    { _id: 'h2', status: 'rejected', hallName: 'Hall A', date: '2026-12-22', startTime: '10:00', endTime: '11:00', eventName: 'Old' },
  ])
  requestsApi.getMyAuditoriumRequests.mockResolvedValue([])
  adminApi.getRequests.mockImplementation(type => Promise.resolve(type === 'hall' ? [{}, {}, {}] : [{}]))
})
afterEach(() => vi.useRealTimers())

const card = async title => (await screen.findByRole('heading', { name: title })).closest('section')

describe('Home (Q11)', () => {
  it("shows faculty today's classes and their own open requests", async () => {
    renderPage(<HomePage />, { user: { userId: 'fac1', role: 'faculty' } })
    const today = await card('Your periods today')
    expect(await within(today).findByText('2 periods today · 1 still to come')).toBeInTheDocument()
    const mine = await card('Your requests')
    expect(await within(mine).findByText('Talk')).toBeInTheDocument()
    expect(within(mine).queryByText('Old')).not.toBeInTheDocument()
    expect(requestsApi.getMyAuditoriumRequests).toHaveBeenCalled()
    expect(adminApi.getRequests).not.toHaveBeenCalled()
  })

  it('shows a student only their classes, and never asks for requests', async () => {
    renderPage(<HomePage />, { user: { userId: 'stu1', role: 'student' } })
    await card('Your classes today')
    expect(screen.queryByRole('heading', { name: 'Your requests' })).not.toBeInTheDocument()
    expect(requestsApi.getMyHallRequests).not.toHaveBeenCalled()
  })

  it('shows the admin how many requests wait for a decision', async () => {
    renderPage(<HomePage />, { user: { userId: 'admin1', role: 'admin' } })
    const pending = await card('Waiting for your decision')
    expect(await within(pending).findByText('3')).toBeInTheDocument()
    expect(within(pending).getByText('1')).toBeInTheDocument()
    expect(bookingApi.getMyWeekPeriods).not.toHaveBeenCalled()
  })

  it('keeps other summaries when one fails', async () => {
    requestsApi.getMyHallRequests.mockRejectedValue({ request: {} })
    renderPage(<HomePage />, { user: { userId: 'rep1', role: 'student_rep' } })
    expect(await screen.findByText('Could not load your requests')).toBeInTheDocument()
    expect(await screen.findByText(/2 periods today/)).toBeInTheDocument()
  })
})

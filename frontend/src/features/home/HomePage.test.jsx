import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderPage } from '../../test/renderPage'
import HomePage from './HomePage'
import * as bookingApi from '../booking/api'
import * as requestsApi from '../requests/api'
import * as adminApi from '../admin/api'

vi.mock('../booking/api', () => ({ getMyDay: vi.fn() }))
vi.mock('../requests/api', () => ({ getMyRequests: vi.fn() }))
vi.mock('../admin/api', () => ({ getRequests: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T09:00:00+05:30')) // Monday
  const cls = { kind: 'class', status: 'on', courseCode: 'CS101', facilityName: 'KP101' }
  bookingApi.getMyDay.mockResolvedValue({
    holiday: null, workingDay: true, items: [
      { ...cls, id: 'a', periodNo: 1, startTime: '08:30', endTime: '09:20' },
      { ...cls, id: 'b', periodNo: 3, startTime: '10:30', endTime: '11:20' },
      { ...cls, id: 'c', periodNo: 4, startTime: '11:25', endTime: '12:15', status: 'freed' },
    ],
  })
  requestsApi.getMyRequests.mockResolvedValue([
    { _id: 'h1', purpose: 'event', status: 'pending', facilityName: 'Hall A', date: '2026-12-23', startTime: '10:00', endTime: '11:00', eventName: 'Talk' },
    { _id: 'h2', status: 'rejected', facilityName: 'Hall A', date: '2026-12-22', startTime: '10:00', endTime: '11:00', eventName: 'Old' },
  ])
  adminApi.getRequests.mockResolvedValue([{}, {}, {}])
})
afterEach(() => vi.useRealTimers())

const card = async title => (await screen.findByRole('heading', { name: title })).closest('section')

describe('Home (Q11)', () => {
  it("shows faculty today's classes and their own open requests", async () => {
    renderPage(<HomePage />, { user: { userId: 'fac1', role: 'faculty' } })
    const today = await card('Your periods today')
    expect(await within(today).findByText('2 today · 1 still to come')).toBeInTheDocument()
    const mine = await card('Your event bookings')
    expect(await within(mine).findByText('Talk')).toBeInTheDocument()
    expect(within(mine).queryByText('Old')).not.toBeInTheDocument()
    expect(adminApi.getRequests).not.toHaveBeenCalled()
  })

  it('shows events on a weekend', async () => {
    const event = { kind: 'event', status: 'on', id: 'e', eventName: 'Tech Talk', facilityName: 'H1', startTime: '10:00', endTime: '12:00' }
    bookingApi.getMyDay.mockResolvedValue({ holiday: null, workingDay: false, items: [event] })
    renderPage(<HomePage />, { user: { userId: 'fac1', role: 'faculty' } })
    expect(await screen.findByText("No classes today. It's the weekend.")).toBeInTheDocument()
    expect(screen.getByText('Tech Talk')).toBeInTheDocument()
  })

  it('shows CSEA their requests but no periods', async () => {
    renderPage(<HomePage />, { user: { userId: 'csea1', role: 'csea' } })
    expect(await screen.findByText(/1 waiting for a decision/)).toBeInTheDocument()
    expect(bookingApi.getMyDay).not.toHaveBeenCalled()
  })

  it('shows the admin how many requests wait for a decision', async () => {
    renderPage(<HomePage />, { user: { userId: 'admin1', role: 'admin' } })
    const pending = await card('Waiting for your decision')
    expect(await within(pending).findByText('3')).toBeInTheDocument()
    expect(bookingApi.getMyDay).not.toHaveBeenCalled()
  })

  it('keeps other summaries when one fails', async () => {
    requestsApi.getMyRequests.mockRejectedValue({ request: {} })
    renderPage(<HomePage />, { user: { userId: 'rep1', role: 'student_rep' } })
    expect(await screen.findByText('Could not load your requests')).toBeInTheDocument()
    expect(await screen.findByText(/2 today/)).toBeInTheDocument()
  })
})

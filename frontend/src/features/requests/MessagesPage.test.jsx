import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import MessagesPage from './MessagesPage'
import * as requestsApi from './api'

vi.mock('./api', () => ({
  getMyRequests: vi.fn(),
  withdrawRequest: vi.fn(),
}))

const FUTURE = '2999-01-04'
const hall = { _id: 'h1', purpose: 'event', facilityName: 'Seminar Hall', date: FUTURE, startTime: '10:00', endTime: '11:00', eventName: 'Talk', status: 'pending', bookedAt: '2026-12-01T10:00:00Z' }
const other = { _id: 'h2', purpose: 'event', facilityName: 'Main Hall', date: FUTURE, startTime: '14:00', endTime: '16:00', eventName: 'Fest', status: 'rejected', bookedAt: '2026-12-02T10:00:00Z' }

beforeEach(() => {
  requestsApi.getMyRequests.mockResolvedValue([other, hall])
})

describe('Messages page', () => {
  it('lists requests in the order the server sends them, worded for the role', async () => {
    renderPage(<MessagesPage />, { user: { userId: 'rep1', role: 'student_rep' }, path: '/messages' })
    const items = await screen.findAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Main Hall')
    expect(items[1]).toHaveTextContent('Seminar Hall')
    expect(screen.getByRole('heading', { level: 1, name: 'My Requests' })).toBeInTheDocument()
  })

  it('shows class requests with their period; an accepted one is managed in the timetable', async () => {
    const cls = { purpose: 'class', facilityName: 'Main Hall', weekly: true, day: 1, periodNo: 1, startTime: '08:30', endTime: '09:20', courseCode: 'CS101', courseName: 'DBMS', classLabel: 'BE CSE · Year 2 · Batch P', bookedAt: '2026-12-02T10:00:00Z' }
    requestsApi.getMyRequests.mockResolvedValue([{ ...cls, _id: 'c1', status: 'pending' }, { ...cls, _id: 'c2', status: 'accepted' }])
    renderPage(<MessagesPage />, { user: { userId: 'rep1', role: 'student_rep' } })
    const [waiting, accepted] = await screen.findAllByRole('listitem')
    expect(waiting).toHaveTextContent('CS101 DBMS (BE CSE · Year 2 · Batch P)Main Hall · Every Monday, P1, 08:30–09:20')
    expect(within(waiting).getByRole('button', { name: 'Withdraw' })).toBeInTheDocument()
    expect(within(accepted).queryByRole('button')).not.toBeInTheDocument()
    expect(within(accepted).getByRole('link', { name: 'class timetable' })).toHaveAttribute('href', '/timetable')
  })

  it('filters by status', async () => {
    const user = userEvent.setup()
    renderPage(<MessagesPage />, { user: { userId: 'fac1', role: 'faculty' } })
    await screen.findByText('Seminar Hall')
    await user.click(screen.getByRole('button', { name: /Rejected/ }))
    expect(screen.queryByText('Seminar Hall')).not.toBeInTheDocument()
    expect(screen.getByText('Main Hall')).toBeInTheDocument()
  })

  it('withdraws only after confirmation and then reloads', async () => {
    const user = userEvent.setup()
    requestsApi.withdrawRequest.mockResolvedValue({})
    renderPage(<MessagesPage />, { user: { userId: 'fac1', role: 'faculty' } })
    const card = (await screen.findByText('Seminar Hall')).closest('li')

    await user.click(within(card).getByRole('button', { name: 'Withdraw' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(requestsApi.withdrawRequest).not.toHaveBeenCalled()

    requestsApi.getMyRequests.mockResolvedValue([{ ...hall, status: 'withdrawn' }])
    await user.click(within(card).getByRole('button', { name: 'Withdraw' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Withdraw' }))
    expect(requestsApi.withdrawRequest).toHaveBeenCalledWith('h1')
    expect(await screen.findByRole('status')).toHaveTextContent('Seminar Hall withdrawn.')
    expect(await screen.findByText('Withdrawn', { selector: 'span' })).toBeInTheDocument()
  })

  it('shows an error with a retry when loading fails', async () => {
    const user = userEvent.setup()
    requestsApi.getMyRequests.mockRejectedValueOnce({ request: {} })
    renderPage(<MessagesPage />, { user: { userId: 'fac1', role: 'faculty' } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Seminar Hall')).toBeInTheDocument()
  })

  it('shows why a request was rejected', async () => {
    requestsApi.getMyRequests.mockResolvedValue([{ ...other, decisionReason: 'Exam week' }, hall])
    renderPage(<MessagesPage />, { user: { userId: 'csea1', role: 'csea' } })
    const [rejected, pending] = await screen.findAllByRole('listitem')
    expect(rejected).toHaveTextContent('Reason: Exam week')
    expect(pending).not.toHaveTextContent('Reason:')
  })
})

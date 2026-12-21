import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import MessagesPage from './MessagesPage'
import * as requestsApi from './api'

vi.mock('./api', () => ({
  getMyHallRequests: vi.fn(),
  getMyAuditoriumRequests: vi.fn(),
  withdrawRequest: vi.fn(),
}))

const FUTURE = '2999-01-04'
const hall = { _id: 'h1', hallName: 'Seminar Hall', date: FUTURE, startTime: '10:00', endTime: '11:00', eventName: 'Talk', status: 'pending', bookedAt: '2026-12-01T10:00:00Z' }
const audi = { _id: 'a1', venue: 'Tag Auditorium', date: FUTURE, startTime: '14:00', endTime: '16:00', eventName: 'Fest', status: 'rejected', bookedAt: '2026-12-02T10:00:00Z' }

beforeEach(() => {
  requestsApi.getMyHallRequests.mockResolvedValue([hall])
  requestsApi.getMyAuditoriumRequests.mockResolvedValue([audi])
})

describe('Messages page', () => {
  it('lists hall and auditorium requests for faculty, newest first', async () => {
    renderPage(<MessagesPage />, { user: { userId: 'fac1', role: 'faculty' } })
    const items = await screen.findAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Tag Auditorium')
    expect(items[1]).toHaveTextContent('Seminar Hall')
  })

  it('does not ask a Student Rep for auditorium requests (Q2b)', async () => {
    renderPage(<MessagesPage />, { user: { userId: 'rep1', role: 'student_rep' } })
    await screen.findByText('Seminar Hall')
    expect(requestsApi.getMyAuditoriumRequests).not.toHaveBeenCalled()
  })

  it('filters by status', async () => {
    const user = userEvent.setup()
    renderPage(<MessagesPage />, { user: { userId: 'fac1', role: 'faculty' } })
    await screen.findByText('Seminar Hall')
    await user.click(screen.getByRole('button', { name: /Rejected/ }))
    expect(screen.queryByText('Seminar Hall')).not.toBeInTheDocument()
    expect(screen.getByText('Tag Auditorium')).toBeInTheDocument()
  })

  it('withdraws only after confirmation and then reloads', async () => {
    const user = userEvent.setup()
    requestsApi.withdrawRequest.mockResolvedValue({})
    renderPage(<MessagesPage />, { user: { userId: 'fac1', role: 'faculty' } })
    const card = (await screen.findByText('Seminar Hall')).closest('li')

    await user.click(within(card).getByRole('button', { name: 'Withdraw request' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(requestsApi.withdrawRequest).not.toHaveBeenCalled()

    requestsApi.getMyHallRequests.mockResolvedValue([{ ...hall, status: 'withdrawn' }])
    await user.click(within(card).getByRole('button', { name: 'Withdraw request' }))
    await user.click(screen.getByRole('button', { name: 'Withdraw' }))
    expect(requestsApi.withdrawRequest).toHaveBeenCalledWith('hall', 'h1')
    expect(await screen.findByRole('status')).toHaveTextContent('Request withdrawn.')
    expect(await screen.findByText('Withdrawn', { selector: 'span' })).toBeInTheDocument()
  })

  it('shows an error with a retry when loading fails', async () => {
    const user = userEvent.setup()
    requestsApi.getMyHallRequests.mockRejectedValueOnce({ request: {} })
    renderPage(<MessagesPage />, { user: { userId: 'fac1', role: 'faculty' } })
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server')
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Seminar Hall')).toBeInTheDocument()
  })
})

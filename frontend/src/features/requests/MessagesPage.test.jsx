import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import MessagesPage from './MessagesPage'
import * as requestsApi from './api'

vi.mock('./api', () => ({
  getMyHallRequests: vi.fn(),
  withdrawRequest: vi.fn(),
}))

const FUTURE = '2999-01-04'
const hall = { _id: 'h1', hallName: 'Seminar Hall', date: FUTURE, startTime: '10:00', endTime: '11:00', eventName: 'Talk', status: 'pending', bookedAt: '2026-12-01T10:00:00Z' }
const other = { _id: 'h2', hallName: 'Main Hall', date: FUTURE, startTime: '14:00', endTime: '16:00', eventName: 'Fest', status: 'rejected', bookedAt: '2026-12-02T10:00:00Z' }

beforeEach(() => {
  requestsApi.getMyHallRequests.mockResolvedValue([other, hall])
})

describe('Messages page', () => {
  it('lists requests in the order the server sends them, worded for the role', async () => {
    renderPage(<MessagesPage />, { user: { userId: 'rep1', role: 'student_rep' }, path: '/messages' })
    const items = await screen.findAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Main Hall')
    expect(items[1]).toHaveTextContent('Seminar Hall')
    expect(screen.getByRole('heading', { level: 1, name: 'My Requests' })).toBeInTheDocument()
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

    requestsApi.getMyHallRequests.mockResolvedValue([{ ...hall, status: 'withdrawn' }])
    await user.click(within(card).getByRole('button', { name: 'Withdraw' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Withdraw' }))
    expect(requestsApi.withdrawRequest).toHaveBeenCalledWith('h1')
    expect(await screen.findByRole('status')).toHaveTextContent('Seminar Hall withdrawn.')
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

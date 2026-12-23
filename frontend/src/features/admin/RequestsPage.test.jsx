import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import RequestsPage from './RequestsPage'
import * as adminApi from './api'

vi.mock('./api', () => ({ decideRequest: vi.fn(), getRequests: vi.fn(), getRequestPdf: vi.fn(), getUsers: vi.fn() }))

beforeEach(() => {
  adminApi.getUsers.mockResolvedValue([{ userId: 'csea1', role: 'csea' }])
  adminApi.getRequests.mockResolvedValue([{ _id: 'r1', purpose: 'event', userId: 'csea1', facilityName: 'H1', date: '2999-01-04', startTime: '10:00', endTime: '11:00', eventName: 'Talk', status: 'pending' }])
  adminApi.decideRequest.mockReset().mockResolvedValue({})
})
const decide = async (user, button, reason) => {
  await user.click(await screen.findByRole('button', { name: `${button} Talk by csea1` }))
  const dialog = within(screen.getByRole('alertdialog'))
  if (reason) await user.type(dialog.getByLabelText('Reason (optional)'), reason)
  return dialog
}

describe('deciding requests', () => {
  it('rejects with a reason, or without one', async () => {
    const user = userEvent.setup()
    renderPage(<RequestsPage />, { user: { userId: 'admin1', role: 'admin' } })
    await user.click((await decide(user, 'Reject', ' Exam week ')).getByRole('button', { name: 'Reject' }))
    expect(adminApi.decideRequest).toHaveBeenLastCalledWith('r1', 'rejected', 'Exam week')
    await user.click((await decide(user, 'Reject')).getByRole('button', { name: 'Reject' }))
    expect(adminApi.decideRequest).toHaveBeenLastCalledWith('r1', 'rejected', '')
  })

  it('does not ask for a reason when accepting, and does nothing when cancelled', async () => {
    const user = userEvent.setup()
    renderPage(<RequestsPage />, { user: { userId: 'admin1', role: 'admin' } })
    const dialog = await decide(user, 'Accept')
    expect(dialog.queryByLabelText('Reason (optional)')).not.toBeInTheDocument()
    await user.click(dialog.getByRole('button', { name: 'Cancel' }))
    expect(adminApi.decideRequest).not.toHaveBeenCalled()
  })
})

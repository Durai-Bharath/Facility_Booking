import { describe, it, expect, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import AccountPage from './AccountPage'

const fill = async (user, current, next, confirm = next) => {
  await user.type(screen.getByLabelText('Current password'), current)
  await user.type(screen.getByLabelText('New password'), next)
  await user.type(screen.getByLabelText('Repeat new password'), confirm)
  await user.click(screen.getByRole('button', { name: 'Change password' }))
}

describe('Account page (Q14)', () => {
  it('changes the password and says other devices were signed out', async () => {
    const user = userEvent.setup()
    const changePassword = vi.fn().mockResolvedValue({ token: 't2' })
    renderPage(<AccountPage />, { user: { userId: 'fac1', role: 'faculty' }, path: '/account', auth: { changePassword } })
    await fill(user, 'old-pass', 'new-pass')
    expect(changePassword).toHaveBeenCalledWith('old-pass', 'new-pass')
    expect(await screen.findByRole('status')).toHaveTextContent('other devices have been signed out')
    expect(screen.getByLabelText('Current password')).toHaveValue('')
  })

  it('shows a wrong current password on that field', async () => {
    const user = userEvent.setup()
    const changePassword = vi.fn().mockRejectedValue({ response: { status: 400, data: { code: 'WRONG_PASSWORD', error: 'Your current password is incorrect' } } })
    renderPage(<AccountPage />, { user: { userId: 'fac1', role: 'faculty' }, path: '/account', auth: { changePassword } })
    await fill(user, 'bad', 'new-pass')
    expect(await screen.findByText('This is not your current password.')).toBeInTheDocument()
    expect(screen.getByLabelText('Current password')).toHaveAttribute('aria-invalid', 'true')
  })

  it('does not send a form whose new passwords differ', async () => {
    const user = userEvent.setup()
    const changePassword = vi.fn()
    renderPage(<AccountPage />, { user: { userId: 'fac1', role: 'faculty' }, path: '/account', auth: { changePassword } })
    await fill(user, 'old', 'one', 'two')
    expect(screen.getByText('The two new passwords do not match.')).toBeInTheDocument()
    expect(changePassword).not.toHaveBeenCalled()
  })
})

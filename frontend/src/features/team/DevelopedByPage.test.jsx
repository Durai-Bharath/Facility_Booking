import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import DevelopedByPage from './DevelopedByPage'
import StudentCard from './StudentCard'
import { TEAM, initialsOf } from './team'

describe('Developed by', () => {
  it('shows every student without signing in, and leads back to the sign-in page', () => {
    renderPage(<DevelopedByPage />, { user: null })
    expect(screen.getAllByRole('listitem')).toHaveLength(TEAM.length)
    expect(screen.getByRole('link', { name: /Back to sign in/ })).toHaveAttribute('href', '/')
  })

  it('leads a signed-in user back home', () => {
    renderPage(<DevelopedByPage />, { user: { userId: 'fac1', role: 'faculty' } })
    expect(screen.getByRole('link', { name: /Back to Home/ })).toHaveAttribute('href', '/home')
  })

  it('turns a card over and back; only the side that shows can be used, and it has the focus', async () => {
    const ui = userEvent.setup()
    renderPage(<StudentCard student={{ name: 'Asha K', department: 'BE CSE', batch: '2024–2028', built: 'Timetables', github: 'https://github.com/asha' }} />, { user: null })
    const front = screen.getByRole('button', { name: /^Asha K, BE CSE/ })
    const back = screen.getByText(/Turn back/)
    const link = screen.getByText('GitHub').closest('a')
    expect(screen.getAllByText('AK')).toHaveLength(1) // no photo
    expect(link.closest('[inert]')).not.toBeNull()
    await ui.click(front)
    expect(link.closest('[inert]')).toBeNull()
    expect(front.closest('[inert]')).not.toBeNull()
    expect(back).toHaveFocus()
    expect(link).toHaveAttribute('href', 'https://github.com/asha')
    expect(screen.queryByText('LinkedIn')).not.toBeInTheDocument()
    await ui.click(back)
    expect(front).toHaveFocus()
  })

  it('makes initials', () => {
    expect(initialsOf('Bharath D')).toBe('BD')
    expect(initialsOf('asha')).toBe('A')
  })
})

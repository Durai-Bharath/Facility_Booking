import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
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

  it('shows the links on the card, and leaves out what is not known', () => {
    renderPage(<StudentCard student={{ name: 'Asha K', github: 'https://github.com/asha' }} />, { user: null })
    expect(screen.getByRole('heading', { name: 'Asha K' })).toBeInTheDocument()
    expect(screen.getByText('AK')).toBeInTheDocument() // no photo
    expect(screen.getByRole('link', { name: /Asha K on GitHub/ })).toHaveAttribute('href', 'https://github.com/asha')
    expect(screen.queryByText('LinkedIn')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('makes initials', () => {
    expect(initialsOf('Bharath D')).toBe('BD')
    expect(initialsOf('asha')).toBe('A')
  })
})

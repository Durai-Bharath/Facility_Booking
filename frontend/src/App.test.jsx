import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import App from './App'

// Pages fetch data on mount; the route guards are what is under test here.
vi.mock('./lib/apiClient', () => {
  const pending = () => new Promise(() => {})
  return {
    default: { get: vi.fn(pending), post: vi.fn(pending), put: vi.fn(pending), delete: vi.fn(pending) },
    onUnauthorized: () => () => {},
  }
})

function renderAt(path, user) {
  if (user) {
    localStorage.setItem('user', JSON.stringify(user))
    localStorage.setItem('token', 'test-token')
  }
  window.history.pushState({}, '', path)
  return render(<App />)
}

describe('route protection', () => {
  it('shows the login page to signed-out visitors of a protected page', async () => {
    renderAt('/dashboard')
    expect(await screen.findByRole('button', { name: /sign in|login|log in/i })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('sends a non-admin away from an admin-only page', async () => {
    renderAt('/dashboard', { userId: 'stu1', role: 'student' })
    expect(await screen.findByText(/Welcome,/)).toBeInTheDocument()
    expect(window.location.pathname).toBe('/home')
  })

  it('lets an admin open an admin page', () => {
    renderAt('/facilities', { userId: 'admin1', role: 'admin' })
    expect(window.location.pathname).toBe('/facilities')
  })

  it('redirects unknown paths to home for a signed-in user', () => {
    renderAt('/no-such-page', { userId: 'fac1', role: 'faculty' })
    expect(window.location.pathname).toBe('/home')
  })

  it.each([
    ['faculty', '/booking', '/booking'],
    ['faculty', '/auditorium', '/auditorium'],
    ['student_rep', '/auditorium', '/home'],
    ['student', '/messages', '/home'],
    ['secretary', '/rooms', '/home'],
  ])('%s opening %s ends on %s (docs/DECISIONS.md)', (role, path, expected) => {
    renderAt(path, { userId: `${role}1`, role })
    expect(window.location.pathname).toBe(expected)
  })
})

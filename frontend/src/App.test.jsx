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
    renderAt('/facilities')
    expect(await screen.findByRole('button', { name: /sign in|login|log in/i })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('sends a non-admin away from an admin-only page', async () => {
    renderAt('/facilities', { userId: 'rep1', role: 'student_rep' })
    expect(await screen.findByText(/Welcome,/)).toBeInTheDocument()
    expect(window.location.pathname).toBe('/home')
  })

  it('lets an admin open an admin page', () => {
    renderAt('/facilities', { userId: 'admin1', role: 'admin' })
    expect(window.location.pathname).toBe('/facilities')
  })

  it('asks a session with a role that no longer exists to sign in again', async () => {
    renderAt('/home', { userId: 'sec1', role: 'secretary' })
    expect(await screen.findByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })

  it('redirects unknown paths to home for a signed-in user', () => {
    renderAt('/no-such-page', { userId: 'fac1', role: 'faculty' })
    expect(window.location.pathname).toBe('/home')
  })

  it.each([
    ['faculty', '/booking', '/booking'],
    ['student_rep', '/timetable', '/timetable'],
    ['faculty', '/timetable', '/home'],
    ['csea', '/booking', '/home'],
    ['admin', '/booking', '/home'],
    ['admin', '/book/lab', '/book/lab'],
    ['faculty', '/events/hall', '/events/hall'],
    ['csea', '/events', '/events'],
    ['csea', '/book/lab', '/home'],
    ['student_rep', '/book/room', '/home'],
    ['student_rep', '/events', '/home'],
  ])('%s opening %s ends on %s (docs/DECISIONS.md)', (role, path, expected) => {
    renderAt(path, { userId: `${role}1`, role })
    expect(window.location.pathname).toBe(expected)
  })
})

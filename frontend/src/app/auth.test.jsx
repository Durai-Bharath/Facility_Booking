import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../App'
import api from '../lib/apiClient'
import { BUILT_IN_TYPES } from './facilityTypes'
import { SESSION_EXPIRED_NOTICE } from './AuthProvider'

// A stand-in API client. Tests control what the server says; the 401 handler the app registers is captured.
const hooks = vi.hoisted(() => ({ unauthorized: null }))
vi.mock('../lib/apiClient', () => ({
  default: { get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() },
  onUnauthorized: handler => { hooks.unauthorized = handler; return () => {} },
}))

const pending = () => new Promise(() => {})

function signInAs(user) {
  localStorage.setItem('token', 'tok')
  localStorage.setItem('user', JSON.stringify(user))
}

function open(path) {
  window.history.pushState({}, '', path)
  return render(<App />)
}

beforeEach(() => {
  api.get.mockImplementation(pending)
  api.post.mockImplementation(pending)
})

describe('signing in', () => {
  it('stores the session and returns to the page that asked for sign-in', async () => {
    const user = userEvent.setup()
    api.post.mockResolvedValueOnce({ data: { token: 'new-token', userId: 'fac1', role: 'faculty', name: 'Dr. John Doe' } })
    open('/events/hall')
    expect(window.location.pathname).toBe('/')

    await user.type(screen.getByLabelText('User ID'), ' fac1 ')
    await user.type(screen.getByLabelText('Password'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    // The page is lazy-loaded (with the calendar), so allow for the first import.
    expect(await screen.findByRole('heading', { level: 1, name: 'Event Booking · Seminar Halls' }, { timeout: 5000 })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/events/hall')
    expect(api.post).toHaveBeenCalledWith('/login', { userId: 'fac1', password: 'secret' }, { skipAuthRedirect: true })
    expect(localStorage.getItem('token')).toBe('new-token')
    expect(JSON.parse(localStorage.getItem('user'))).toEqual({ userId: 'fac1', role: 'faculty', name: 'Dr. John Doe' })
    expect(screen.getByRole('banner')).toHaveTextContent('Dr. John Doefac1 · Faculty')
  })

  it('keeps the server error on the form after a failed login', async () => {
    const user = userEvent.setup()
    api.post.mockRejectedValueOnce({ response: { status: 401, data: { error: 'Invalid user ID or password' } } })
    open('/')
    await user.type(screen.getByLabelText('User ID'), 'fac1')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid user ID or password')
    expect(window.location.pathname).toBe('/')
  })

  it('asks for both fields before calling the server', async () => {
    const user = userEvent.setup()
    open('/')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter both User ID and Password.')
    expect(api.post).not.toHaveBeenCalled()
  })
})

describe('forgot password', () => {
  it('asks for a link from the sign-in page, without saying whether the user exists', async () => {
    const user = userEvent.setup()
    api.post.mockResolvedValueOnce({ data: { message: 'ok' } })
    open('/')
    await user.click(screen.getByRole('link', { name: 'Forgot password?' }))
    await user.click(screen.getByRole('button', { name: 'Email me a reset link' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your User ID.')
    await user.type(screen.getByLabelText('User ID'), ' fac1 ')
    await user.click(screen.getByRole('button', { name: 'Email me a reset link' }))
    expect(await screen.findByRole('status')).toHaveTextContent('If fac1 has an account')
    expect(api.post).toHaveBeenCalledWith('/password-reset', { userId: 'fac1' })
  })

  it('sets the new password with the token from the link, then returns to sign in', async () => {
    const user = userEvent.setup()
    api.post.mockResolvedValueOnce({ data: { message: 'ok' } })
    open('/reset-password#token=abc123')
    await user.type(screen.getByLabelText('New password'), 'Brand-new-1')
    await user.type(screen.getByLabelText('Repeat new password'), 'Other')
    await user.click(screen.getByRole('button', { name: 'Set new password' }))
    expect(screen.getByText('The two passwords do not match.')).toBeInTheDocument()
    expect(api.post).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText('Repeat new password'))
    await user.type(screen.getByLabelText('Repeat new password'), 'Brand-new-1')
    await user.click(screen.getByRole('button', { name: 'Set new password' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your password was changed')
    expect(api.post).toHaveBeenCalledWith('/password-reset/confirm', { token: 'abc123', newPassword: 'Brand-new-1' })
  })

  it('offers a new link when this one is used up or incomplete', async () => {
    open('/reset-password')
    expect(screen.getByRole('heading', { level: 1, name: "This link doesn't work" })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ask for a new link' })).toHaveAttribute('href', '/forgot-password')
  })
})

describe('signed-in session', () => {
  it('shows only the menu entries of the role', async () => {
    signInAs({ userId: 'rep1', role: 'student_rep' })
    open('/home')
    const menu = await screen.findByRole('navigation', { name: 'Main menu' })
    const labels = [...menu.querySelectorAll('a')].map(a => a.textContent)
    expect(labels).toEqual(['Home', 'Daily Timetable', 'Class Timetable', 'My Requests', 'Account'])
    expect(within(menu).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  })

  it('gives faculty expandable booking menus with every facility type, including added ones', async () => {
    const user = userEvent.setup()
    const types = [...BUILT_IN_TYPES, { _id: '1', key: 'smart-board', name: 'Smart Board', kind: 'equipment', builtIn: false }]
    api.get.mockImplementation(url => (url === '/facility-types' ? Promise.resolve({ data: types }) : pending()))
    signInAs({ userId: 'fac1', role: 'faculty' })
    open('/events/smart-board')
    expect(await screen.findByRole('heading', { level: 1, name: 'Event Booking · Smart Board' }, { timeout: 5000 })).toBeInTheDocument()
    const menu = within(screen.getByRole('navigation', { name: 'Main menu' }))
    // The group of the current page is open, the other one opens on a click.
    expect(menu.getByRole('button', { name: 'Event Booking' })).toHaveAttribute('aria-expanded', 'true')
    expect(menu.getByRole('link', { name: 'Smart Board' })).toHaveAttribute('aria-current', 'page')
    expect(menu.getByRole('button', { name: 'Academic Booking' })).toHaveAttribute('aria-expanded', 'false')
    await user.click(menu.getByRole('button', { name: 'Academic Booking' }))
    expect(menu.getAllByRole('link', { name: 'Labs' }).map(a => a.getAttribute('href'))).toEqual(['/book/lab', '/events/lab'])
  })

  it('says so when a facility type does not exist', async () => {
    api.get.mockImplementation(url => (url === '/facility-types' ? Promise.resolve({ data: BUILT_IN_TYPES }) : pending()))
    signInAs({ userId: 'csea1', role: 'csea' })
    open('/events/gone')
    expect(await screen.findByText("This facility type doesn't exist", {}, { timeout: 5000 })).toBeInTheDocument()
  })

  it('signs out from the menu without a page reload', async () => {
    const user = userEvent.setup()
    signInAs({ userId: 'fac1', role: 'faculty' })
    open('/home')
    await user.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
    expect(localStorage.getItem('token')).toBeNull()
  })

  it('returns to the login page with a notice when the session expires', async () => {
    signInAs({ userId: 'fac1', role: 'faculty' })
    open('/messages')
    await screen.findByRole('heading', { level: 1, name: 'My Event Bookings' }, { timeout: 5000 })
    localStorage.clear() // what the API client does on a 401
    act(() => hooks.unauthorized())
    expect(await screen.findByRole('alert')).toHaveTextContent(SESSION_EXPIRED_NOTICE)
    expect(window.location.pathname).toBe('/')
  })
})

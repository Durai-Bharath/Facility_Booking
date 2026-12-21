import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import RoomListingPage from './RoomListingPage'
import * as bookingApi from './api'

vi.mock('./api', () => ({
  getRoomAvailability: vi.fn(),
  getLabAvailability: vi.fn(),
  getMyCourses: vi.fn(),
  bookRoomOrLab: vi.fn(),
}))

const course = { courseCode: 'CS101', courseName: 'Data Structures', staffName: 'Dr. A', facultyId: 'fac1' }
const asFaculty = path => renderPage(<RoomListingPage />, {
  user: { userId: 'fac1', role: 'faculty' }, path, routes: { '/booking': <h1>Today</h1> },
})

beforeEach(() => {
  bookingApi.getRoomAvailability.mockResolvedValue([{ name: 'KP101', free: true }, { name: 'KP102', free: false }])
  bookingApi.getLabAvailability.mockResolvedValue([])
  bookingApi.getMyCourses.mockResolvedValue([course])
})

describe('Room listing page', () => {
  it('reads the period from the URL, so it survives a refresh', async () => {
    asFaculty('/rooms?period=3-2')
    expect(await screen.findByText(/Tuesday, period 3 \(10:30–11:20\)/)).toBeInTheDocument()
    expect(bookingApi.getRoomAvailability).toHaveBeenCalledWith('3-2')
    expect(screen.queryByRole('button', { name: 'Book room KP102' })).not.toBeInTheDocument()
    expect(screen.getByText('KP102').closest('li')).toHaveTextContent('Already booked')
  })

  it('explains what to do when no valid period is given', async () => {
    asFaculty('/rooms?period=9-9')
    expect(screen.getByText('No period selected')).toBeInTheDocument()
    expect(bookingApi.getRoomAvailability).not.toHaveBeenCalled()
  })

  it('books the room for the chosen course and returns to today', async () => {
    const user = userEvent.setup()
    bookingApi.bookRoomOrLab.mockResolvedValue({})
    asFaculty('/rooms?period=3-2')
    await user.click(await screen.findByRole('button', { name: 'Book room KP101' }))
    await user.click(screen.getByRole('button', { name: 'Confirm booking' }))
    expect(bookingApi.bookRoomOrLab).toHaveBeenCalledWith('room', { periodId: '3-2', name: 'KP101', course })
    expect(await screen.findByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })

  it('shows the server reason when the slot was taken meanwhile and refreshes the list', async () => {
    const user = userEvent.setup()
    bookingApi.bookRoomOrLab.mockRejectedValue({ response: { status: 409, data: { error: 'KP101 is already booked for this period' } } })
    asFaculty('/rooms?period=3-2')
    await user.click(await screen.findByRole('button', { name: 'Book room KP101' }))
    await user.click(screen.getByRole('button', { name: 'Confirm booking' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('KP101 is already booked for this period')
    expect(bookingApi.getRoomAvailability).toHaveBeenCalledTimes(2)
  })
})

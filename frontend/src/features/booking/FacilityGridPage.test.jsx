import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import { ClassroomsPage, LabsPage } from './FacilityGridPage'
import * as bookingApi from './api'

vi.mock('./api', () => ({ getAllFacilities: vi.fn(), getBookableDates: vi.fn(), getUsage: vi.fn(), createBooking: vi.fn(), freeBooking: vi.fn(), freeClassOn: vi.fn(), restoreClassOn: vi.fn() }))

const used = {
  R1: { usage: [
    { kind: 'class', id: 'c1', facilityName: 'R1', periodNo: 3, courseCode: 'CS101', courseName: 'DBMS', classLabel: 'BE CSE · Year 2 · Batch P', bookedByName: 'Dr. John Doe', canFree: false },
    { kind: 'booking', id: 'b1', facilityName: 'R1', periodNo: 4, bookedByName: 'fac1', classLabel: '', canFree: true },
  ] },
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T08:00:00+05:30'))
  bookingApi.getAllFacilities.mockResolvedValue([{ name: 'R1', type: 'room', capacity: 60 }, { name: 'LAB1', type: 'lab', capacity: 30 }, { name: 'P1', type: 'projector' }])
  bookingApi.getBookableDates.mockResolvedValue(['2026-12-21', '2026-12-22'])
  bookingApi.getUsage.mockResolvedValue(used)
})
afterEach(() => vi.useRealTimers())

describe('facility grids', () => {
  it('shows one type only, with its capacity', async () => {
    renderPage(<LabsPage />, { user: { userId: 'fac1', role: 'faculty' }, path: '/labs' })
    expect(await screen.findByRole('row', { name: /^LAB1\s*30 seats/ })).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /^R1/ })).not.toBeInTheDocument()
  })

  it('books free periods and frees only what the server allows', async () => {
    const ui = userEvent.setup()
    bookingApi.createBooking.mockResolvedValue({})
    bookingApi.freeBooking.mockResolvedValue({ message: 'Booking freed.' })
    renderPage(<ClassroomsPage />, { user: { userId: 'fac1', role: 'faculty' }, path: '/classrooms' })
    const row = await screen.findByRole('row', { name: /^R1/ })
    expect(row).toHaveTextContent('BE CSE · Year 2 · Batch P')
    expect(screen.queryByRole('button', { name: 'Free R1 period 3' })).not.toBeInTheDocument()

    await ui.click(screen.getByRole('button', { name: 'Book R1 period 5' }))
    expect(bookingApi.createBooking).toHaveBeenCalledWith({ date: '2026-12-21', periodNo: 5, facilityName: 'R1', type: 'room' })
    await ui.click(await screen.findByRole('button', { name: 'Free R1 period 4' }))
    await ui.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Free' }))
    expect(bookingApi.freeBooking).toHaveBeenCalledWith('b1')
  })

  it('lets the admin book as well as free', async () => {
    renderPage(<ClassroomsPage />, { user: { userId: 'admin1', role: 'admin' }, path: '/classrooms' })
    await screen.findByRole('button', { name: 'Free R1 period 4' })
    expect(screen.getByRole('button', { name: 'Book R1 period 5' })).toBeEnabled()
  })

  it.each([
    ['14:45', true],
    ['14:55', true],
    ['14:56', false],
  ])('at %s today, the 15:00 period can be booked: %s', async (clock, open) => {
    vi.setSystemTime(new Date(`2026-12-21T${clock}:00+05:30`))
    renderPage(<ClassroomsPage />, { user: { userId: 'fac1', role: 'faculty' }, path: '/classrooms' })
    await screen.findByRole('row', { name: /^R1/ })
    expect(screen.queryByRole('button', { name: 'Book R1 period 6' })).not.toBeInTheDocument() // 14:05
    expect(Boolean(screen.queryByRole('button', { name: 'Book R1 period 7' }))).toBe(open)
  })
})

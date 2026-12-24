import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import { BUILT_IN_TYPES } from '../../app/facilityTypes'
import * as adminApi from '../admin/api'
import * as timetableApi from '../timetable/api'
import FacilityGridPage from './FacilityGridPage'
import * as bookingApi from './api'

vi.mock('./api', () => ({ getAllFacilities: vi.fn(), getBookableDates: vi.fn(), getHolidays: vi.fn(), getUsage: vi.fn(), createBooking: vi.fn(), freeBooking: vi.fn(), freeClassOn: vi.fn(), restoreClassOn: vi.fn() }))

vi.mock('../timetable/api', () => ({ getCourses: vi.fn(), getPrograms: vi.fn() }))
vi.mock('../admin/api', () => ({ decideRequest: vi.fn() }))

const page = key => <FacilityGridPage type={BUILT_IN_TYPES.find(t => t.key === key)} />

const used = {
  R1: { pending: [{ startTime: '13:00', endTime: '14:30' }, { startTime: '14:00', endTime: '15:00' }], usage: [
    { kind: 'class', id: 'c1', facilityName: 'R1', periodNo: 3, startTime: '10:30', endTime: '11:20', courseCode: 'CS101', courseName: 'DBMS', classLabel: 'BE CSE · Year 2 · Batch P', bookedByName: 'Dr. John Doe', canFree: false },
    { kind: 'booking', id: 'b1', facilityName: 'R1', periodNo: 4, startTime: '11:25', endTime: '12:15', bookedByName: 'fac1', classLabel: '', canFree: true },
    { kind: 'event', id: 'e1', facilityName: 'R1', date: '2026-12-21', startTime: '15:30', endTime: '17:00', eventName: 'Tech Talk', bookedByName: 'csea1', canFree: true },
  ] },
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T08:00:00+05:30'))
  bookingApi.getAllFacilities.mockResolvedValue([{ name: 'R1', type: 'room', capacity: 60 }, { name: 'LAB1', type: 'lab', capacity: 30 }, { name: 'P1', type: 'projector' }])
  bookingApi.getBookableDates.mockResolvedValue(['2026-12-21', '2026-12-22'])
  bookingApi.getHolidays.mockResolvedValue([{ date: '2026-12-23', label: 'Founders Day' }])
  bookingApi.getUsage.mockResolvedValue(used)
  timetableApi.getCourses.mockResolvedValue([{ code: 'CS101', name: 'DBMS' }])
  timetableApi.getPrograms.mockResolvedValue([{ _id: 'be', name: 'BE CSE', years: 4, batches: ['P', 'Q'] }])
})
afterEach(() => vi.useRealTimers())

describe('facility grids', () => {
  it('shows one type only, with its capacity', async () => {
    renderPage(page('lab'), { user: { userId: 'fac1', role: 'faculty' }, path: '/labs' })
    expect(await screen.findByRole('row', { name: /^LAB1\s*30 seats/ })).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /^R1/ })).not.toBeInTheDocument()
  })

  it('books free periods and frees only what the server allows', async () => {
    const ui = userEvent.setup()
    bookingApi.createBooking.mockResolvedValue({})
    bookingApi.freeBooking.mockResolvedValue({ message: 'Booking freed.' })
    renderPage(page('room'), { user: { userId: 'fac1', role: 'faculty' }, path: '/classrooms' })
    const row = await screen.findByRole('row', { name: /^R1/ })
    expect(row).toHaveTextContent('BE CSE · Year 2 · Batch P')
    expect(screen.queryByRole('button', { name: 'Free R1 period 3' })).not.toBeInTheDocument()

    await ui.click(screen.getByRole('button', { name: 'Book R1 period 5, 1 student request' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Book R1' }))
    expect(dialog.getByText(/1 student request for this time is waiting for the administrator/)).toBeInTheDocument()
    await ui.click(dialog.getByRole('button', { name: 'Book' })) // course and class left out
    expect(bookingApi.createBooking).toHaveBeenCalledWith({ date: '2026-12-21', periodNo: 5, facilityName: 'R1' })
    await ui.click(await screen.findByRole('button', { name: 'Free R1 period 4' }))
    await ui.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Free' }))
    expect(bookingApi.freeBooking).toHaveBeenCalledWith('b1', undefined)
  })

  it('takes an optional course and class; a started class must be complete', async () => {
    const ui = userEvent.setup()
    bookingApi.createBooking.mockRejectedValueOnce({ response: { status: 409, data: { error: 'R1 is already booked for this period' } } }).mockResolvedValue({})
    renderPage(page('room'), { user: { userId: 'admin1', role: 'admin' }, path: '/book/room' })
    await ui.click(await screen.findByRole('button', { name: 'Book R1 period 1' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Book R1' }))
    await ui.selectOptions(dialog.getByLabelText('Course (optional)'), 'CS101')
    await ui.selectOptions(dialog.getByLabelText('Program'), 'be')
    await ui.click(dialog.getByRole('button', { name: 'Book' }))
    expect(dialog.getByText('Choose a year.')).toBeInTheDocument()
    expect(dialog.getByText('Choose a batch.')).toBeInTheDocument()
    expect(bookingApi.createBooking).not.toHaveBeenCalled()

    await ui.selectOptions(dialog.getByLabelText('Year'), '2')
    await ui.selectOptions(dialog.getByLabelText('Batch'), 'Q')
    await ui.click(dialog.getByRole('button', { name: 'Book' }))
    expect(await dialog.findByText('R1 is already booked for this period')).toBeInTheDocument()
    await ui.click(dialog.getByRole('button', { name: 'Book' }))
    expect(await screen.findByText(/^R1 booked for/)).toBeInTheDocument()
    expect(bookingApi.createBooking).toHaveBeenLastCalledWith({ date: '2026-12-21', periodNo: 1, facilityName: 'R1', courseCode: 'CS101', classKey: 'be|2|Q' })
    expect(screen.queryByRole('dialog', { name: 'Book R1' })).not.toBeInTheDocument()
  })

  it('lets the admin book as well as free', async () => {
    renderPage(page('room'), { user: { userId: 'admin1', role: 'admin' }, path: '/classrooms' })
    await screen.findByRole('button', { name: 'Free R1 period 4' })
    expect(screen.getByRole('button', { name: 'Book R1 period 5, 1 student request' })).toBeEnabled()
  })

  it('counts pending requests per period, and shows events in the periods they overlap', async () => {
    const ui = userEvent.setup()
    adminApi.decideRequest.mockResolvedValue({ success: true })
    renderPage(page('room'), { user: { userId: 'admin1', role: 'admin' }, path: '/book/room' })
    expect(await screen.findByRole('button', { name: 'Book R1 period 6, 2 student requests' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Book R1 period 1' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Book R1 period [78]/ })).not.toBeInTheDocument()
    await ui.click(screen.getByRole('button', { name: 'Cancel Tech Talk in R1' }))
    await ui.type(screen.getByLabelText('Reason (optional)'), 'Power cut')
    await ui.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel event' }))
    expect(adminApi.decideRequest).toHaveBeenCalledWith('e1', 'withdrawn', 'Power cut')
  })

  it.each([
    ['14:45', true],
    ['14:55', true],
    ['14:56', false],
  ])('at %s today, the 15:00 period can be booked: %s', async (clock, open) => {
    vi.setSystemTime(new Date(`2026-12-21T${clock}:00+05:30`))
    bookingApi.getUsage.mockResolvedValue({})
    renderPage(page('room'), { user: { userId: 'fac1', role: 'faculty' }, path: '/classrooms' })
    await screen.findByRole('row', { name: /^R1/ })
    expect(screen.queryByRole('button', { name: 'Book R1 period 6' })).not.toBeInTheDocument() // 14:05
    expect(Boolean(screen.queryByRole('button', { name: 'Book R1 period 7' }))).toBe(open)
  })

  it.each([
    ['holiday', /Wednesday, December 23rd, 2026/, 'Holiday: Founders Day'],
    ['weekend', /Saturday, December 26th, 2026/, 'Weekend'],
  ])('shows a %s to the admin only, with its events but nothing to book', async (_, day, name) => {
    const ui = userEvent.setup()
    const { unmount } = renderPage(page('room'), { user: { userId: 'fac1', role: 'faculty' }, path: '/book/room' })
    expect(await screen.findByRole('option', { name: day })).toHaveAttribute('aria-disabled', 'true')
    unmount()
    renderPage(page('room'), { user: { userId: 'admin1', role: 'admin' }, path: '/book/room' })
    await ui.click(await screen.findByRole('option', { name: day }))
    expect(await screen.findByText(`${name}. Only events can be booked.`)).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Cancel Tech Talk in R1' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Book R1/ })).not.toBeInTheDocument()
  })

  it('closes a facility under maintenance on its dates only, with the reason', async () => {
    bookingApi.getAllFacilities.mockResolvedValue([{ name: 'R1', type: 'room', capacity: 60 }, { name: 'R2', type: 'room', capacity: 40, maintenance: [{ from: '2026-12-21', to: '2026-12-21', reason: 'AC repair' }] }])
    renderPage(page('room'), { user: { userId: 'fac1', role: 'faculty' }, path: '/book/room' })
    expect(await screen.findByRole('row', { name: /^R2/ })).toHaveTextContent(/Closed for maintenance, .*21 Dec.*2026: AC repair/)
    expect(screen.queryByRole('button', { name: /^Book R2/ })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Book R1 period 1' })).toBeInTheDocument()
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import MySchedulePage from './MySchedulePage'
import * as bookingApi from './api'
import { getOptions } from '../timetable/api'

vi.mock('./api', () => ({ getMyDay: vi.fn(), freeBooking: vi.fn(), freeClassOn: vi.fn(), restoreClassOn: vi.fn(), createBooking: vi.fn() }))
vi.mock('../timetable/api', () => ({ getOptions: vi.fn() }))

const cls = { kind: 'class', type: 'room', courseCode: 'CS101', courseName: 'DBMS', bookedByName: 'Dr. John Doe', classLabel: 'BE CSE · Year 2 · Batch P', bookedBy: 'fac1', status: 'on', canFree: false, canRestore: false }
const items = [
  { ...cls, id: 'c1', facilityName: 'R1', periodNo: 1 }, // started
  { ...cls, id: 'c2', facilityName: 'R1', periodNo: 2, canFree: true },
  { ...cls, id: 'c3', facilityName: 'R1', periodNo: 3, status: 'freed', canRestore: true },
  { kind: 'booking', id: 'b1', facilityName: 'LAB1', type: 'lab', periodNo: 4, bookedByName: 'repP2', mine: false, status: 'on', canFree: false, canRestore: false },
]
const user = { userId: 'repP1', role: 'student_rep' }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T09:00:00+05:30')) // Monday; period 1 (08:30) has started
  bookingApi.getMyDay.mockResolvedValue({ holiday: null, workingDay: true, items })
})
afterEach(() => vi.useRealTimers())

const row = async n => (await screen.findByRole('heading', { name: `Period ${n}` })).closest('li')

describe('My Schedule', () => {
  it('shows eight periods with classes, shared bookings and what may be freed', async () => {
    renderPage(<MySchedulePage />, { user, path: '/booking' })
    expect(await screen.findAllByRole('heading', { name: /^Period \d$/ })).toHaveLength(8)
    expect(bookingApi.getMyDay).toHaveBeenCalledWith('2026-12-21')
    expect(await row(1)).toHaveTextContent('CS101 DBMS')
    expect(within(await row(1)).queryByRole('button')).not.toBeInTheDocument()
    expect(await row(3)).toHaveTextContent('Freed on this date')
    expect(await row(4)).toHaveTextContent('Booked by repP2')
    expect(await row(5)).toHaveTextContent('Nothing scheduled')
  })

  it('frees one date of a class after confirmation, and restores one', async () => {
    const ui = userEvent.setup()
    bookingApi.freeClassOn.mockResolvedValue({ message: 'R1 is free on 2026-12-21.' })
    bookingApi.restoreClassOn.mockResolvedValue({ message: 'R1 is reserved again.' })
    renderPage(<MySchedulePage />, { user })
    await ui.click(within(await row(2)).getByRole('button', { name: 'Free R1 period 2' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('on this date only')
    await ui.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Free' }))
    expect(bookingApi.freeClassOn).toHaveBeenCalledWith('c2', '2026-12-21', undefined)
    expect(await screen.findByText('R1 is free on 2026-12-21.')).toBeInTheDocument()

    await ui.click(within(await row(3)).getByRole('button', { name: 'Restore CS101 period 3' }))
    await ui.click(screen.getByRole('button', { name: 'Restore class' }))
    expect(bookingApi.restoreClassOn).toHaveBeenCalledWith('c3', '2026-12-21')
  })

  it('adds a projector to a class right here, and shows it as one', async () => {
    const ui = userEvent.setup()
    const projector = { type: 'projector', typeName: 'Projector', kind: 'equipment', pending: 0 }
    getOptions.mockResolvedValue({ equipment: [{ ...projector, name: 'P1', usedBy: 'ME CSE · Year 1' }, { ...projector, name: 'P2', usedBy: null }] })
    bookingApi.createBooking.mockResolvedValue({ id: 'b9' })
    renderPage(<MySchedulePage />, { user })
    // Only for classes that take place and are still open for booking.
    expect(await screen.findAllByRole('button', { name: /^Add a projector/ })).toHaveLength(1)
    await ui.click(within(await row(2)).getByRole('button', { name: 'Add a projector to CS101 period 2' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Add a projector to CS101' }))
    expect(await dialog.findByRole('option', { name: 'P1 (Projector) — used by ME CSE · Year 1' })).toBeDisabled()
    await ui.selectOptions(dialog.getByLabelText('Equipment'), 'P2')
    bookingApi.getMyDay.mockResolvedValue({ holiday: null, workingDay: true, items: [...items, { kind: 'booking', id: 'b9', facilityName: 'P2', type: 'projector', periodNo: 2, courseCode: 'CS101', courseName: 'DBMS', mine: true, status: 'on', canFree: true }] })
    await ui.click(dialog.getByRole('button', { name: 'Add' }))
    expect(bookingApi.createBooking).toHaveBeenCalledWith({ date: '2026-12-21', periodNo: 2, facilityName: 'P2', courseCode: 'CS101', facultyId: 'fac1' })
    expect(await screen.findByText('Projector P2')).toBeInTheDocument()
    expect(screen.getByText('For CS101 · Booked by you')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('lists events with their own times above the periods', async () => {
    bookingApi.getMyDay.mockResolvedValue({ holiday: null, workingDay: true, items: [{ kind: 'event', id: 'e1', facilityName: 'H1', eventName: 'Tech Talk', startTime: '10:00', endTime: '12:30', canFree: true }] })
    renderPage(<MySchedulePage />, { user: { userId: 'fac1', role: 'faculty' } })
    expect(await screen.findByText('H1 · 10:00–12:30')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancel Tech Talk' })).toBeInTheDocument()
  })

  it('opens on today; another date shows that date', async () => {
    const ui = userEvent.setup()
    renderPage(<MySchedulePage />, { user: { userId: 'fac1', role: 'faculty' }, path: '/booking' })
    await row(1)
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-21')
    expect(screen.getByRole('heading', { level: 1, name: 'My Schedule' })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-24' } })
    expect(await screen.findByText(/^Thu, 24 Dec/)).toBeInTheDocument()
    await row(5)
    expect(bookingApi.getMyDay).toHaveBeenLastCalledWith('2026-12-24')

    await ui.click(screen.getByRole('button', { name: 'Next day' }))
    await row(5)
    expect(bookingApi.getMyDay).toHaveBeenLastCalledWith('2026-12-25')
    await ui.click(screen.getByRole('button', { name: 'Back to today' }))
    await row(5)
    expect(bookingApi.getMyDay).toHaveBeenLastCalledWith('2026-12-21')
  })

  it('says when today is a holiday or a weekend', async () => {
    bookingApi.getMyDay.mockResolvedValue({ holiday: { label: 'Founders Day' }, workingDay: true, items: [] })
    const { unmount } = renderPage(<MySchedulePage />, { user })
    expect(await screen.findByText('Holiday: Founders Day')).toBeInTheDocument()
    unmount()
    bookingApi.getMyDay.mockResolvedValue({ holiday: null, workingDay: false, items: [] })
    renderPage(<MySchedulePage />, { user })
    expect(await screen.findByText('No classes on this date')).toBeInTheDocument()
  })

  it.each([
    ['holiday', { holiday: { label: 'Founders Day' }, workingDay: true }],
    ['weekend', { holiday: null, workingDay: false }],
  ])('lists events on a %s', async (_, day) => {
    bookingApi.getMyDay.mockResolvedValue({ ...day, items: [{ kind: 'event', id: 'e1', facilityName: 'H1', eventName: 'Tech Talk', startTime: '10:00', endTime: '12:30', canFree: true }] })
    renderPage(<MySchedulePage />, { user: { userId: 'fac1', role: 'faculty' } })
    expect(await screen.findByRole('button', { name: 'Cancel Tech Talk' })).toBeInTheDocument()
    expect(screen.getByText(/No classes on this date/)).toBeInTheDocument()
  })
})

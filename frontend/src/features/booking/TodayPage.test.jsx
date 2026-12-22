import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import TodayPage from './TodayPage'
import * as bookingApi from './api'
import * as timetableApi from '../timetable/api'

vi.mock('./api', () => ({ getMyDay: vi.fn(), freeBooking: vi.fn(), freeClassOn: vi.fn(), restoreClassOn: vi.fn() }))

vi.mock('../timetable/api', () => ({ getPrograms: vi.fn() }))

const cls = { kind: 'class', type: 'room', courseCode: 'CS101', courseName: 'DBMS', bookedByName: 'Dr. John Doe', classLabel: 'BE CSE · Year 2 · Batch P', status: 'on', canFree: false, canRestore: false }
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

describe("Today's periods page", () => {
  it('shows eight periods with classes, shared bookings and what may be freed', async () => {
    renderPage(<TodayPage />, { user, path: '/booking' })
    expect(await screen.findAllByRole('heading', { name: /^Period \d$/ })).toHaveLength(8)
    expect(bookingApi.getMyDay).toHaveBeenCalledWith('2026-12-21', undefined)
    expect(await row(1)).toHaveTextContent('CS101 DBMS')
    expect(within(await row(1)).queryByRole('button')).not.toBeInTheDocument()
    expect(await row(3)).toHaveTextContent('Freed on this date')
    expect(await row(4)).toHaveTextContent('Booked by repP2')
    expect(await row(5)).toHaveTextContent('Free period')
  })

  it('frees one date of a class after confirmation, and restores one', async () => {
    const ui = userEvent.setup()
    bookingApi.freeClassOn.mockResolvedValue({ message: 'R1 is free on 2026-12-21.' })
    bookingApi.restoreClassOn.mockResolvedValue({ message: 'R1 is reserved again.' })
    renderPage(<TodayPage />, { user })
    await ui.click(within(await row(2)).getByRole('button', { name: 'Free R1 period 2' }))
    expect(screen.getByRole('alertdialog')).toHaveTextContent('on this date only')
    await ui.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Free' }))
    expect(bookingApi.freeClassOn).toHaveBeenCalledWith('c2', '2026-12-21')
    expect(await screen.findByText('R1 is free on 2026-12-21.')).toBeInTheDocument()

    await ui.click(within(await row(3)).getByRole('button', { name: 'Restore CS101 period 3' }))
    await ui.click(screen.getByRole('button', { name: 'Restore class' }))
    expect(bookingApi.restoreClassOn).toHaveBeenCalledWith('c3', '2026-12-21')
  })

  it('opens on today; another date shows that date, and the links book on it', async () => {
    const ui = userEvent.setup()
    renderPage(<TodayPage />, { user, path: '/booking' })
    await row(1)
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-21')
    expect(screen.getByRole('heading', { level: 1, name: "Today's Periods" })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-24' } })
    expect(await screen.findByRole('heading', { level: 1, name: /^Periods on .*24 Dec/ })).toBeInTheDocument()
    expect(bookingApi.getMyDay).toHaveBeenLastCalledWith('2026-12-24', undefined)
    expect(within(await row(5)).getByRole('link', { name: 'book a classroom' })).toHaveAttribute('href', '/classrooms?date=2026-12-24')

    await ui.click(screen.getByRole('button', { name: 'Next day' }))
    await row(5)
    expect(bookingApi.getMyDay).toHaveBeenLastCalledWith('2026-12-25', undefined)
    await ui.click(screen.getByRole('button', { name: 'Back to today' }))
    await row(5)
    expect(bookingApi.getMyDay).toHaveBeenLastCalledWith('2026-12-21', undefined)
  })

  it('the admin chooses a class; CSEA see their own bookings until they do', async () => {
    const ui = userEvent.setup()
    timetableApi.getPrograms.mockResolvedValue([{ _id: 'be', name: 'BE CSE', years: 4, batches: ['P'] }])
    const { unmount } = renderPage(<TodayPage />, { user: { userId: 'admin1', role: 'admin' }, path: '/booking' })
    expect(await screen.findByText('Choose a class')).toBeInTheDocument()
    expect(bookingApi.getMyDay).not.toHaveBeenCalled()
    await ui.selectOptions(screen.getByLabelText('Program'), 'be')
    await ui.selectOptions(screen.getByLabelText('Year'), '2')
    await ui.selectOptions(screen.getByLabelText('Batch'), 'P')
    await row(2)
    expect(bookingApi.getMyDay).toHaveBeenCalledWith('2026-12-21', 'be|2|P')
    expect(screen.queryByRole('link', { name: /book a classroom/ })).not.toBeInTheDocument()
    unmount()

    renderPage(<TodayPage />, { user: { userId: 'csea1', role: 'csea' }, path: '/booking' })
    expect(await screen.findByRole('heading', { name: 'Your bookings' })).toBeInTheDocument()
    await row(5)
    expect(bookingApi.getMyDay).toHaveBeenLastCalledWith('2026-12-21', undefined)
  })

  it('says when today is a holiday or a weekend', async () => {
    bookingApi.getMyDay.mockResolvedValue({ holiday: { label: 'Founders Day' }, workingDay: true, items: [] })
    const { unmount } = renderPage(<TodayPage />, { user })
    expect(await screen.findByText('Holiday: Founders Day')).toBeInTheDocument()
    unmount()
    bookingApi.getMyDay.mockResolvedValue({ holiday: null, workingDay: false, items: [] })
    renderPage(<TodayPage />, { user })
    expect(await screen.findByText('No classes on this date')).toBeInTheDocument()
  })
})

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import TimetablePage from './TimetablePage'
import * as api from './api'
import * as bookingApi from '../booking/api'
import * as requestsApi from '../requests/api'

vi.mock('./api', () => ({ getSemesters: vi.fn(), getPrograms: vi.fn(), getTimetable: vi.fn(), getOptions: vi.fn(), addEntry: vi.fn(), updateEntry: vi.fn(), removeEntry: vi.fn(), getEntryDates: vi.fn() }))
vi.mock('../booking/api', () => ({ getMyBookings: vi.fn(), getBookableDates: vi.fn(), createBooking: vi.fn(), freeBooking: vi.fn(), freeClassOn: vi.fn(), restoreClassOn: vi.fn() }))
vi.mock('../requests/api', () => ({ getMyRequests: vi.fn(), requestClassHall: vi.fn(), withdrawRequest: vi.fn() }))

const semester = { _id: 's1', name: 'Even 2026-27', startDate: '2026-12-14', endDate: '2999-04-30' }
const entry = { _id: 'e1', semesterId: 's1', day: 1, periodNo: 1, courseCode: 'CS101', courseName: 'DBMS', facultyId: 'fac1', facultyName: 'Dr. John Doe', facilityName: 'R1' }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T08:00:00+05:30')) // Monday
  bookingApi.getMyBookings.mockResolvedValue([])
  bookingApi.getBookableDates.mockResolvedValue(['2026-12-21', '2026-12-22', '2026-12-29'])
  bookingApi.createBooking.mockResolvedValue({})
  requestsApi.getMyRequests.mockResolvedValue([])
  requestsApi.requestClassHall.mockResolvedValue({ status: 'pending' })
  api.getSemesters.mockResolvedValue([{ ...semester, _id: 'old', name: 'Old', endDate: '2020-01-01' }, semester])
  api.getPrograms.mockResolvedValue([{ _id: 'be', name: 'BE CSE', years: 4, batches: ['P', 'Q'] }, { _id: 'me', name: 'ME CSE', years: 2, batches: [] }])
  api.getTimetable.mockResolvedValue({ classKey: 'be|2|P', classLabel: 'BE CSE · Year 2 · Batch P', entries: [entry] })
  api.getEntryDates.mockResolvedValue([{ date: '2026-12-28', status: 'on' }])
  api.getOptions.mockResolvedValue({
    courses: [{ code: 'CS101', name: 'DBMS' }],
    faculty: [{ userId: 'fac1', name: 'Dr. John Doe', usedBy: null }, { userId: 'fac2', name: 'Dr. Jane Roe', usedBy: 'ME CSE · Year 1' }],
    places: [
      { name: 'R1', type: 'room', typeName: 'Classroom', kind: 'place', capacity: 60, usedBy: null, pending: 2 },
      { name: 'H1', type: 'hall', typeName: 'Seminar hall', kind: 'hall', capacity: 100, usedBy: null, pending: 0 },
    ],
    equipment: [{ name: 'P1', type: 'projector', typeName: 'Projector', kind: 'equipment', capacity: null, usedBy: null, pending: 0 }],
  })
})
afterEach(() => vi.useRealTimers())

const rep = { user: { userId: 'repP1', role: 'student_rep' }, path: '/timetable' }

/** Opens the pop-up of Tuesday period 2 and chooses course and faculty. */
async function openPeriod(ui, tab) {
  await ui.click(await screen.findByRole('button', { name: 'Add on Tuesday period 2' }))
  const dialog = within(screen.getByRole('dialog'))
  if (tab) await ui.click(dialog.getByRole('tab', { name: tab }))
  await ui.selectOptions(await dialog.findByLabelText('Course'), 'CS101')
  await ui.selectOptions(dialog.getByLabelText('Faculty'), 'fac1')
  return dialog
}

describe('class timetable', () => {
  it('a rep fills in a period from dropdowns; choices in use are disabled and named', async () => {
    const ui = userEvent.setup()
    api.addEntry.mockResolvedValue({ entry, keptBookings: [{ date: '2026-12-22', bookedBy: 'csea1' }] })
    renderPage(<TimetablePage />, { user: { userId: 'repP1', role: 'student_rep' }, path: '/timetable' })
    expect(await screen.findByRole('heading', { name: 'BE CSE · Year 2 · Batch P' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Program')).not.toBeInTheDocument()
    expect(api.getTimetable).toHaveBeenCalledWith('s1', undefined)

    await ui.click(screen.getByRole('button', { name: 'Add on Tuesday period 2' }))
    const dialog = screen.getByRole('dialog')
    await ui.click(await within(dialog).findByRole('button', { name: 'Reserve every week' }))
    expect(within(dialog).getByText('Choose a course.')).toBeInTheDocument()
    expect(api.addEntry).not.toHaveBeenCalled()

    expect(within(dialog).getByRole('option', { name: /Dr. Jane Roe — teaches ME CSE · Year 1/ })).toBeDisabled()
    await ui.selectOptions(within(dialog).getByLabelText('Course'), 'CS101')
    await ui.selectOptions(within(dialog).getByLabelText('Faculty'), 'fac1')
    await ui.selectOptions(within(dialog).getByLabelText('Facility'), 'R1')
    await ui.selectOptions(within(dialog).getByLabelText('Projector (optional)'), 'P1')
    await ui.click(within(dialog).getByRole('button', { name: 'Reserve every week' }))
    expect(api.addEntry).toHaveBeenCalledWith({ semesterId: 's1', classKey: 'be|2|P', day: 2, periodNo: 2, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'R1', equipment: ['P1'] })
    expect(await screen.findByText(/these bookings stay: .*csea1/)).toBeInTheDocument()
  })

  it('shows how many student requests are waiting, and sends a request for a hall', async () => {
    const ui = userEvent.setup()
    renderPage(<TimetablePage />, rep)
    const dialog = await openPeriod(ui)
    expect(dialog.getByRole('option', { name: 'R1 (60 seats) — 2 student requests' })).toBeEnabled()
    await ui.selectOptions(dialog.getByLabelText('Facility'), 'H1')
    expect(dialog.queryByLabelText('Projector (optional)')).not.toBeInTheDocument()
    await ui.click(dialog.getByRole('button', { name: 'Send request' }))
    expect(requestsApi.requestClassHall).toHaveBeenCalledWith({ semesterId: 's1', day: 2, periodNo: 2, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'H1' })
    expect(api.addEntry).not.toHaveBeenCalled()
  })

  it('books an extra class on one date, with or without a room', async () => {
    const ui = userEvent.setup()
    renderPage(<TimetablePage />, rep)
    let dialog = await openPeriod(ui, 'One date only')
    // Only the coming Tuesday within the rep's 7 days.
    expect(within(dialog.getByLabelText('Date')).getAllByRole('option').map(o => o.value)).toEqual(['2026-12-22'])
    await ui.click(dialog.getByRole('button', { name: 'Reserve this date' }))
    expect(dialog.getByText('Choose a facility.')).toBeInTheDocument()
    await ui.selectOptions(dialog.getByLabelText('Facility'), 'R1')
    await ui.selectOptions(dialog.getByLabelText('Projector (optional)'), 'P1')
    await ui.click(dialog.getByRole('button', { name: 'Reserve this date' }))
    const slot = { date: '2026-12-22', periodNo: 2, courseCode: 'CS101', facultyId: 'fac1' }
    expect(bookingApi.createBooking.mock.calls).toEqual([[{ ...slot, facilityName: 'R1' }], [{ ...slot, facilityName: 'P1' }]])
    expect(await screen.findByText(/R1 and P1 booked for Tue, 22 Dec/)).toBeInTheDocument()

    bookingApi.createBooking.mockClear()
    dialog = await openPeriod(ui, 'One date only')
    await ui.selectOptions(dialog.getByLabelText('Projector (optional)'), 'P1')
    await ui.click(dialog.getByRole('button', { name: 'Reserve this date' }))
    expect(bookingApi.createBooking.mock.calls).toEqual([[{ ...slot, facilityName: 'P1' }]])
  })

  it('says which facility could not be booked when only part of an extra class worked', async () => {
    const ui = userEvent.setup()
    bookingApi.createBooking.mockReset().mockResolvedValueOnce({}).mockRejectedValueOnce({ response: { data: { error: 'P1 is already booked for this period' } } })
    renderPage(<TimetablePage />, rep)
    const dialog = await openPeriod(ui, 'One date only')
    await ui.selectOptions(dialog.getByLabelText('Facility'), 'R1')
    await ui.selectOptions(dialog.getByLabelText('Projector (optional)'), 'P1')
    await ui.click(dialog.getByRole('button', { name: 'Reserve this date' }))
    expect(await screen.findByText(/P1 could not be booked: P1 is already booked/)).toBeInTheDocument()
    expect(screen.getByText(/^R1 booked for/)).toBeInTheDocument()
  })

  it('the admin chooses the class first; the batch appears only where there are batches', async () => {
    const ui = userEvent.setup()
    renderPage(<TimetablePage />, { user: { userId: 'admin1', role: 'admin' }, path: '/timetable' })
    await ui.selectOptions(await screen.findByLabelText('Program'), 'me')
    expect(screen.queryByLabelText('Batch')).not.toBeInTheDocument()
    await ui.selectOptions(screen.getByLabelText('Program'), 'be')
    await ui.selectOptions(screen.getByLabelText('Year'), '2')
    expect(api.getTimetable).not.toHaveBeenCalled()
    await ui.selectOptions(screen.getByLabelText('Batch'), 'P')
    await screen.findByRole('button', { name: /CS101 on Monday period 1/ })
    expect(api.getTimetable).toHaveBeenCalledWith('s1', 'be|2|P')
  })

  it('the admin can move a class to a hall directly; a rep has to request it', async () => {
    const ui = userEvent.setup()
    api.updateEntry.mockResolvedValue({ keptBookings: [] })
    const openEdit = async () => {
      await ui.click(await screen.findByRole('button', { name: /^CS101 on Monday period 1/ }))
      await ui.click(screen.getByRole('tab', { name: 'Edit' }))
      return screen.findByRole('option', { name: /^H1/ })
    }
    const { unmount } = renderPage(<TimetablePage />, rep)
    const forRep = await openEdit()
    expect(forRep).toBeEnabled()
    expect(forRep).toHaveTextContent('needs approval')
    await ui.selectOptions(screen.getByLabelText('Facility'), 'H1')
    expect(screen.getByText(/Your class stays in R1 until they accept; then it moves to H1 every week/)).toBeInTheDocument()
    await ui.click(screen.getByRole('button', { name: 'Send request' }))
    expect(requestsApi.requestClassHall).toHaveBeenCalledWith({ semesterId: 's1', day: 1, periodNo: 1, entryId: 'e1', courseCode: 'CS101', facultyId: 'fac1', facilityName: 'H1' })
    expect(api.updateEntry).not.toHaveBeenCalled()
    expect(await screen.findByText(/^Request for H1 sent\. The class moves there/)).toBeInTheDocument()
    unmount()

    renderPage(<TimetablePage />, { user: { userId: 'admin1', role: 'admin' }, path: '/timetable' })
    await ui.selectOptions(await screen.findByLabelText('Program'), 'be')
    await ui.selectOptions(screen.getByLabelText('Year'), '2')
    await ui.selectOptions(screen.getByLabelText('Batch'), 'P')
    const forAdmin = await openEdit()
    expect(forAdmin).toBeEnabled()
    expect(forAdmin).toHaveTextContent('H1 (100 seats)')
    expect(forAdmin).not.toHaveTextContent('approval')
    await ui.selectOptions(screen.getByLabelText('Facility'), 'H1')
    await ui.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(api.updateEntry).toHaveBeenCalledWith('e1', expect.objectContaining({ facilityName: 'H1' }))
  })
})

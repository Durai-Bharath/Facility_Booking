import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import * as requestsApi from '../requests/api'
import * as timetableApi from '../timetable/api'
import FindFacilityPage from './FindFacilityPage'
import * as bookingApi from './api'

vi.mock('./api', () => ({ getAllFacilities: vi.fn(), getBookableDates: vi.fn(), getHolidays: vi.fn(), getUsage: vi.fn(), createBooking: vi.fn() }))
vi.mock('../timetable/api', () => ({ getCourses: vi.fn(), getPrograms: vi.fn() }))
vi.mock('../requests/api', () => ({ submitEvent: vi.fn() }))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T09:00:00+05:30')) // Monday, during period 1
  bookingApi.getAllFacilities.mockResolvedValue([{ name: 'R1', type: 'room', capacity: 60 }, { name: 'R2', type: 'room', capacity: 40 }, { name: 'H1', type: 'hall', capacity: 120 }, { name: 'P1', type: 'projector' }])
  bookingApi.getBookableDates.mockResolvedValue(['2026-12-21', '2026-12-22'])
  bookingApi.getHolidays.mockResolvedValue([{ date: '2026-12-23', label: 'Founders Day' }])
  bookingApi.getUsage.mockResolvedValue({ R1: { usage: [{ startTime: '09:25', endTime: '10:15' }], pending: [] }, H1: { usage: [], pending: [{ startTime: '09:00', endTime: '10:00' }] } })
  bookingApi.createBooking.mockResolvedValue({})
  timetableApi.getCourses.mockResolvedValue([])
  timetableApi.getPrograms.mockResolvedValue([])
})
afterEach(() => vi.useRealTimers())
const cards = async () => (await screen.findAllByRole('listitem')).map(li => within(li).getByText(/^(R|H|P)\d$/).textContent)

describe('Find a Free Facility', () => {
  it('starts at the next period, narrows by seats and type, and books on the page', async () => {
    const ui = userEvent.setup()
    renderPage(<FindFacilityPage />, { user: { userId: 'fac1', role: 'faculty' } })
    expect(await screen.findByLabelText('Period')).toHaveValue('2')
    expect(await cards()).toEqual(['R2', 'P1', 'H1'])
    expect(screen.getByText('1 student request')).toBeInTheDocument()
    await ui.type(screen.getByLabelText('Seats needed'), '50')
    expect(await cards()).toEqual(['H1'])
    await ui.selectOptions(screen.getByLabelText('Type'), 'room')
    expect(screen.getByText('Nothing is free')).toBeInTheDocument()
    await ui.selectOptions(screen.getByLabelText('Type'), '')
    await ui.click(screen.getByRole('button', { name: 'Book H1' }))
    await ui.click(within(screen.getByRole('dialog', { name: 'Book H1' })).getByRole('button', { name: 'Book' }))
    expect(bookingApi.createBooking).toHaveBeenCalledWith({ date: '2026-12-21', periodNo: 2, facilityName: 'H1' })
  })

  it('explains dates and periods that cannot be booked', async () => {
    const ui = userEvent.setup()
    renderPage(<FindFacilityPage />, { user: { userId: 'fac1', role: 'faculty' } })
    await ui.selectOptions(await screen.findByLabelText('Period'), '1')
    expect(screen.getByText('It is too late to book this time')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-03-01' } })
    expect(screen.getByText(/Nothing can be booked on .*01 Mar/)).toBeInTheDocument()
    // A weekend or holiday: nothing for a class, but events.
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-26' } })
    expect(screen.getByText(/26 Dec.* is not a working day: only events can be booked/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-23' } })
    expect(screen.getByText(/23 Dec.* is a holiday \(Founders Day\): only events can be booked/)).toBeInTheDocument()
    await ui.click(screen.getByRole('button', { name: 'For an event' }))
    expect(screen.getByText('Choose a start and end time')).toBeInTheDocument()
  })

  it('CSEA searches by time and sends a request with that time filled in', async () => {
    const ui = userEvent.setup()
    requestsApi.submitEvent.mockResolvedValue({ status: 'pending' })
    renderPage(<FindFacilityPage />, { user: { userId: 'csea1', role: 'csea' } })
    expect(await screen.findByText('Choose a start and end time')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'For a class' })).not.toBeInTheDocument()
    await ui.selectOptions(screen.getByLabelText('Start time'), '10:00')
    await ui.selectOptions(screen.getByLabelText('End time'), '11:00')
    expect(await cards()).toEqual(['R2', 'P1', 'H1'])
    await ui.click(screen.getByRole('button', { name: 'Request R2' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Request R2' }))
    expect(dialog.getByLabelText('Start time')).toHaveValue('10:00')
    expect(dialog.getByLabelText('End time')).toHaveValue('11:00')
    await ui.type(dialog.getByLabelText('Event name'), 'Talk')
    await ui.upload(dialog.getByLabelText('Supporting PDF'), new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }))
    await ui.click(dialog.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByText(/Request sent for R2/)).toBeInTheDocument()
    expect(Object.fromEntries(requestsApi.submitEvent.mock.calls[0][0])).toMatchObject({ facilityName: 'R2', startTime: '10:00', endTime: '11:00' })
  })
})

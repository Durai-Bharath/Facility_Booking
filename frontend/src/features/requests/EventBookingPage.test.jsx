import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import EventBookingPage from './EventBookingPage'
import * as bookingApi from '../booking/api'
import * as api from './api'

vi.mock('../booking/api', () => ({ getAllFacilities: vi.fn(), getSpecialDays: vi.fn(), getUsage: vi.fn() }))
vi.mock('./api', () => ({ submitEvent: vi.fn() }))

const type = { key: 'lab', name: 'Laboratory', kind: 'place' }
const pdf = new File(['%PDF-1.4'], 'letter.pdf', { type: 'application/pdf' })

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-21T07:00:00+05:30'))
  bookingApi.getAllFacilities.mockResolvedValue([{ name: 'LAB1', type: 'lab', capacity: 30 }, { name: 'R1', type: 'room', capacity: 60 }])
  bookingApi.getSpecialDays.mockResolvedValue([])
  bookingApi.getUsage.mockResolvedValue({ LAB1: { usage: [{ kind: 'class', startTime: '10:30', endTime: '11:20' }], pending: [{ startTime: '09:00', endTime: '10:00' }] } })
})
afterEach(() => vi.useRealTimers())

async function fill(ui) {
  await ui.selectOptions(await screen.findByLabelText('Start time'), '09:30')
  await ui.selectOptions(screen.getByLabelText('End time'), '10:30')
  await ui.type(screen.getByLabelText('Event name'), 'Workshop')
}

describe('booking a facility for an event', () => {
  it('faculty must attach a PDF, then the booking is confirmed; pending requests are counted', async () => {
    const ui = userEvent.setup()
    api.submitEvent.mockResolvedValue({ status: 'accepted' })
    renderPage(<EventBookingPage type={type} />, { user: { userId: 'fac1', role: 'faculty' } })
    expect(await screen.findByRole('radio', { name: /LAB1.*Booked 1 time on this date\s*1 pending/ })).toBeChecked()
    await fill(ui)
    // Not past the class at 10:30.
    expect(screen.queryByRole('option', { name: '10:45' })).not.toBeInTheDocument()
    expect(screen.getByText(/1 pending request overlaps this time\. Your booking goes first/)).toBeInTheDocument()
    await ui.click(screen.getByRole('button', { name: 'Book for event' }))
    expect(screen.getByText('Please attach a supporting PDF.')).toBeInTheDocument()
    expect(api.submitEvent).not.toHaveBeenCalled()

    await ui.upload(screen.getByLabelText('Supporting PDF'), pdf)
    await ui.click(screen.getByRole('button', { name: 'Book for event' }))
    expect(Object.fromEntries(api.submitEvent.mock.calls[0][0])).toMatchObject({ facilityName: 'LAB1', date: '2026-12-21', startTime: '09:30', endTime: '10:30', eventName: 'Workshop' })
    expect(await screen.findByText(/^Booked: LAB1 on Mon, 21 Dec/)).toBeInTheDocument()
  })

  it('CSEA sends a request', async () => {
    const ui = userEvent.setup()
    api.submitEvent.mockResolvedValue({ status: 'pending' })
    renderPage(<EventBookingPage type={type} />, { user: { userId: 'csea1', role: 'csea' } })
    await fill(ui)
    expect(screen.getByText(/can accept only one of them/)).toBeInTheDocument()
    await ui.upload(screen.getByLabelText('Supporting PDF'), pdf)
    await ui.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByText(/^Request sent for LAB1/)).toBeInTheDocument()
  })

  it('the admin needs no PDF', async () => {
    const ui = userEvent.setup()
    api.submitEvent.mockResolvedValue({ status: 'accepted' })
    renderPage(<EventBookingPage type={type} />, { user: { userId: 'admin1', role: 'admin' } })
    await fill(ui)
    await ui.click(screen.getByRole('button', { name: 'Book for event' }))
    expect(await screen.findByText(/^Booked: LAB1/)).toBeInTheDocument()
  })
})

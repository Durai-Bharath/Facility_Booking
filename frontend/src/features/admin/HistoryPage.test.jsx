import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import HistoryPage from './HistoryPage'
import * as adminApi from './api'
import * as download from '../../lib/download'

vi.mock('./api', () => ({ getBookingHistory: vi.fn(), filterHallRequests: vi.fn() }))
vi.mock('../booking/api', () => ({ getAllFacilities: vi.fn().mockResolvedValue([{ name: 'KP101', type: 'room' }]) }))
vi.mock('../../lib/download', () => ({ downloadCSV: vi.fn() }))

const rows = Array.from({ length: 130 }, (_, i) => ({
  _id: `h${i}`, userId: { userId: 'fac1' }, periodId: '1-1', usageDate: '2027-01-04T00:00:00.000Z',
  date: '2027-01-01T05:00:00.000Z', facility: { name: `Room ${i}`, type: 'room', free: false },
}))

beforeEach(() => {
  adminApi.getBookingHistory.mockImplementation(async ({ limit, skip }) => ({ items: rows.slice(skip, skip + limit), total: rows.length }))
})

describe('History: paging', () => {
  it('shows the first page, loads more on request, and exports every row', async () => {
    const user = userEvent.setup()
    renderPage(<HistoryPage />, { user: { userId: 'admin1', role: 'admin' }, path: '/history' })
    expect(await screen.findByText('Showing 100 of 130 records')).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Booking history' })
    expect(within(table).getAllByRole('row')).toHaveLength(101)

    await user.click(screen.getByRole('button', { name: 'Show more' }))
    expect(await screen.findByText('Showing 130 of 130 records')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument()
    expect(adminApi.getBookingHistory).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 100, skip: 100 }))

    await user.click(screen.getByRole('button', { name: 'Download CSV' }))
    expect(download.downloadCSV).toHaveBeenCalledOnce()
    expect(download.downloadCSV.mock.calls[0][1]).toHaveLength(130)
  })

  it('filters by facility type on the server', async () => {
    const user = userEvent.setup()
    renderPage(<HistoryPage />, { user: { userId: 'admin1', role: 'admin' }, path: '/history' })
    await screen.findByText('Showing 100 of 130 records')
    await user.selectOptions(screen.getByLabelText('Facility type'), 'lab')
    expect(adminApi.getBookingHistory).toHaveBeenLastCalledWith(expect.objectContaining({ facilityType: 'lab', skip: 0 }))
  })
})

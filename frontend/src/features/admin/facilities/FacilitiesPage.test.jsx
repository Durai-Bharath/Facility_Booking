import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../../test/renderPage'
import FacilitiesPage from './FacilitiesPage'
import * as adminApi from '../api'

vi.mock('../api', () => ({ getFacilities: vi.fn(), addFacility: vi.fn(), updateFacility: vi.fn(), deleteFacility: vi.fn() }))

beforeEach(() => {
  adminApi.getFacilities.mockResolvedValue([{ _id: '1', name: 'Tag Auditorium', type: 'auditorium', bookable: true, location: 'Block B', capacity: 300, features: ['Stage'] }])
  adminApi.addFacility.mockResolvedValue({})
})

describe('Facilities page (Q13)', () => {
  it('asks for details only for halls and auditoriums, and sends them', async () => {
    const user = userEvent.setup()
    renderPage(<FacilitiesPage />, { user: { userId: 'admin1', role: 'admin' }, path: '/facilities' })
    await screen.findByText('Block B · 300 seats · Stage')
    expect(screen.queryByLabelText('Location')).not.toBeInTheDocument()

    await user.type(screen.getByLabelText('Name'), 'Open Air')
    await user.selectOptions(screen.getByLabelText('Type'), 'auditorium')
    await user.type(screen.getByLabelText('Location'), 'Lawn')
    await user.type(screen.getByLabelText('Capacity (seats)'), '800')
    await user.type(screen.getByLabelText('Features'), 'Stage, Lights')
    await user.click(screen.getByRole('button', { name: 'Add facility' }))
    expect(adminApi.addFacility).toHaveBeenCalledWith({ name: 'Open Air', type: 'auditorium', bookable: true, location: 'Lawn', capacity: 800, features: ['Stage', 'Lights'] })
  })

  it('rejects a capacity that is not a whole number before sending', async () => {
    const user = userEvent.setup()
    renderPage(<FacilitiesPage />, { user: { userId: 'admin1', role: 'admin' }, path: '/facilities' })
    await screen.findByText('Tag Auditorium')
    await user.type(screen.getByLabelText('Name'), 'Hall X')
    await user.selectOptions(screen.getByLabelText('Type'), 'hall')
    await user.type(screen.getByLabelText('Capacity (seats)'), '0')
    await user.click(screen.getByRole('button', { name: 'Add facility' }))
    expect(screen.getByText('Enter a whole number of seats, or leave it empty.')).toBeInTheDocument()
    expect(adminApi.addFacility).not.toHaveBeenCalled()
  })
})

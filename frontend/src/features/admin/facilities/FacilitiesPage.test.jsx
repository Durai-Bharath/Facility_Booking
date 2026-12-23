import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../../test/renderPage'
import FacilitiesPage from './FacilitiesPage'
import { BUILT_IN_TYPES } from '../../../app/facilityTypes'
import * as adminApi from '../api'

vi.mock('../api', () => ({ getFacilities: vi.fn(), addFacility: vi.fn(), updateFacility: vi.fn(), deleteFacility: vi.fn(), getAll: vi.fn(), createOne: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn() }))

beforeEach(() => {
  adminApi.getFacilities.mockResolvedValue([
    { _id: '1', name: 'KP101', type: 'room', bookable: true, location: 'KP', capacity: 60, features: [] },
    { _id: '2', name: 'P1', type: 'projector', bookable: true, location: '', capacity: null, features: [] },
  ])
  adminApi.addFacility.mockResolvedValue({})
  adminApi.updateFacility.mockResolvedValue({})
})
const open = async () => {
  renderPage(<FacilitiesPage />, { user: { userId: 'admin1', role: 'admin' }, path: '/facilities' })
  await screen.findByText('KP101')
}

describe('Facilities page', () => {
  it('needs a capacity for rooms, and offers none for projectors', async () => {
    const user = userEvent.setup()
    await open()
    await user.type(screen.getByLabelText('Name'), 'KP102')
    await user.click(screen.getByRole('button', { name: 'Add facility' }))
    expect(screen.getByText('Enter the number of seats.')).toBeInTheDocument()
    expect(adminApi.addFacility).not.toHaveBeenCalled()
    await user.type(screen.getByLabelText('Capacity (seats)'), '45')
    await user.click(screen.getByRole('button', { name: 'Add facility' }))
    expect(adminApi.addFacility).toHaveBeenCalledWith({ name: 'KP102', type: 'room', bookable: true, location: '', capacity: 45, features: [] })
    await user.selectOptions(screen.getByLabelText('Type'), 'projector')
    expect(screen.queryByLabelText('Capacity (seats)')).not.toBeInTheDocument()
  })

  it('adds a facility type; the built-in ones cannot be changed', async () => {
    const user = userEvent.setup()
    adminApi.getAll.mockResolvedValue(BUILT_IN_TYPES)
    adminApi.createOne.mockResolvedValue({})
    await open()
    await user.click(screen.getByRole('tab', { name: 'Facility types' }))
    expect(await screen.findAllByText('Built in')).toHaveLength(4)
    await user.type(screen.getByLabelText('Name'), 'Smart Board')
    await user.click(screen.getByRole('button', { name: 'Add facility type' }))
    expect(adminApi.createOne).not.toHaveBeenCalled()
    await user.selectOptions(screen.getByLabelText('How it is booked'), 'equipment')
    await user.click(screen.getByRole('button', { name: 'Add facility type' }))
    expect(adminApi.createOne).toHaveBeenCalledWith('facility-types', { name: 'Smart Board', kind: 'equipment' })
  })

  it('edits every type, including the name', async () => {
    const user = userEvent.setup()
    await open()
    await user.click(screen.getByRole('button', { name: 'Edit P1' }))
    const dialog = screen.getByRole('dialog', { name: 'Edit P1' })
    await user.clear(within(dialog).getByLabelText('Name'))
    await user.type(within(dialog).getByLabelText('Name'), 'Epson 1')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    expect(adminApi.updateFacility).toHaveBeenCalledWith('2', { name: 'Epson 1', location: '', features: [] })
  })
})

import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SelectField, TextField } from './Field'

describe('form fields', () => {
  it('labels the control and links its hint and error', () => {
    render(<TextField label="Event name" required hint="Shown on the receipt" error="Enter the event name." />)
    const input = screen.getByRole('textbox', { name: 'Event name' })
    expect(input).toBeRequired()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(input).toHaveAccessibleDescription('Enter the event name. Shown on the receipt')
  })

  it('is not marked invalid without an error, and selects offer a placeholder', () => {
    render(<SelectField label="Role" placeholder="All roles" options={[{ value: 'faculty', label: 'Faculty' }]} />)
    const select = screen.getByRole('combobox', { name: 'Role' })
    expect(select).not.toHaveAttribute('aria-invalid')
    expect(screen.getAllByRole('option').map(o => o.textContent)).toEqual(['All roles', 'Faculty'])
  })
})

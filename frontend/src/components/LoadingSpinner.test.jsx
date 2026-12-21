import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import LoadingSpinner from './LoadingSpinner'

describe('LoadingSpinner', () => {
  it('shows the default message', () => {
    render(<LoadingSpinner />)
    expect(screen.getByText('Loading...')).toBeInTheDocument()
  })

  it('shows a custom message', () => {
    render(<LoadingSpinner message="Loading your periods..." />)
    expect(screen.getByText('Loading your periods...')).toBeInTheDocument()
  })
})

import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import FeedbackProvider from './FeedbackProvider'
import { useConfirm, useToast } from './feedback'

function Harness() {
  const confirm = useConfirm()
  const toast = useToast()
  const [answer, setAnswer] = useState('none')
  return (
    <>
      <button type="button" onClick={async () => setAnswer(String(await confirm({ title: 'Delete it?', message: 'Gone for good.', confirmLabel: 'Delete', danger: true })))}>Ask</button>
      <button type="button" onClick={() => toast.error('It failed')}>Fail</button>
      <p>answer: {answer}</p>
    </>
  )
}

const setup = () => render(<FeedbackProvider><Harness /></FeedbackProvider>)

describe('confirm dialog', () => {
  it('resolves true on confirm and focuses Cancel first', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByText('Ask'))
    const dialog = screen.getByRole('alertdialog', { name: 'Delete it?' })
    expect(dialog).toHaveAccessibleDescription('Gone for good.')
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByText('answer: true')).toBeInTheDocument()
  })

  it('resolves false on Escape and returns focus', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByText('Ask'))
    await user.keyboard('{Escape}')
    expect(screen.getByText('answer: false')).toBeInTheDocument()
    expect(screen.getByText('Ask')).toHaveFocus()
  })

  it('keeps Tab inside the dialog', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByText('Ask'))
    await user.tab()
    expect(screen.getByRole('button', { name: 'Delete' })).toHaveFocus()
    await user.tab()
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })
})

describe('toast', () => {
  it('announces errors as alerts and can be dismissed', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByText('Fail'))
    expect(screen.getByRole('alert')).toHaveTextContent('It failed')
    await user.click(screen.getByRole('button', { name: 'Dismiss message' }))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

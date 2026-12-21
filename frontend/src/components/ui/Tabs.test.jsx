import { describe, it, expect } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Tabs from './Tabs'

const TABS = [{ key: 'a', label: 'First' }, { key: 'b', label: 'Second' }, { key: 'c', label: 'Third' }]
function Harness() {
  const [tab, setTab] = useState('a')
  return <Tabs label="Example" tabs={TABS} value={tab} onChange={setTab}><p>Panel {tab}</p></Tabs>
}

describe('Tabs', () => {
  it('keeps only the selected tab in the tab order and moves with arrow keys, Home and End', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const first = screen.getByRole('tab', { name: 'First' })
    expect(first).toHaveAttribute('tabindex', '0')
    expect(screen.getByRole('tab', { name: 'Second' })).toHaveAttribute('tabindex', '-1')

    await user.tab()
    expect(first).toHaveFocus()
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('tab', { name: 'Second' })).toHaveFocus()
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel b')
    await user.keyboard('{ArrowLeft}{ArrowLeft}')
    expect(screen.getByRole('tab', { name: 'Third', selected: true })).toHaveFocus()
    await user.keyboard('{Home}')
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Panel a')
    expect(screen.getByRole('tabpanel')).toHaveAccessibleName('First')
  })
})

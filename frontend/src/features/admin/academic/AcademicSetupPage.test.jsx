import { it, expect, vi, beforeEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../../test/renderPage'
import AcademicSetupPage from './AcademicSetupPage'
import * as adminApi from '../api'

vi.mock('../api', () => ({ getAll: vi.fn(), createOne: vi.fn(), updateOne: vi.fn(), deleteOne: vi.fn(), addCourses: vi.fn() }))

beforeEach(() => adminApi.getAll.mockResolvedValue([{ _id: '1', code: 'CS101', name: 'DBMS' }]))

it('adds many courses from pasted CSV and reports what was left out', async () => {
  const user = userEvent.setup()
  adminApi.addCourses.mockResolvedValue({ created: ['CS102'], failed: [{ code: 'CS101', reason: 'Already in the course list' }] })
  renderPage(<AcademicSetupPage />, { user: { userId: 'admin1', role: 'admin' }, path: '/academic' })
  await user.click(screen.getByRole('tab', { name: 'Courses' }))
  await user.click(screen.getByLabelText('Courses as CSV'))
  await user.paste('CS101,DBMS\nCS102,Networks')
  await user.click(screen.getByRole('button', { name: 'Check and preview' }))
  await user.click(screen.getByRole('button', { name: 'Add 2 courses' }))
  expect(adminApi.addCourses).toHaveBeenCalledWith([{ code: 'CS101', name: 'DBMS' }, { code: 'CS102', name: 'Networks' }])
  const result = await screen.findByText(/Created \(1\): CS102/)
  expect(result.closest('[role=status]')).toHaveTextContent('CS101: Already in the course list')
})

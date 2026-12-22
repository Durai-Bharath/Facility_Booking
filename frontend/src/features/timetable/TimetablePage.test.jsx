import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderPage } from '../../test/renderPage'
import TimetablePage from './TimetablePage'
import * as api from './api'

vi.mock('./api', () => ({ getSemesters: vi.fn(), getPrograms: vi.fn(), getTimetable: vi.fn(), getOptions: vi.fn(), addEntry: vi.fn(), updateEntry: vi.fn(), removeEntry: vi.fn(), getEntryDates: vi.fn() }))

const semester = { _id: 's1', name: 'Even 2026-27', startDate: '2026-12-14', endDate: '2999-04-30' }
const entry = { _id: 'e1', semesterId: 's1', day: 1, periodNo: 1, courseCode: 'CS101', courseName: 'DBMS', facultyId: 'fac1', facultyName: 'Dr. John Doe', facilityName: 'R1' }

beforeEach(() => {
  api.getSemesters.mockResolvedValue([{ ...semester, _id: 'old', name: 'Old', endDate: '2020-01-01' }, semester])
  api.getPrograms.mockResolvedValue([{ _id: 'be', name: 'BE CSE', years: 4, batches: ['P', 'Q'] }, { _id: 'me', name: 'ME CSE', years: 2, batches: [] }])
  api.getTimetable.mockResolvedValue({ classKey: 'be|2|P', classLabel: 'BE CSE · Year 2 · Batch P', entries: [entry] })
  api.getOptions.mockResolvedValue({
    courses: [{ code: 'CS101', name: 'DBMS' }],
    faculty: [{ userId: 'fac1', name: 'Dr. John Doe', usedBy: null }, { userId: 'fac2', name: 'Dr. Jane Roe', usedBy: 'ME CSE · Year 1' }],
    places: [{ name: 'R1', type: 'room', capacity: 60, usedBy: null }],
  })
})

describe('class timetable', () => {
  it('a rep fills in a period from dropdowns; choices in use are disabled and named', async () => {
    const ui = userEvent.setup()
    api.addEntry.mockResolvedValue({ entry, keptBookings: [{ date: '2026-12-22', bookedBy: 'csea1' }] })
    renderPage(<TimetablePage />, { user: { userId: 'repP1', role: 'student_rep' }, path: '/timetable' })
    expect(await screen.findByRole('heading', { name: 'BE CSE · Year 2 · Batch P' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Program')).not.toBeInTheDocument()
    expect(api.getTimetable).toHaveBeenCalledWith('s1', undefined)

    await ui.click(screen.getByRole('button', { name: 'Add a class on Tuesday period 2' }))
    const dialog = screen.getByRole('dialog')
    await ui.click(await within(dialog).findByRole('button', { name: 'Add class' }))
    expect(within(dialog).getByText('Choose a course.')).toBeInTheDocument()
    expect(api.addEntry).not.toHaveBeenCalled()

    expect(within(dialog).getByRole('option', { name: /Dr. Jane Roe — teaches ME CSE · Year 1/ })).toBeDisabled()
    await ui.selectOptions(within(dialog).getByLabelText('Course'), 'CS101')
    await ui.selectOptions(within(dialog).getByLabelText('Faculty'), 'fac1')
    await ui.selectOptions(within(dialog).getByLabelText('Room or lab'), 'R1')
    await ui.click(within(dialog).getByRole('button', { name: 'Add class' }))
    expect(api.addEntry).toHaveBeenCalledWith({ semesterId: 's1', classKey: 'be|2|P', day: 2, periodNo: 2, courseCode: 'CS101', facultyId: 'fac1', facilityName: 'R1' })
    expect(await screen.findByText(/these bookings stay: .*csea1/)).toBeInTheDocument()
  })

  it('the admin chooses the class first; the batch appears only where there are batches', async () => {
    const ui = userEvent.setup()
    renderPage(<TimetablePage />, { user: { userId: 'admin1', role: 'admin' }, path: '/timetable' })
    await ui.selectOptions(await screen.findByLabelText('Program'), 'me')
    expect(screen.queryByLabelText('Batch')).not.toBeInTheDocument()
    await ui.selectOptions(screen.getByLabelText('Program'), 'be')
    await ui.selectOptions(screen.getByLabelText('Year'), '2')
    expect(api.getTimetable).not.toHaveBeenCalled()
    await ui.selectOptions(screen.getByLabelText('Batch'), 'P')
    await screen.findByRole('button', { name: /CS101 on Monday period 1/ })
    expect(api.getTimetable).toHaveBeenCalledWith('s1', 'be|2|P')
  })
})
